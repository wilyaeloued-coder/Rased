# رصد الوادي | المنظومة الولائية لمتابعة النظافة والإنارة والتشجير

منصة قيادة تنفيذية تفاعلية باللغة العربية (**RTL**) مخصصة لولاية الوادي (مدينة الألف قبة وقبة) لمتابعة وضعية **النظافة ورفع النفايات**، **الإنارة العمومية**، و**التشجير والمساحات الخضراء** مع خريطة ميدانية تفاعلية (**OpenStreetMap** و**قمر صناعي**)، وبوابة تبليغ وتتبع للمواطنين، وتقارير قابلة للطباعة، ودعم التثبيت كتطبيق ويب (**PWA**)، بالاعتماد الكامل على **Supabase** (PostgreSQL + Auth + Private Storage + Realtime + RLS + Edge Functions).

---

## النشر على Vercel والنطاق المخصص (`rased.myeloued.com`)

تم تجهيز ملف `vercel.json` في جذر المشروع لضبط:
- البناء عبر **Vite** (`npm run build` → مجلد `dist`).
- إعادة توجيه مسارات التطبيق الأحادي (**SPA Rewrites**) حتى تعمل روابط مثل `https://rased.myeloued.com/track` مباشرة برمز `200 OK`.
- ترويسات الأمان ومنع تخزين `sw.js` مؤقتاً لضمان وصول تحديثات التطبيق المثبت (**PWA**) فوراً.

### متغيرات البيئة المطلوبة في Vercel
من **Vercel → Project → Settings → Environment Variables** أضف:
- `VITE_SUPABASE_URL` = `https://crswpttxqxrgnwarkpwj.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY` = مفتاح النشر العام (Publishable Key) الخاص بمشروع Supabase

> **ملاحظة DNS:** النطاق `rased.myeloued.com` موجّه إلى Vercel (`0c84d3fe4dd0e9e6.vercel-dns-017.com`). إذا ظهر خطأ 404 قديم من GitHub Pages على جهاز معيّن، نفّذ مسح ذاكرة DNS (`ipconfig /flushdns` على ويندوز) أو أزل أي سجل DNS قديم لـ GitHub Pages من لوحة النطاق.

---

## إعداد بيئة Supabase

1. أنشئ ملف `.env` محلياً انطلاقاً من `.env.example`:
   ```env
   VITE_SUPABASE_URL=https://crswpttxqxrgnwarkpwj.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   ```
   > يُمنع وضع `service_role` أو أي مفتاح سري في الواجهة الأمامية أو متغيرات `VITE_*`.

2. نفّذ سكربت الحماية والصلاحيات غير التدميري من **Supabase SQL Editor**:
   - الملف: `supabase/migrations/001_rased_security_rls_and_triggers.sql`

3. **(اختياري لبوابة المواطن والفحص البصري السحابي)** انشر وظائف Edge Functions:
   ```bash
   supabase functions deploy moderate-image
   supabase functions deploy citizen-portal
   supabase functions deploy signed-attachment
   ```
   مع ضبط سرّ الذكاء الاصطناعي عند الحاجة:
   ```bash
   supabase secrets set GEMINI_API_KEY=your_gemini_key
   ```

4. تأكد في **Supabase → Authentication → URL Configuration** من إضافة:
   - Site URL: `https://rased.myeloued.com`
   - Redirect URLs: `https://rased.myeloued.com/**`

---

## التشغيل المحلي والتحقق

```bash
npm install
npm run dev
```

```bash
npm run lint
npm run build
```
