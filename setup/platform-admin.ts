// Supabase Edge Function: platform-admin
// Paytekht staff only (rows in public.platform_admins). Issues clinic accounts:
//   create_clinic   → creates the owner's login (email + password) and the clinic with its plan and paid period
//   reset_owner     → sets a new password for a clinic's owner
//   set_owner_email → changes the owner's login email
// Clinics are never self-registered; the owner then manages their own staff with the clinic-users function.
//
// Deploy: npx supabase functions deploy platform-admin --project-ref <ref>   (Verify JWT: off — this function checks the caller itself)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const PLANS = ["trial", "basic", "pro", "enterprise"];
const emailOk = (e: unknown) => typeof e === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const asCaller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: { user } } = await asCaller.auth.getUser();
  if (!user) return json({ error: "not_authenticated" }, 401);
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: pa } = await admin.from("platform_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!pa) return json({ error: "forbidden" }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const ownerOf = async (clinicId: string) => {
    const { data } = await admin.from("profiles").select("id").eq("clinic_id", clinicId).eq("role", "owner").order("created_at").limit(1).maybeSingle();
    return data?.id as string | undefined;
  };

  try {
    switch (body?.action) {
      case "create_clinic": {
        const { clinic, owner_name = "", phone = "", email, password, plan = "trial", days = 14 } = body;
        if (String(clinic || "").trim().length < 2) return json({ error: "clinic_name_required" }, 400);
        if (!emailOk(email)) return json({ error: "valid_email_required" }, 400);
        if (String(password || "").length < 8) return json({ error: "8char_password_required" }, 400);
        if (!PLANS.includes(plan)) return json({ error: "bad_plan" }, 400);
        const { data, error } = await admin.auth.admin.createUser({ email: String(email).trim().toLowerCase(), password, email_confirm: true, user_metadata: { full_name: owner_name } });
        if (error) return json({ error: /already/i.test(error.message) ? "email_exists" : error.message }, 400);
        const { data: clinicId, error: e2 } = await admin.rpc("_provision_clinic", {
          p_uid: data.user.id, p_clinic: String(clinic).trim(), p_owner: owner_name, p_phone: phone, p_plan: plan, p_days: Number(days) || 14,
        });
        if (e2) { await admin.auth.admin.deleteUser(data.user.id); throw e2; }
        return json({ ok: true, clinic_id: clinicId, owner_id: data.user.id });
      }
      case "reset_owner": {
        const { clinic_id, password } = body;
        if (String(password || "").length < 8) return json({ error: "8char_password_required" }, 400);
        const id = await ownerOf(clinic_id); if (!id) return json({ error: "not_found" }, 404);
        const { error } = await admin.auth.admin.updateUserById(id, { password, ban_duration: "none" });
        if (error) throw error;
        return json({ ok: true });
      }
      case "set_owner_email": {
        const { clinic_id, email } = body;
        if (!emailOk(email)) return json({ error: "valid_email_required" }, 400);
        const id = await ownerOf(clinic_id); if (!id) return json({ error: "not_found" }, 404);
        const { error } = await admin.auth.admin.updateUserById(id, { email: String(email).trim().toLowerCase(), email_confirm: true });
        if (error) return json({ error: /already/i.test(error.message) ? "email_exists" : error.message }, 400);
        return json({ ok: true });
      }
      default:
        return json({ error: "unknown_action" }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message ?? String(e) }, 400);
  }
});
