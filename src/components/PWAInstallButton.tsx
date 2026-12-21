import { useState } from 'react';
import { Download, Loader2, MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header' | 'banner' | 'floating';
}

const DISMISS_KEY = 'rasd_pwa_banner_dismissed_v1';

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const {
    hasNativePrompt,
    isInstalled,
    isIOS,
    showIOSGuide,
    setShowIOSGuide,
    promptInstall,
  } = usePWAInstall();
  const [showManualGuide, setShowManualGuide] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  if (isInstalled) return null;
  if ((variant === 'banner' || variant === 'floating') && dismissed) return null;

  const handleClick = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const result = await promptInstall();
      if (result === 'unavailable') {
        setShowManualGuide(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_KEY, 'true');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <>
      {variant === 'sidebar' && (
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleClick()}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#FCEAB0] text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
        >
          {installing ? (
            <Loader2 className="w-4 h-4 text-[#D4AF37] animate-spin shrink-0" />
          ) : (
            <Download className="w-4 h-4 text-[#D4AF37] shrink-0" />
          )}
          <span>تثبيت المنصة كتطبيق</span>
        </button>
      )}

      {variant === 'header' && (
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleClick()}
          className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89628] text-[#231A0E] text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60"
          aria-label="تثبيت التطبيق على الهاتف"
          title="تثبيت تطبيق رصد الوادي مباشرة على الهاتف"
        >
          {installing ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <Download className="w-4 h-4 shrink-0" />
          )}
          <span className="hidden sm:inline">تثبيت التطبيق</span>
        </button>
      )}

      {variant === 'banner' && (
        <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-3.5 sm:p-4 shadow-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#231A0E] text-[#D4AF37] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-xs sm:text-sm font-extrabold text-[#231A0E] truncate">
                ثبّت تطبيق رصد الوادي على هاتفك
              </div>
              <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                {hasNativePrompt
                  ? 'جاهز للتثبيت المباشر بنقرة واحدة من الشاشة الرئيسية.'
                  : 'وصول فوري من الشاشة الرئيسية للتبليغ وتتبع البلاغات.'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleClick()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#B89628] text-[#231A0E] text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60"
            >
              {installing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              تثبيت الآن
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              aria-label="إخفاء رسالة التثبيت"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {variant === 'floating' && (
        <div
          className="fixed bottom-[72px] md:bottom-5 inset-x-3 md:inset-x-auto md:right-5 md:w-[370px] z-[900] no-print bg-[#231A0E] text-white border border-[#D4AF37]/60 rounded-2xl p-3.5 shadow-2xl flex items-center justify-between gap-3"
          role="region"
          aria-label="تثبيت التطبيق"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#F0D06B] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-xs font-extrabold text-white truncate">
                تثبيت تطبيق رصد الوادي
              </div>
              <div className="text-[10px] text-[#FCEAB0]/90 leading-snug mt-0.5 truncate">
                {hasNativePrompt
                  ? 'جاهز للتثبيت المباشر على هاتفك'
                  : 'أضف التطبيق إلى شاشتك الرئيسية'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleClick()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#B89628] text-[#231A0E] text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60"
            >
              {installing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 shrink-0" />
              )}
              تثبيت الآن
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="p-1.5 rounded-lg text-amber-100/70 hover:bg-white/10 cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {(showIOSGuide || showManualGuide) && (
        <div
          className="fixed inset-0 z-[1300] bg-[#110D07]/70 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="دليل تثبيت التطبيق على الهاتف"
        >
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-[#E6D5A8] text-[#231A0E] space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display text-base font-extrabold">
                {showIOSGuide || isIOS
                  ? 'تثبيت رصد الوادي على iPhone / iPad'
                  : 'تثبيت رصد الوادي على هاتفك'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowIOSGuide(false);
                  setShowManualGuide(false);
                }}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {showIOSGuide || isIOS ? (
              <ol className="text-xs text-slate-700 space-y-2.5 leading-relaxed list-decimal pr-4">
                <li>
                  افتح الموقع عبر متصفح <strong>Safari</strong> واضغط على زر{' '}
                  <strong>المشاركة</strong>{' '}
                  <Share className="w-3.5 h-3.5 inline mx-1 text-sky-600" /> أسفل الشاشة.
                </li>
                <li>
                  اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                </li>
                <li>
                  اضغط <strong>إضافة</strong> ليظهر تطبيق رصد الوادي مباشرة بين تطبيقات هاتفك.
                </li>
              </ol>
            ) : (
              <ol className="text-xs text-slate-700 space-y-2.5 leading-relaxed list-decimal pr-4">
                <li>
                  افتح الرابط عبر <strong>Google Chrome</strong> واضغط على قائمة المتصفح{' '}
                  <MoreVertical className="w-3.5 h-3.5 inline mx-0.5 text-[#9A7418]" /> أعلى
                  أو أسفل الشاشة.
                </li>
                <li>
                  اختر <strong>تثبيت التطبيق</strong> أو{' '}
                  <strong>إضافة إلى الشاشة الرئيسية</strong>.
                </li>
                <li>
                  أكد الاختيار ليظهر تطبيق <strong>رصد الوادي</strong> مباشرة على هاتفك.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => {
                setShowIOSGuide(false);
                setShowManualGuide(false);
              }}
              className="w-full py-2.5 rounded-xl bg-[#231A0E] text-white text-xs font-bold cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
}
