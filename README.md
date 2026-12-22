# رصد الوادي | المنظومة الولائية لمتابعة النظافة والإنارة والتشجير

منصة قيادة تنفيذية تفاعلية باللغة العربية (**RTL**) مخصصة لولاية الوادي (مدينة الألف قبة وقبة) لمتابعة وضعية **النظافة ورفع النفايات**، **الإنارة العمومية**، و**التشجير والمساحات الخضراء** مع خريطة ميدانية تفاعلية (**OpenStreetMap** و**قمر صناعي**)، وبوابة تبليغ وتتبع للمواطنين، وتقارير قابلة للطباعة، وسجل تدقيق آلي غير قابل للتلاعب، ودعم التثبيت كتطبيق ويب (**PWA**)، بالاعتماد الكامل على **Supabase** (PostgreSQL + Auth + Private Storage + Realtime + RLS + Edge Functions).

---

## إعداد بيئة Supabase

1. أنشئ ملف `.env` انطلاقاً من `.env.example`:
   ```env
   VITE_SUPABASE_URL=https://crswpttxqxrgnwarkpwj.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   ```
   > يُمنع وضع `service_role` أو أي مفتاح سري في الواجهة الأمامية أو متغيرات `VITE_*`.

2. نفّذ سكربت الحماية والصلاحيات غير التدميري من **Supabase SQL Editor**:
   - الملف: `supabase/migrations/001_rased_security_rls_and_triggers.sql`
   - يتضمن السكربت:
     - التحقق الآمن من الأعمدة المطلوبة في `profiles` و`field_records` و`audit_logs` و`moderation_rejections` دون حذف أو تغيير أي أعمدة قائمة.
     - تفعيل دوال الصلاحيات (`admin` / `field_officer`) وحماية جدول `profiles` من ترقية الصلاحيات.
     - تفعيل **Row Level Security (RLS)** على جميع الجداول وعلى مساحة التخزين الخاصة `rased-attachments` (وفق مسار `USER_ID/REPORT_ID/filename`).
     - إنشاء Trigger آلي غير قابل للتلاعب لتسجيل كل العمليات (`INSERT`/`UPDATE`/`DELETE`) في `audit_logs`.

3. **(اختياري لتشغيل بوابة المواطنين بدون Anonymous Sign-Ins أو للفحص البصري السحابي)** انشر وظائف Edge Functions:
   ```bash
   supabase functions deploy moderate-image
   supabase functions deploy citizen-portal
   supabase functions deploy signed-attachment
   ```
   مع ضبط سرّ الذكاء الاصطناعي عند الحاجة:
   ```bash
   supabase secrets set GEMINI_API_KEY=your_gemini_key
   ```

4. تأكد في **Supabase → Authentication → URL Configuration** من إضافة رابط المنصة:
   - Site URL: `https://rased.myeloued.com`
   - Redirect URLs: `https://rased.myeloued.com/**` (لاستعادة كلمة المرور وتسجيل الدخول).

---

## النشر التلقائي على GitHub Pages

تم تجهيز ملف سير العمل في: `.github/workflows/deploy.yml`

### خطوات التفعيل:
1. أضف السر `VITE_SUPABASE_PUBLISHABLE_KEY` في إعدادات المستودع: **Settings → Secrets and variables → Actions**.
2. في **Settings → Pages** اختر المصدر: **GitHub Actions**.
3. ادفع التغييرات إلى فرع `main` أو `master` ليتم البناء والنشر تلقائياً على **`https://rased.myeloued.com/`** مع تضمين `CNAME` و`404.html`.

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
