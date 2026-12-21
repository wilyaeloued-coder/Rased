import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { canInstall, showIOSGuide, setShowIOSGuide, promptInstall } = usePWAInstall();

  if (!canInstall) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => void promptInstall()}
        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#FCEAB0] text-xs font-bold transition-colors cursor-pointer"
      >
        <Download className="w-4 h-4 text-[#D4AF37] shrink-0" />
        <span>تثبيت المنصة كتطبيق</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[1300] bg-[#110D07]/70 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="دليل تثبيت التطبيق على iOS"
        >
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-[#E6D5A8] text-[#231A0E] space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display text-base font-extrabold">
                تثبيت رصد الوادي على iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="text-xs text-slate-700 space-y-2.5 leading-relaxed list-decimal pr-4">
              <li>
                اضغط على زر <strong>المشاركة</strong> <Share className="w-3.5 h-3.5 inline mx-1 text-sky-600" /> أسفل متصفح Safari.
              </li>
              <li>
                اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
              </li>
              <li>اضغط <strong>إضافة</strong> ليظهر تطبيق رصد الوادي مباشرة على جهازك.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 rounded-lg bg-[#231A0E] text-white text-xs font-bold cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
}
