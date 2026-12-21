import { useState, type FormEvent } from 'react';
import {
  ShieldCheck,
  LogIn,
  ArrowRight,
  AlertCircle,
  Loader2,
  KeyRound,
  Sun,
  Moon,
} from 'lucide-react';
import { ElOuedEmblem } from './ElOuedEmblem';

interface AdminLoginViewProps {
  onLocalLogin: () => void;
  onGoogleLogin: () => Promise<void>;
  onBackToPortal: () => void;
  authBusy: boolean;
  authError: string | null;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

export function AdminLoginView({
  onLocalLogin,
  onGoogleLogin,
  onBackToPortal,
  authBusy,
  authError,
  isDark = false,
  onToggleTheme,
}: AdminLoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (username.trim().toLowerCase() === 'admin' && password === 'admin') {
      onLocalLogin();
      return;
    }
    setError('بيانات الدخول غير صحيحة. للمعاينة المحلية استخدم: admin / admin');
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
          <h1 className="font-display text-xl font-extrabold">لوحة التحكم والمتابعة الإدارية</h1>
          <p className="text-xs text-emerald-200 font-semibold">
            رصد الوادي — ولاية الوادي
          </p>
        </div>

        <div className="p-6 space-y-5">
          {(error || authError) && (
            <div className="bg-red-50 border border-red-200 text-[#DC2626] rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error || authError}</span>
            </div>
          )}

          {/* Google Firebase Login */}
          <button
            type="button"
            disabled={authBusy}
            onClick={() => void onGoogleLogin()}
            className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-[#006233] hover:bg-[#004B27] text-white text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60"
          >
            {authBusy ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <LogIn className="w-4 h-4 shrink-0" />
            )}
            الدخول السحابي الرسمي بحساب Google
          </button>

          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <div className="flex-1 h-px bg-slate-200" />
            <span>أو وضع الإدارة المحلي للمعاينة</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          {/* Local Preview Credentials Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                اسم المستخدم
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                autoComplete="username"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-[#EDF2EF] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                رمز المرور
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="•••••"
                autoComplete="current-password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-[#EDF2EF] focus:bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#004B27] hover:bg-[#00391D] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-emerald-200" />
              دخول وضع المعاينة المحلي
            </button>

            <div className="bg-[#EDF2EF] border border-[#D7E2DC] rounded-xl px-3.5 py-2.5 text-[11px] text-slate-600 text-center">
              <ShieldCheck className="w-3.5 h-3.5 inline ml-1 text-[#006233]" />
              بيانات المعاينة (قراءة فقط): <strong dir="ltr">admin</strong> · <strong dir="ltr">admin</strong>
              <div className="text-[10px] text-amber-800 font-semibold mt-1">
                لتحديث حالة البلاغات وإرفاق صور بعد العملية ومزامنتها للمواطن، استخدم زر الدخول بحساب Google أعلاه.
              </div>
            </div>
          </form>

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
