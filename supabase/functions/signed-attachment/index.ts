// Supabase Edge Function: signed-attachment (Hardened)
// Deploy with: supabase functions deploy signed-attachment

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
    'Vary': 'Origin',
  };
}

function isSafeStoragePath(path: string): boolean {
  if (!path || path.length > 512) return false;
  if (path.startsWith('/') || path.startsWith('\\')) return false;
  if (path.includes('..') || path.includes('\\') || path.includes('%')) return false;
  return /^[a-zA-Z0-9._/-]+$/.test(path);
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
    const body = (await req.json()) as {
      storagePath?: unknown;
      recordCode?: unknown;
      expiresIn?: unknown;
    };

    const storagePath = typeof body.storagePath === 'string' ? body.storagePath.trim() : '';
    const recordCode =
      typeof body.recordCode === 'string' ? body.recordCode.trim().toUpperCase() : '';

    if (!isSafeStoragePath(storagePath) || !/^[A-Z0-9_-]{3,40}$/.test(recordCode)) {
      return new Response(JSON.stringify({ error: 'Invalid path or record code' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // محاولة التحقق من المستخدم إن وُجد Bearer token (للربط بالملكية/الدور عند الحاجة)
    const authHeader = req.headers.get('authorization') ?? '';
    let userId: string | null = null;
    if (authHeader.toLowerCase().startsWith('bearer ')) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: userData } = await userClient.auth.getUser();
      userId = userData.user?.id ?? null;
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: rec, error: recErr } = await admin
      .from('field_records')
      .select('before_image, after_image, visibility, owner_id, municipality')
      .eq('code', recordCode)
      .limit(1)
      .maybeSingle();

    if (recErr || !rec) {
      return new Response(JSON.stringify({ error: 'Record not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // إذا لم يكن السجل عاماً، يُشترط أن يكون المستخدم مسجلاً (أو صاحب البلاغ/فريق الإدارة)
    const isPublic = rec.visibility === 'public';
    const isOwner = Boolean(userId && rec.owner_id === userId);
    let isStaff = false;

    if (userId && !isPublic && !isOwner) {
      const { data: profile } = await admin
        .from('profiles')
        .select('role, municipality')
        .eq('id', userId)
        .maybeSingle();
      const role = (profile?.role ?? '').toLowerCase();
      isStaff =
        role === 'super_admin' ||
        role === 'admin' ||
        ((role === 'moderator' || role === 'municipal_staff') &&
          profile?.municipality === rec.municipality);
    }

    if (!isPublic && !isOwner && !isStaff) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (rec.before_image !== storagePath && rec.after_image !== storagePath) {
      return new Response(JSON.stringify({ error: 'Forbidden path mismatch' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // سقف صلاحية قصير لتقليل مدة التعرض (2 إلى 15 دقيقة)
    const requestedTtl = Number(body.expiresIn);
    const ttl = Number.isFinite(requestedTtl)
      ? Math.min(900, Math.max(120, Math.floor(requestedTtl)))
      : 300;

    const { data: signedData, error: signErr } = await admin.storage
      .from('rased-attachments')
      .createSignedUrl(storagePath, ttl);

    if (signErr || !signedData?.signedUrl) {
      return new Response(JSON.stringify({ error: 'Unable to sign URL' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ signedUrl: signedData.signedUrl, expiresIn: ttl }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
