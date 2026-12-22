// Supabase Edge Function: moderate-image
// Deploy with: supabase functions deploy moderate-image
// Secret required: supabase secrets set GEMINI_API_KEY=...

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const VALID_DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

const CATEGORY_PROMPTS: Record<string, string> = {
  cleanliness:
    'النظافة ورفع النفايات (تراكم نفايات، حاوية ممتلئة، مخلفات بناء، نقطة سوداء، قنوات صرف ملوثة)',
  lighting:
    'الإنارة العمومية (عمود إنارة، مصباح عمومي تالف أو منطفئ، كابل كهربائي، خزانة تحكم)',
  afforestation:
    'التشجير والمساحات الخضراء (أشجار، نخيل، شتلات، حديقة عامة، مساحة خضراء، نقص سقي أو زحف رمال)',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as {
      imageDataUrl?: unknown;
      category?: unknown;
      title?: unknown;
    };

    if (typeof body.imageDataUrl !== 'string' || body.imageDataUrl.length > 650_000) {
      return new Response(
        JSON.stringify({
          aiAvailable: true,
          decision: 'rejected',
          reasonCode: 'invalid_image_format',
          reasonAr: 'صيغة الصورة أو حجمها غير صالحين للتحقق الميداني.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const match = VALID_DATA_URL_RE.exec(body.imageDataUrl);
    if (!match) {
      return new Response(
        JSON.stringify({
          aiAvailable: true,
          decision: 'rejected',
          reasonCode: 'invalid_image_format',
          reasonAr: 'يُسمح فقط بصور JPG أو PNG أو WEBP.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const base64Data = match[2];
    const category =
      body.category === 'cleanliness' ||
      body.category === 'lighting' ||
      body.category === 'afforestation'
        ? body.category
        : 'cleanliness';
    const title = typeof body.title === 'string' ? body.title.slice(0, 180) : '';

    const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
    if (!apiKey) {
      return new Response(
        JSON.stringify({ aiAvailable: false, reason: 'no_api_key' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const prompt =
      `أنت نظام مراقبة بصري رسمي لمنصة بلدية بولاية الوادي بالجزائر.\n` +
      `محور البلاغ: ${CATEGORY_PROMPTS[category]}\n` +
      `وصف البلاغ: "${title}"\n` +
      `اقبل فقط الصور الميدانية الحقيقية في الفضاء العام المرتبطة بالنفايات أو الإنارة أو الأشجار.\n` +
      `ارفض الصور الشخصية/السيلفي، لقطات الشاشة، الميمز، الشعارات/الإعلانات، أو الصور غير اللائقة.\n` +
      `أعد JSON حصراً بالحقول: {"isFieldRelevant": boolean, "violationType": "none"|"image_selfie_or_face"|"image_screenshot_or_meme"|"image_ad_or_logo"|"image_nsfw_or_violent"|"image_off_topic", "reasonAr": string}.`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { inlineData: { mimeType, data: base64Data } },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      }
    );

    if (!geminiRes.ok) {
      return new Response(
        JSON.stringify({ aiAvailable: false, reason: 'vision_upstream_error' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) {
      return new Response(
        JSON.stringify({ aiAvailable: false, reason: 'empty_response' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const parsed = JSON.parse(rawText) as {
      isFieldRelevant?: boolean;
      violationType?: string;
      reasonAr?: string;
    };

    if (parsed.isFieldRelevant === true && (!parsed.violationType || parsed.violationType === 'none')) {
      return new Response(
        JSON.stringify({ aiAvailable: true, decision: 'approved' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        aiAvailable: true,
        decision: 'rejected',
        reasonCode:
          parsed.violationType && parsed.violationType !== 'none'
            ? parsed.violationType
            : 'image_off_topic',
        reasonAr:
          parsed.reasonAr?.trim() ||
          'يُقبل فقط البلاغ الرسمي الخاص بالنفايات أو الإنارة أو التشجير مع صورة ميدانية مطابقة للموقع.',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch {
    return new Response(
      JSON.stringify({ aiAvailable: false, reason: 'vision_unavailable' }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
