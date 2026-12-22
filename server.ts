import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const CATEGORY_PROMPTS = {
  cleanliness: 'النظافة ورفع النفايات (تراكم نفايات، حاوية ممتلئة، مخلفات بناء، نقطة سوداء، قنوات صرف ملوثة)',
  lighting: 'الإنارة العمومية (عمود إنارة، مصباح عمومي تالف أو منطفئ، كابل كهربائي، خزانة تحكم)',
  afforestation: 'التشجير والمساحات الخضراء (أشجار، نخيل، شتلات، حديقة عامة، مساحة خضراء، نقص سقي أو زحف رمال)',
};

const VALID_DATA_URL_RE = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return geminiClient;
}

// In-memory per-IP sliding-window rate limiter for API routes
const rateLimitBuckets = new Map<string, number[]>();
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
setInterval(() => {
  const cutoff = Date.now() - 60_000;
  for (const [key, timestamps] of rateLimitBuckets.entries()) {
    const kept = timestamps.filter((t) => t > cutoff);
    if (kept.length === 0) rateLimitBuckets.delete(key);
    else rateLimitBuckets.set(key, kept);
  }
}, CLEANUP_INTERVAL_MS).unref();

function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0])?.trim() ||
      req.ip ||
      'unknown';
    const key = `${req.path}:${clientIp}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (rateLimitBuckets.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      res.status(429).json({
        aiAvailable: false,
        decision: 'rejected',
        reasonCode: 'rate_limited',
        reasonAr: 'تم تجاوز الحد المسموح من الطلبات مؤقتاً. يرجى الانتظار دقيقة ثم المحاولة.',
      });
      return;
    }

    recent.push(now);
    rateLimitBuckets.set(key, recent);
    next();
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers (iframe-compatible for AI Studio preview & embedded portals)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use('/api', createRateLimiter(60, 60_000));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      visionEnabled: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/moderate-image', createRateLimiter(20, 60_000), async (req, res) => {
    try {
      const body = req.body as {
        imageDataUrl?: unknown;
        category?: unknown;
        title?: unknown;
      };

      if (typeof body.imageDataUrl !== 'string' || body.imageDataUrl.length > 600000) {
        res.status(400).json({
          aiAvailable: true,
          decision: 'rejected',
          reasonCode: 'invalid_image_format',
          reasonAr: 'صيغة الصورة أو حجمها غير صالحين للتحقق الميداني.',
        });
        return;
      }

      const match = VALID_DATA_URL_RE.exec(body.imageDataUrl);
      if (!match) {
        res.status(400).json({
          aiAvailable: true,
          decision: 'rejected',
          reasonCode: 'invalid_image_format',
          reasonAr: 'يُسمح فقط بصور JPG أو PNG أو WEBP.',
        });
        return;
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

      const ai = getGeminiClient();
      if (!ai) {
        res.json({
          aiAvailable: false,
          reason: 'no_api_key',
        });
        return;
      }

      const categoryDesc = CATEGORY_PROMPTS[category];

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'أنت نظام مراقبة بصري رسمي لمنصة بلدية بولاية الوادي بالجزائر (النظافة، الإنارة العمومية، التشجير). ' +
          'مهمتك فحص الصورة بدقة وصرامة وإخراج JSON فقط. ' +
          'اقبل الصورة فقط إذا كانت صورة ميدانية حقيقية التُقطت في الشارع أو الفضاء العام وتظهر فيها معالم مرتبطة بالنفايات أو الإنارة أو الأشجار/المساحات الخضراء أو الطريق العام المبلّغ عنه. ' +
          'ارفض فوراً: الصور الشخصية/السيلفي أو الوجوه الواضحة القريبة، لقطات الشاشة (Screenshots)، الميمز، الشعارات، الصور الدعائية أو المنتجات المعروضة للبيع، وأي صور إباحية أو عنيفة أو غير لائقة أو داخل غرف خاصة.',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text:
              `افحص هذه الصورة لبلاغ في محور: ${categoryDesc}.\n` +
              `وصف البلاغ المرفق: "${title}"\n` +
              `حدد هل الصورة مقبولة ميدانياً أم مرفوضة، وصنّف السبب إن وُجد مع رسالة رفض عربية مهذبة ومختصرة.`,
          },
        ],
        generation_config: {
          thinking_level: 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isFieldRelevant: {
                type: 'boolean',
                description:
                  'true only if the image is a genuine outdoor/field photo relevant to waste, public lighting, or trees/green areas.',
              },
              violationType: {
                type: 'string',
                enum: [
                  'none',
                  'image_selfie_or_face',
                  'image_screenshot_or_meme',
                  'image_ad_or_logo',
                  'image_nsfw_or_violent',
                  'image_off_topic',
                ],
                description: 'Specific violation classification if rejected, or none if approved.',
              },
              reasonAr: {
                type: 'string',
                description: 'Polite short Arabic explanation for the citizen.',
              },
            },
            required: ['isFieldRelevant', 'violationType', 'reasonAr'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.json({ aiAvailable: false, reason: 'empty_response' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        isFieldRelevant?: boolean;
        violationType?: string;
        reasonAr?: string;
      };

      const isApproved =
        parsed.isFieldRelevant === true &&
        (parsed.violationType === 'none' || !parsed.violationType);

      if (isApproved) {
        res.json({
          aiAvailable: true,
          decision: 'approved',
        });
        return;
      }

      res.json({
        aiAvailable: true,
        decision: 'rejected',
        reasonCode:
          parsed.violationType && parsed.violationType !== 'none'
            ? parsed.violationType
            : 'image_off_topic',
        reasonAr:
          parsed.reasonAr?.trim() ||
          'يُقبل فقط البلاغ الرسمي الخاص بالنفايات أو الإنارة أو التشجير مع صورة ميدانية مطابقة للموقع.',
      });
    } catch (err) {
      console.warn('Vision moderation unavailable, falling back to manual review:', err);
      res.json({
        aiAvailable: false,
        reason: 'vision_unavailable',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.use('*', async (req, res, next) => {
      try {
        const templatePath = path.resolve(process.cwd(), 'index.html');
        let html = fs.readFileSync(templatePath, 'utf-8');
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Rasd El Oued server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
