import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    if (!url || !serviceKey) return json(500, { error: "Storage service is not configured" });
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const body = await req.json().catch(() => ({}));
    const storagePath = String(body.storagePath ?? body.path ?? "").trim();
    const recordCode = String(body.recordCode ?? "").trim().toUpperCase();
    const downloadName = String(body.downloadName ?? "").trim().slice(0, 120);
    if (!storagePath || storagePath.length > 500 || storagePath.startsWith("/") || storagePath.includes("..")) {
      return json(400, { error: "Invalid attachment path" });
    }

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    let profile: { id: string; role: string; is_active: boolean } | null = null;
    if (token && token !== serviceKey && token !== anonKey) {
      const { data: userData, error: userError } = await admin.auth.getUser(token);
      if (userError || !userData.user) return json(401, { error: "Unauthorized" });
      const { data: p } = await admin.from("profiles").select("id,role,is_active")
        .eq("id", userData.user.id).maybeSingle();
      if (!p?.is_active || !["admin", "field_officer"].includes(p.role)) {
        return json(403, { error: "Forbidden" });
      }
      profile = p;
    }

    let record: Record<string, unknown> | null = null;
    for (const column of ["before_image", "after_image"]) {
      let lookup = admin.from("field_records")
        .select("id,code,visibility,officer_id,before_image,after_image")
        .eq(column, storagePath);
      if (recordCode) lookup = lookup.eq("code", recordCode);
      const { data, error } = await lookup.limit(1).maybeSingle();
      if (error) return json(500, { error: "Could not verify attachment ownership" });
      if (data) { record = data; break; }
    }
    if (!record) return json(404, { error: "Attachment not found" });
    if (profile) {
      if (profile.role === "field_officer" && record.officer_id !== profile.id) {
        return json(403, { error: "This report is not assigned to this officer" });
      }
    } else if (record.visibility !== "wilaya" || !recordCode) {
      return json(404, { error: "Attachment not found" });
    }

    const options = downloadName ? { download: downloadName } : undefined;
    const { data: signed, error: signError } = await admin.storage
      .from("rased-attachments").createSignedUrl(storagePath, 300, options);
    if (signError || !signed?.signedUrl) return json(404, { error: "Attachment is unavailable" });
    return json(200, { signedUrl: signed.signedUrl, expiresIn: 300 });
  } catch {
    return json(400, { error: "Invalid request" });
  }
});