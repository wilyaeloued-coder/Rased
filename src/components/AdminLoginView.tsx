import { useState, type FormEvent } from 'react';
import {
  ShieldCheck,
  LogIn,
  ArrowRight,
  AlertCircle,
  Loader2,
  KeyRound,
  Mail,
  Sun,
  Moon,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { ElOuedEmblem } from './ElOuedEmblem';

interface AdminLoginViewProps {
  onEmailLogin: (email: string, password: string) => Promise<boolean>;
  onRequestPasswordReset: (email: string) => Promise<boolean>;
  onCompletePasswordReset: (newPassword: string) => Promise<boolean>;
  onBackToPortal: () => void;
  authBusy: boolean;
  authError: string | null;
  authNotice: string | null;
  isPasswordRecovery: boolean;
  supabaseConfigured: boolean;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

export function AdminLoginView({
  onEmailLogin,
  onRequestPasswordReset,
  onCompletePasswordReset,
  onBackToPortal,
  authBusy,
  authError,
  authNotice,
  isPasswordRecovery,
  supabaseConfigured,
  isDark = false,
  onToggleTheme,
}: AdminLoginViewProps) {
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState('');

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    await onEmailLogin(email, password);
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    const ok = await onRequestPasswordReset(email);
    if (ok) {
      setMode('login');
    }
  };

  const handleRecoverySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError('');
    if (newPassword.length < 8) {
      setLocalError('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError('تأكيد كلمة المرور غير متطابق.');
      return;
    }
    await onCompletePasswordReset(newPassword);
  };

  return (
    <div
      dir="rtl"
      className="no-print eloued-login-bg min-h-screen text-[#004B27] flex flex-col items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white/95 backdrop-blur-sm border border-[#D7E2DC] rounded-2xl shadow-2xl overflow-hidden">
        <div className="algeria-tricolor-rule w-full" />
        <div className="relative bg-[#004B27] text-white px-6 py-6 text-center space-y-2.5">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold transition-colors cursor-pointer"
              aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              title={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
            >
              {isDark ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-[#FFFFFF]" />
                  <span>نهاري</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-emerald-200" />
                  <span>ليلي</span>
                </>
              )}
            </button>
          )}
          <div className="flex justify-center">
            <ElOuedEmblem className="w-16 h-16" variant="dark" />
          </div>
          <div className="text-[11px] font-semibold text-white/80">
            الجمهورية الجزائرية الديمقراطية الشعبية
          </div>
          <h1 className="font-display text-xl font-extrabold">
            {isPasswordRecovery
              ? 'إعادة تعيين كلمة المرور'
              : mode === 'forgot'
                ? 'استعادة كلمة المرور'
                : 'لوحة التحكم والمتابعة الإدارية'}
          </h1>
          <p className="text-xs text-emerald-200 font-semibold">
            رصد الوادي — ولاية الوادي
          </p>
        </div>

        <div className="p-6 space-y-5">
          {!supabaseConfigured && (
            <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl px-3.5 py-3 text-xs font-semibold leading-relaxed space-y-1">
              <div className="font-extrabold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-[#D97706] shrink-0" />
                إعداد الاتصال بـ Supabase مطلوب
              </div>
              <p>
                يرجى إضافة المتغير <code dir="ltr" className="font-mono bg-amber-100 px-1 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code> في ملف البيئة لتفعيل تسجيل الدخول الآمن وصلاحيات الإدارة.
              </p>
            </div>
          )}

          {(localError || authError) && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-[#DC2626] rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{localError || authError}</span>
            </div>
          )}

          {authNotice && (
            <div
              role="status"
              className="bg-emerald-50 border border-emerald-200 text-[#15803D] rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{authNotice}</span>
            </div>
          )}

          {isPasswordRecovery ? (
            <form onSubmit={(e) => void handleRecoverySubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  كلمة المرور الجديدة
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="8 أحرف على الأقل"
                  autoComplete="new-password"
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-[#EDF2EF] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  تأكيد كلمة المرور الجديدة
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="أعد كتابة كلمة المرور"
                  autoComplete="new-password"
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-[#EDF2EF] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#006233] hover:bg-[#004B27] text-white text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60"
              >
                {authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Lock className="w-4 h-4 shrink-0" />
                )}
                حفظ كلمة المرور الجديدة
              </button>
            </form>
          ) : mode === 'forgot' ? (
            <form onSubmit={(e) => void handleForgotSubmit(e)} className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                أدخل البريد الإلكتروني المعتمد لحسابك (المسؤول أو العون الميداني) لإرسال رابط استعادة كلمة المرور.
              </p>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  البريد الإلكتروني الرسمي
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@eloued.dz"
                    autoComplete="email"
                    dir="ltr"
                    className="w-full pr-9 pl-3.5 py-2.5 rounded-xl border border-slate-300 bg-[#EDF2EF] focus:bg-white text-sm text-right focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={authBusy || !supabaseConfigured}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#006233] hover:bg-[#004B27] text-white text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60"
              >
                {authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <KeyRound className="w-4 h-4 shrink-0" />
                )}
                إرسال رابط الاستعادة
              </button>

              <button
                type="button"
                onClick={() => {
                  setLocalError('');
                  setMode('login');
                }}
                className="w-full text-xs font-bold text-[#006233] hover:underline cursor-pointer"
              >
                العودة إلى تسجيل الدخول
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  البريد الإلكتروني الرسمي
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@rased.myeloued.com"
                    autoComplete="email"
                    dir="ltr"
                    className="w-full pr-9 pl-3.5 py-2.5 rounded-xl border border-slate-300 bg-[#EDF2EF] focus:bg-white text-sm text-right focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    كلمة المرور
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalError('');
                      setMode('forgot');
                    }}
                    className="text-[11px] font-bold text-[#006233] hover:underline cursor-pointer"
                  >
                    نسيت كلمة المرور؟
                  </button>
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-[#EDF2EF] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={authBusy || !supabaseConfigured}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#006233] hover:bg-[#004B27] text-white text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60"
              >
                {authBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <LogIn className="w-4 h-4 shrink-0" />
                )}
                تسجيل الدخول الآمن
              </button>

              <div className="bg-[#EDF2EF] border border-[#D7E2DC] rounded-xl px-3.5 py-2.5 text-[11px] text-slate-600 text-center leading-relaxed">
                <ShieldCheck className="w-3.5 h-3.5 inline ml-1 text-[#006233]" />
                الدخول مقتصر على المسؤول العام (<strong dir="ltr">admin</strong>) والأعوان الميدانيين (<strong dir="ltr">field_officer</strong>) المعتمدين في قاعدة البيانات.
              </div>
            </form>
          )}

          <button
            type="button"
            onClick={onBackToPortal}
            className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#004B27] pt-1 cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            العودة إلى بوابة التبليغ وتتبع البلاغات
          </button>
        </div>
      </div>
    </div>
  );
}
