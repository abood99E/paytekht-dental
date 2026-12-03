// Supabase Edge Function: queue-push
// Staff pressed "Call" → send a Web Push "It's your turn" to the phone of the patient who checked in by QR.
// Works even when the patient's browser tab is closed (Android Chrome; iPhone when the page was added to the Home Screen, iOS 16.4+).
//
// Setup (once):
//   npx web-push generate-vapid-keys
//   npx supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:support@paytekht.com
//   npx supabase functions deploy queue-push --project-ref <ref>
//   and put the same VAPID_PUBLIC_KEY in app/config.js
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const TEXT: Record<string, { title: string; go: (c: string) => string; come: string }> = {
  ar: { title: "جا دورك! 🔔", go: (c) => `تفضل إلى ${c}`, come: "تفضل للدخول" },
  ku: { title: "نۆرەی تۆیە! 🔔", go: (c) => `فەرموو بۆ ${c}`, come: "فەرموو وەرە ژوورەوە" },
  en: { title: "It's your turn! 🔔", go: (c) => `Please go to ${c}`, come: "Please come in" },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return json({ error: "push_not_configured" }, 501);
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "mailto:support@paytekht.com", pub, priv);

  // the caller must be staff who can see this ticket — RLS decides (appt.view / clinical.session in the same clinic)
  const asCaller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: { user } } = await asCaller.auth.getUser();
  if (!user) return json({ error: "not_authenticated" }, 401);
  let body: { ticket_id?: string } = {};
  try { body = await req.json(); } catch { /* empty */ }
  if (!body.ticket_id) return json({ error: "ticket_id_required" }, 400);
  const { data: t } = await asCaller.from("queue_tickets").select("id, status, push, chair_id, doctor_id, ticket_no").eq("id", body.ticket_id).maybeSingle();
  if (!t) return json({ error: "not_found" }, 404);
  if (t.status !== "called") return json({ ok: true, skipped: "not_called" });
  if (!t.push?.endpoint) return json({ ok: true, skipped: "no_subscription" });

  const admin = createClient(url, service);
  const [{ data: chair }, { data: doc }] = await Promise.all([
    t.chair_id ? admin.from("chairs").select("name").eq("id", t.chair_id).maybeSingle() : Promise.resolve({ data: null }),
    t.doctor_id ? admin.from("profiles").select("full_name").eq("id", t.doctor_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const L = TEXT[t.push.lang as string] ?? TEXT.ar;
  const payload = JSON.stringify({
    title: L.title,
    body: `#${t.ticket_no} — ${chair?.name ? L.go(chair.name) : L.come}${doc?.full_name ? " · " + doc.full_name : ""}`,
    tag: "ptd-turn-" + t.id, url: t.push.url,
  });
  try {
    await webpush.sendNotification({ endpoint: t.push.endpoint, keys: t.push.keys }, payload, { TTL: 600, urgency: "high" });
    return json({ ok: true });
  } catch (e) {
    // 404/410: the phone unsubscribed — forget it
    if ((e as { statusCode?: number }).statusCode === 404 || (e as { statusCode?: number }).statusCode === 410) await admin.from("queue_tickets").update({ push: null }).eq("id", t.id);
    return json({ error: "push_failed", detail: String((e as Error).message) }, 502);
  }
});
