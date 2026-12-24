// Supabase Edge Function: citizen-portal (Hardened)
// Deploy with: supabase functions deploy citizen-portal

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://rased.myeloued.com',
  'https://admin-rased.myeloued.com',
]);

function buildCorsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get('origin') ?? '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://rased.myeloued.com';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  };
}

const VALID_DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_CITIZEN_FOLDER = '00000000-0000-4000-8000-000000000000';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_BASE64_CHARS = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 1024;

function decodeBase64Image(base64: string, mime: string): Uint8Array | null {
  if (base64.length === 0 || base64.length > MAX_BASE64_CHARS) return null;
  const binary = atob(base64);
  if (binary.length > MAX_IMAGE_BYTES) return null;
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  // تحقق سريع من التوقيع الثنائي (Magic bytes) للصورة
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isWebp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;

  if (mime === 'image/jpeg' && !isJpeg) return null;
  if (mime === 'image/png' && !isPng) return null;
  if (mime === 'image/webp' && !isWebp) return null;
  return bytes;
}

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // التحقق إن كان الطلب يحمل مستخدماً فعلياً (لتحديد مصدر الرفض بأمان)
    const authHeader = req.headers.get('authorization') ?? '';
    let callerRole = 'citizen';
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: userData } = await userClient.auth.getUser();
      if (userData.user?.id) {
        const adminCheck = createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { data: prof } = await adminCheck
          .from('profiles')
          .select('role')
          .eq('id', userData.user.id)
          .maybeSingle();
        const role = (prof?.role ?? '').toLowerCase();
        if (role === 'admin' || role === 'super_admin' || role === 'moderator') {
          callerRole = 'admin';
        }
      }
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const contentLength = Number(req.headers.get('content-length') || 0);
    const maxRequestBytes = 7 * 1024 * 1024;
    if (contentLength > maxRequestBytes) {
      return new Response(JSON.stringify({ error: 'Request too large' }), {
        status: 413,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > maxRequestBytes) {
      return new Response(JSON.stringify({ error: 'Request too large' }), {
        status: 413,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    let body: {
      record?: Record<string, unknown>;
      beforeImageDataUrl?: unknown;
      rejectionAttempt?: Record<string, unknown>;
    };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 1. تسجيل محاولات الرفض بعد تعقيم المصدر
    if (body.rejectionAttempt && typeof body.rejectionAttempt === 'object') {
      const rejectionIp =
        req.headers.get('x-real-ip') ||
        req.headers.get('cf-connecting-ip') ||
        req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        'unknown';
      const rejectionDigest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(`${serviceRoleKey}:rejection:${rejectionIp}`),
      );
      const rejectionHash = Array.from(new Uint8Array(rejectionDigest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      const { data: rejectionAllowed, error: rejectionRateError } = await admin.rpc('consume_citizen_rate_limit', {
        p_ip_hash: rejectionHash,
        p_max_requests: 10,
        p_window_seconds: 900,
      });
      if (rejectionRateError) {
        return new Response(JSON.stringify({ error: 'Submission protection is temporarily unavailable' }), {
          status: 503,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (rejectionAllowed !== true) {
        return new Response(JSON.stringify({ error: 'Too many requests. Please try again later.' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '900' },
        });
      }

      const r = body.rejectionAttempt;
      const category =
        r.category === 'cleanliness' ||
        r.category === 'lighting' ||
        r.category === 'afforestation'
          ? r.category
          : 'cleanliness';

      const { error } = await admin.from('moderation_rejections').insert({
        id: crypto.randomUUID(),
        reason_code: String(r.reasonCode || 'off_topic_content').slice(0, 80),
        reason_label: String(r.reasonLabel || 'محاولة مرفوضة').slice(0, 180),
        category,
        municipality: String(r.municipality || 'الوادي').slice(0, 60),
        neighborhood: String(r.neighborhood || 'وسط المدينة').slice(0, 80),
        source: callerRole === 'admin' && r.source === 'admin' ? 'admin' : 'citizen',
        had_image: Boolean(r.hadImage),
        visibility: 'wilaya',
      });

      if (error) {
        return new Response(JSON.stringify({ error: 'Failed to log rejection' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. إنشاء بلاغ مواطن مع تحقق صارم ورفع آمن للمرفق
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
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < 31.5 ||
      lat > 35.0 ||
      lng < 4.5 ||
      lng > 9.5
    ) {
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

    // Rate limit by a one-way hash of the edge IP; never persist raw IP addresses.
    const clientIp =
      req.headers.get('x-real-ip') ||
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      'unknown';
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(`${serviceRoleKey}:${clientIp}`),
    );
    const ipHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    const { data: rateAllowed, error: rateError } = await admin.rpc('consume_citizen_rate_limit', {
      p_ip_hash: ipHash,
      p_max_requests: 5,
      p_window_seconds: 900,
    });
    if (rateError) {
      return new Response(JSON.stringify({ error: 'Submission protection is temporarily unavailable' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    if (rateAllowed !== true) {
      return new Response(JSON.stringify({ error: 'Too many submissions. Please try again later.' }), {
        status: 429,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': '900' },
      });
    }

    const recordId = crypto.randomUUID();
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
      const bytes = decodeBase64Image(m[2], mime);
      if (!bytes) {
        return new Response(JSON.stringify({ error: 'Invalid or oversized image' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const storagePath = `${PUBLIC_CITIZEN_FOLDER}/${recordId}/before-${Date.now()}.${ext}`;
      const { error: uploadErr } = await admin.storage
        .from('rased-attachments')
        .upload(storagePath, bytes, { contentType: mime, upsert: false });

      if (uploadErr) {
        return new Response(JSON.stringify({ error: `Upload failed: ${uploadErr.message}` }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      beforePath = storagePath;
    }

    const rawCode = String(rec.code || '').trim().toUpperCase();
    let safeCode = /^[A-Z0-9-]{4,24}$/.test(rawCode)
      ? rawCode
      : `RSD-${Date.now().toString().slice(-6)}`;

    const insertPayload: Record<string, unknown> = {
      id: UUID_RE.test(recordId) ? recordId : crypto.randomUUID(),
      code: safeCode,
      category,
      title,
      description: typeof rec.description === 'string' ? rec.description.slice(0, 2000) : null,
      municipality: String(rec.municipality || 'الوادي').slice(0, 60),
      neighborhood: String(rec.neighborhood || 'وسط المدينة').slice(0, 80),
      street: String(rec.street || 'طريق عام').slice(0, 200),
      lat,
      lng,
      status: 'pending_review',
      priority: rec.priority === 'urgent' || rec.priority === 'normal' ? rec.priority : 'medium',
      assigned_team: 'وحدة المتابعة الميدانية للبلدية',
      notes: String(rec.notes || '').slice(0, 1000),
      visibility: 'wilaya',
      before_image: beforePath,
      has_before_image: Boolean(beforePath),
      has_after_image: false,
    };

    if (category === 'cleanliness' && typeof rec.cleanlinessType === 'string') {
      insertPayload.cleanliness_type = rec.cleanlinessType.trim().slice(0, 120);
    }
    if (category === 'lighting') {
      if (typeof rec.lightingFaultType === 'string') insertPayload.lighting_fault_type = rec.lightingFaultType.slice(0, 120);
      if (typeof rec.lightingAxis === 'string') insertPayload.lighting_axis = rec.lightingAxis.slice(0, 120);
      if (typeof rec.affectedPolesCount === 'number') {
        insertPayload.affected_poles_count = Math.min(5000, Math.max(0, Math.round(rec.affectedPolesCount)));
      }
    }
    if (category === 'afforestation') {
      if (typeof rec.treeSpecies === 'string') insertPayload.tree_species = rec.treeSpecies.trim().slice(0, 120);
      const planted = Math.min(100000, Math.max(0, Math.round(Number(rec.plantedCount) || 0)));
      const surviving = Math.min(planted, Math.max(0, Math.round(Number(rec.survivingCount) || 0)));
      insertPayload.planted_count = planted;
      insertPayload.surviving_count = surviving;
      if (typeof rec.lastIrrigationDate === 'string') insertPayload.last_irrigation_date = rec.lastIrrigationDate.slice(0, 20);
      if (typeof rec.needsMaintenance === 'boolean') insertPayload.needs_maintenance = rec.needsMaintenance;
      if (typeof rec.maintenanceReason === 'string') insertPayload.maintenance_reason = rec.maintenanceReason.slice(0, 240);
    }

    let { error: insertErr } = await admin.from('field_records').insert(insertPayload);
    if (insertErr?.code === '23505') {
      safeCode = `RSD-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
      insertPayload.code = safeCode;
      const retry = await admin.from('field_records').insert(insertPayload);
      insertErr = retry.error;
    }

    if (insertErr) {
      return new Response(JSON.stringify({ error: `Failed to create record: ${insertErr.message}` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true, id: recordId, code: safeCode, beforePath }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
