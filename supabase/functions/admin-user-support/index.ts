// deno-lint-ignore-file no-explicit-any
// admin-user-support — an admin helps a registered user with their account.
//
// POST { action: "send_reset_link",   userId }  → emails the user a password-reset link (email accounts only)
// POST { action: "set_temp_password", userId }  → sets a new random password and returns it ONCE to the admin
// POST { action: "update_details",    userId, name?, email?, phone? } → updates sign-in email/phone and profile
//
// Caller: a signed-in ADMIN only (public.is_admin()). Editors and other staff are refused.
// Never acts on the caller's own account or on another admin (see supportRefusal).
// Every action writes audit_log; the password itself is never stored or logged.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { emailShell, sendEmail } from "../_shared/notify.ts";
import { buildDetailsPatch, makeTempPassword, supportRefusal } from "../_shared/userSupport.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-application-name",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
// The canonical host is www; the bare host 308-redirects. The reset page reads the token from the URL.
const SITE = "https://www.nowopenafrica.com";
const db = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function adminCaller(req: Request): Promise<{ id: string; email: string | null } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth) return null;
  const asCaller = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: auth } } });
  const { data: u, error: ue } = await asCaller.auth.getUser();
  if (ue || !u.user) return null;
  const { data, error } = await asCaller.rpc("is_admin");
  if (error || data !== true) return null;
  return { id: u.user.id, email: u.user.email ?? null };
}

async function audit(actor: { id: string; email: string | null }, action: string, userId: string, detail: Record<string, unknown>) {
  const { error } = await db.from("audit_log").insert({
    actor_id: actor.id, actor_email: actor.email, action, entity_type: "users", entity_id: userId, detail,
  });
  if (error) console.error("audit_log insert failed", error.message);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const caller = await adminCaller(req);
  if (!caller) return json({ error: "Only admins can use user support." }, 403);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Body must be JSON." }, 400); }
  const action = String(body?.action ?? "");
  const userId = String(body?.userId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: "userId is missing." }, 400);

  // The auth account is the source of truth for sign-in; the profile row carries role and name.
  const { data: authRes, error: authErr } = await db.auth.admin.getUserById(userId);
  if (authErr || !authRes?.user) return json({ error: "No sign-in account exists for this user." }, 404);
  const authUser = authRes.user;
  const { data: profile, error: profErr } = await db.from("users").select("id, role, name, email, phone").eq("id", userId).maybeSingle();
  if (profErr) return json({ error: `Could not read the profile: ${profErr.message}` }, 500);

  const refusal = supportRefusal(caller.id, { id: userId, role: profile?.role });
  if (refusal) return json({ error: refusal }, 403);

  if (action === "send_reset_link") {
    const email = authUser.email;
    if (!email) {
      return json({ error: "This user signed up with a phone number and has no email. Set a temporary password instead." }, 400);
    }
    const { data: link, error } = await db.auth.admin.generateLink({
      type: "recovery", email, options: { redirectTo: `${SITE}/reset-password` },
    });
    if (error || !link?.properties?.action_link) {
      return json({ error: `Could not create the reset link: ${error?.message ?? "no link returned"}` }, 500);
    }
    const href = link.properties.action_link;
    const sent = await sendEmail(
      email,
      "Reset your NowOpen Africa password",
      emailShell(
        "Reset your password",
        `<p>Our support team started a password reset for your NowOpen Africa account.</p>
         <p><a href="${href}">Choose a new password</a></p>
         <p>The link works once and expires soon. If you did not ask for this, you can ignore this email; your password stays the same.</p>`,
      ),
    );
    await audit(caller, "support_send_reset_link", userId, { to: email, accepted: sent.ok, error: sent.ok ? undefined : (sent.providerMessage ?? sent.error ?? "skipped") });
    if (!sent.ok) {
      return json({ error: `The email was not accepted: ${sent.providerMessage ?? sent.error ?? "email sending is not configured"}` }, 502);
    }
    return json({ ok: true, sentTo: email });
  }

  if (action === "set_temp_password") {
    const password = makeTempPassword((n) => crypto.getRandomValues(new Uint8Array(n)));
    const { error } = await db.auth.admin.updateUserById(userId, {
      password,
      user_metadata: { ...(authUser.user_metadata ?? {}), password_set_by_admin_at: new Date().toISOString() },
    });
    if (error) return json({ error: `Could not set the password: ${error.message}` }, 500);
    // Sign the user out everywhere, so whoever held the old password loses the session too.
    const { error: soErr } = await db.rpc("admin_sign_out_user", { target: userId });
    await audit(caller, "support_set_temp_password", userId, { signed_out_elsewhere: !soErr });
    return json({ ok: true, password, signedOut: !soErr });
  }

  if (action === "update_details") {
    let patch;
    try {
      patch = buildDetailsPatch(
        { name: body?.name, email: body?.email, phone: body?.phone },
        { name: profile?.name ?? null, email: authUser.email ?? profile?.email ?? null, phone: authUser.phone ? `+${authUser.phone.replace(/^\+/, "")}` : (profile?.phone ?? null) },
      );
    } catch (e) {
      return json({ error: (e as Error).message }, 400);
    }
    if (Object.keys(patch).length === 0) return json({ ok: true, changed: [] });

    const authPatch: Record<string, unknown> = {};
    if (patch.email) { authPatch.email = patch.email; authPatch.email_confirm = true; }
    if (patch.phone) { authPatch.phone = patch.phone; authPatch.phone_confirm = true; }
    if (Object.keys(authPatch).length) {
      const { error } = await db.auth.admin.updateUserById(userId, authPatch);
      if (error) {
        const taken = /already|registered|exists|duplicate/i.test(error.message);
        return json({ error: taken ? "Another account already uses that email or phone." : `Could not update sign-in details: ${error.message}` }, taken ? 409 : 500);
      }
    }

    const rowPatch: Record<string, unknown> = {};
    if ("name" in patch) rowPatch.name = patch.name;
    if (patch.email) rowPatch.email = patch.email;
    if (patch.phone) rowPatch.phone = patch.phone;
    if (profile) {
      const { error } = await db.from("users").update(rowPatch).eq("id", userId);
      if (error) {
        await audit(caller, "support_update_details", userId, { changed: Object.keys(patch), profile_error: error.message });
        return json({ error: `Sign-in details changed, but the profile did not save: ${error.message}` }, 500);
      }
    }

    // Tell the old address that the sign-in email changed, so a mistaken or hostile change is noticed.
    if (patch.email && authUser.email) {
      await sendEmail(
        authUser.email,
        "Your NowOpen Africa sign-in email was changed",
        emailShell(
          "Your sign-in email was changed",
          `<p>Our support team changed the email you sign in with to <strong>${patch.email}</strong>.</p>
           <p>If you did not ask for this, reply to this email straight away.</p>`,
        ),
      );
    }

    const changed = Object.keys(patch);
    await audit(caller, "support_update_details", userId, {
      changed,
      ...(patch.email ? { email_from: authUser.email ?? null, email_to: patch.email } : {}),
      ...(patch.phone ? { phone_from: authUser.phone ?? profile?.phone ?? null, phone_to: patch.phone } : {}),
    });
    return json({ ok: true, changed, profile: rowPatch });
  }

  return json({ error: `Unknown action "${action}".` }, 400);
});
