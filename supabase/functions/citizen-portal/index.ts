// Supabase Edge Function: citizen-portal
// Fallback server-side endpoint for citizen report submissions and sanitized rejection logs
// when Supabase Anonymous Sign-Ins are disabled on the project.
// Deploy with: supabase functions deploy citizen-portal

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const VALID_DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_CITIZEN_FOLDER = '00000000-0000-4000-8000-000000000000';

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = (await req.json()) as {
      record?: Record<string, unknown>;
      beforeImageDataUrl?: unknown;
      rejectionAttempt?: Record<string, unknown>;
    };

    // 1. Handle sanitized moderation rejection logging
    if (body.rejectionAttempt && typeof body.rejectionAttempt === 'object') {
      const r = body.rejectionAttempt;
      const category =
        r.category === 'cleanliness' ||
        r.category === 'lighting' ||
        r.category === 'afforestation'
          ? r.category
          : 'cleanliness';

      const { error } = await admin.from('moderation_rejections').insert({
        id: UUID_RE.test(String(r.id || '')) ? String(r.id) : crypto.randomUUID(),
        reason_code: String(r.reasonCode || 'off_topic_content').slice(0, 80),
        reason_label: String(r.reasonLabel || 'محاولة مرفوضة').slice(0, 180),
        category,
        municipality: String(r.municipality || 'الوادي').slice(0, 60),
        neighborhood: String(r.neighborhood || 'وسط المدينة').slice(0, 80),
        source: r.source === 'admin' ? 'admin' : 'citizen',
        had_image: Boolean(r.hadImage),
        visibility: 'wilaya',
      });

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Handle validated citizen report creation + private storage upload
    const rec = body.record;
    if (!rec || typeof rec !== 'object') {
      return new Response(JSON.stringify({ error: 'Invalid payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const category =
      rec.category === 'cleanliness' ||
      rec.category === 'lighting' ||
      rec.category === 'afforestation'
        ? rec.category
        : null;
    if (!category) {
      return new Response(JSON.stringify({ error: 'Invalid category' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const lat = Number(rec.lat);
    const lng = Number(rec.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 31.5 || lat > 35.0 || lng < 4.5 || lng > 9.5) {
      return new Response(JSON.stringify({ error: 'Coordinates outside El Oued bounds' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const title = String(rec.title || '').trim();
    if (title.length < 5 || title.length > 180) {
      return new Response(JSON.stringify({ error: 'Invalid title length' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const recordId = UUID_RE.test(String(rec.id || '')) ? String(rec.id) : crypto.randomUUID();
    let beforePath: string | null = null;

    if (typeof body.beforeImageDataUrl === 'string' && body.beforeImageDataUrl.length > 0) {
      const m = VALID_DATA_URL_RE.exec(body.beforeImageDataUrl);
      if (!m) {
        return new Response(JSON.stringify({ error: 'Invalid image data URL' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const mime = m[1];
      const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
      const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
      if (bytes.byteLength > 5 * 1024 * 1024) {
        return new Response(JSON.stringify({ error: 'Image exceeds 5MB limit' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const storagePath = `${PUBLIC_CITIZEN_FOLDER}/${recordId}/before-${Date.now()}.${ext}`;
      const { error: uploadErr } = await admin.storage
        .from('rased-attachments')
        .upload(storagePath, bytes, { contentType: mime, upsert: false });

      if (uploadErr) {
        return new Response(JSON.stringify({ error: uploadErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      beforePath = storagePath;
    }

    const status = rec.status === 'pending_review' ? 'pending_review' : 'new';
    const priority =
      rec.priority === 'urgent' || rec.priority === 'normal' ? rec.priority : 'medium';

    const { error: insertErr } = await admin.from('field_records').insert({
      id: recordId,
      code: String(rec.code || `RSD-${Date.now().toString().slice(-4)}`).slice(0, 24),
      category,
      title,
      municipality: String(rec.municipality || 'الوادي').slice(0, 60),
      neighborhood: String(rec.neighborhood || 'وسط المدينة').slice(0, 80),
      street: String(rec.street || 'طريق عام').slice(0, 200),
      lat,
      lng,
      status,
      priority,
      assigned_team: 'وحدة المتابعة الميدانية للبلدية',
      notes: String(rec.notes || '').slice(0, 1000),
      visibility: 'wilaya',
      before_image: beforePath,
      has_before_image: Boolean(beforePath),
      has_after_image: false,
    });

    if (insertErr) {
      return new Response(JSON.stringify({ error: insertErr.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true, id: recordId, beforePath }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
