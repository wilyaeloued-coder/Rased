// Supabase Edge Function: signed-attachment
// Issues short-lived Signed URLs for citizen tracking (/track) ONLY when the requested
// storage path matches before_image or after_image of a valid recordCode on field_records.
// Deploy with: supabase functions deploy signed-attachment

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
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

    if (!storagePath || !recordCode || storagePath.includes('..')) {
      return new Response(JSON.stringify({ error: 'Missing path or record code' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: rec, error: recErr } = await admin
      .from('field_records')
      .select('before_image, after_image')
      .ilike('code', recordCode)
      .limit(1)
      .maybeSingle();

    if (recErr || !rec) {
      return new Response(JSON.stringify({ error: 'Record not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (rec.before_image !== storagePath && rec.after_image !== storagePath) {
      return new Response(JSON.stringify({ error: 'Forbidden path mismatch' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const ttl = Math.min(3600, Math.max(120, Number(body.expiresIn) || 1800));
    const { data: signedData, error: signErr } = await admin.storage
      .from('rased-attachments')
      .createSignedUrl(storagePath, ttl);

    if (signErr || !signedData?.signedUrl) {
      return new Response(JSON.stringify({ error: 'Unable to sign URL' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ signedUrl: signedData.signedUrl }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
