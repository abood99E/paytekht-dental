// Supabase Edge Function: clinic-users
// Lets the clinic owner — or anyone the owner gave "staff.manage" — manage the staff accounts of *their own clinic only*
// (create / update role, permissions & commission / disable / reset password / delete),
// without ever exposing the service-role key to the browser.
//
// Deploy:  npx supabase functions deploy clinic-users --project-ref <ref>
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected automatically.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const ROLES = ["owner", "doctor", "secretary", "assistant", "accountant", "storekeeper"];
// keep only real permission keys with true/false values (the database trigger does the same)
const cleanPerms = (o: unknown) => Object.fromEntries(Object.entries((o && typeof o === "object") ? o as Record<string, unknown> : {})
  .filter(([k, v]) => /^[a-z]+(\.[a-z]+)?$/.test(k) && typeof v === "boolean"));
const PLAN_SEATS: Record<string, number> = { trial: 5, basic: 5, pro: 15, enterprise: 200 };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // 1) who is calling? must be active and hold staff.manage (the owner always does)
  const asCaller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: { user } } = await asCaller.auth.getUser();
  if (!user) return json({ error: "not_authenticated" }, 401);
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: me } = await admin.from("profiles").select("role,is_active,clinic_id").eq("id", user.id).single();
  const { data: canManage } = await asCaller.rpc("perm", { p: "staff.manage" });
  if (!me || !me.is_active || !me.clinic_id || canManage !== true) return json({ error: "forbidden" }, 403);
  const isOwner = me.role === "owner";
  const clinicId = me.clinic_id;
  const { data: clinic } = await admin.from("clinics").select("plan,status,paid_until").eq("id", clinicId).single();

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const sameClinic = async (id: string) => {
    const { data } = await admin.from("profiles").select("id,clinic_id,role").eq("id", id).maybeSingle();
    // only the owner may touch an owner account
    return !!data && data.clinic_id === clinicId && (isOwner || data.role !== "owner");
  };

  try {
    switch (body?.action) {
      case "list": {
        const { data: profiles, error } = await admin.from("profiles").select("*").eq("clinic_id", clinicId).order("created_at");
        if (error) throw error;
        const out = [];
        for (const p of profiles) {
          const { data: { user: u } } = await admin.auth.admin.getUserById(p.id);
          out.push({ ...p, email: u?.email, last: u?.last_sign_in_at });
        }
        return json({ users: out });
      }
      case "create": {
        const { email, password, full_name, role = "secretary", phone = "", color = "#3E63DD", commission_pct = 0, is_doctor = false, permissions = {} } = body;
        if (!email || String(password || "").length < 8) return json({ error: "email_and_8char_password_required" }, 400);
        if (!ROLES.includes(role)) return json({ error: "bad_role" }, 400);
        if (role === "owner" && !isOwner) return json({ error: "only_owner_can_add_owner" }, 403);
        if (!(clinic?.status === "active" && new Date(clinic.paid_until) > new Date())) return json({ error: "subscription_expired" }, 402);
        const { count } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("clinic_id", clinicId).eq("is_active", true);
        if ((count ?? 0) >= (PLAN_SEATS[clinic?.plan ?? "trial"] ?? 5)) return json({ error: "seat_limit_reached_upgrade_plan" }, 402);
        const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } });
        if (error) throw error;
        const { error: e2 } = await admin.from("profiles").upsert({
          id: data.user.id, clinic_id: clinicId, full_name: full_name ?? "", role, phone, color,
          commission_pct: Number(commission_pct) || 0, is_doctor: !!is_doctor, is_active: true, permissions: role === "owner" ? {} : cleanPerms(permissions),
        });
        if (e2) { await admin.auth.admin.deleteUser(data.user.id); throw e2; }
        return json({ ok: true, id: data.user.id });
      }
      case "update": {
        const { id } = body;
        if (!id || !(await sameClinic(id))) return json({ error: "not_found" }, 404);
        if (id === user.id && (body.is_active === false || (body.role && body.role !== me.role) || body.permissions !== undefined)) return json({ error: "cannot_change_own_access" }, 400);
        const patch: Record<string, unknown> = {};
        for (const k of ["full_name", "role", "phone", "color", "commission_pct", "is_doctor", "is_active"]) if (body[k] !== undefined) patch[k] = body[k];
        if (patch.role && !ROLES.includes(String(patch.role))) return json({ error: "bad_role" }, 400);
        if (patch.role === "owner" && !isOwner) return json({ error: "only_owner_can_change_owner" }, 403);
        if (body.permissions !== undefined) patch.permissions = cleanPerms(body.permissions);
        const { error } = await admin.from("profiles").update(patch).eq("id", id).eq("clinic_id", clinicId);
        if (error) throw error;
        // disabling bans the auth user too, which ends their sessions on every device
        if (body.is_active === false) await admin.auth.admin.updateUserById(id, { ban_duration: "876000h" });
        if (body.is_active === true) await admin.auth.admin.updateUserById(id, { ban_duration: "none" });
        return json({ ok: true });
      }
      case "reset_password": {
        const { id, password } = body;
        if (!id || !(await sameClinic(id))) return json({ error: "not_found" }, 404);
        if (String(password || "").length < 8) return json({ error: "8char_password_required" }, 400);
        const { error } = await admin.auth.admin.updateUserById(id, { password });
        if (error) throw error;
        return json({ ok: true });
      }
      case "delete": {
        const { id } = body;
        if (!id || id === user.id || !(await sameClinic(id))) return json({ error: "not_found" }, 404);
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) throw error;
        return json({ ok: true });
      }
      default:
        return json({ error: "unknown_action" }, 400);
    }
  } catch (e) {
    return json({ error: (e as Error).message ?? "server_error" }, 500);
  }
});
