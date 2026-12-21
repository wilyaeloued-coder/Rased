import { useRef, useState, type ChangeEvent } from 'react';
import {
  X,
  Download,
  Upload,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import type { FieldRecord } from '../types/rasd';
import {
  exportRecordsAsCSV,
  exportRecordsAsJSON,
  validateImportedRecords,
} from '../utils/storage';

interface DataReportsModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: FieldRecord[];
  onImportRecords: (records: FieldRecord[]) => void;
  onClearAll: () => Promise<void> | void;
  onResetDemo: () => void;
  onPrintReport: () => void;
  cloudMode?: boolean;
  isAdmin?: boolean;
}

export function DataReportsModal({
  isOpen,
  onClose,
  records,
  onImportRecords,
  onClearAll,
  onResetDemo,
  onPrintReport,
  cloudMode = false,
  isAdmin = false,
}: DataReportsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const canClearAll = !cloudMode || isAdmin;

  if (!isOpen) return null;

  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const validated = validateImportedRecords(parsed);
        if (!validated) {
          setFeedback({
            type: 'error',
            text: 'الملف غير مطابق لصيغة بيانات رصد الوادي أو لا يحتوي على سجلات صالحة.',
          });
          return;
        }
        onImportRecords(validated);
        setFeedback({
          type: 'success',
          text: `تم استيراد ${validated.length} سجلاً ميدانياً وحفظها محلياً بنجاح.`,
        });
      } catch {
        setFeedback({
          type: 'error',
          text: 'تعذر قراءة ملف JSON. يرجى التحقق من سلامة الملف.',
        });
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="البيانات والتقارير"
    >
      <div
        className="absolute inset-0 bg-[#110D07]/60 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="bg-[#2A1F10] text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold">البيانات والتقارير التنفيذية</h2>
            <p className="text-xs text-amber-100/80 mt-0.5 tabular-nums">
              التخزين المحلي يضم حالياً {records.length} سجلاً ميدانياً دون الحاجة للاتصال بخادم خارجي
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-amber-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {feedback && (
            <div
              className={`flex items-start gap-2.5 p-3 rounded-lg border text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-[#16A34A]'
                  : 'bg-red-50 border-red-200 text-[#DC2626]'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Print Executive Summary */}
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-between gap-4">
            <div>
              <div className="font-display text-sm font-bold text-slate-900">
                طباعة التقرير التنفيذي (مقاس A4)
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                ملخص رسمي مهيأ للطباعة أو الحفظ بصيغة PDF لعرضه على السيد الوالي
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                window.setTimeout(onPrintReport, 150);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#9A7418] text-[#2A1F10] text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              طباعة التقرير
            </button>
          </div>

          {/* Export / Import Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                exportRecordsAsCSV(records);
                setFeedback({
                  type: 'success',
                  text: 'تم تصدير ملف CSV متوافق مع Excel واللغة العربية (UTF-8 BOM).',
                });
              }}
              className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:border-[#2A1F10] hover:bg-slate-50 text-right transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  تصدير Excel / CSV
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  ترميز UTF-8 BOM يدعم الحروف العربية مباشرة
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                exportRecordsAsJSON(records);
                setFeedback({
                  type: 'success',
                  text: 'تم تحميل نسخة احتياطية كاملة بصيغة JSON.',
                });
              }}
              className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:border-[#2A1F10] hover:bg-slate-50 text-right transition-colors cursor-pointer"
            >
              <Download className="w-5 h-5 text-[#2A1F10] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  تصدير نسخة JSON
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  لحفظ قاعدة البيانات المحلية أو نقلها لجهاز آخر
                </div>
              </div>
            </button>

            <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:border-[#2A1F10] hover:bg-slate-50 text-right transition-colors cursor-pointer sm:col-span-2">
              <Upload className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  استيراد ملف بيانات JSON
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  استعادة سابقة أو دمج ملف ميداني تم تصديره من مصالح البلدية
                </div>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportFile}
              />
            </label>
          </div>

          {/* Clear All Data & Optional Demo Restore */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-600 font-semibold">
                {cloudMode
                  ? 'تفريغ جميع البلاغات المسجلة في قاعدة البيانات السحابية للبدء من الصفر'
                  : 'تفريغ جميع البيانات المحلية المسجلة للبدء من الصفر'}
              </span>
              {!canClearAll ? (
                <span className="text-[10px] text-slate-400 shrink-0">للمشرف فقط</span>
              ) : !confirmClear ? (
                <button
                  type="button"
                  disabled={records.length === 0}
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 bg-red-50 text-[#DC2626] hover:bg-red-100 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  تفريغ الكل
                </button>
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={clearing}
                    onClick={async () => {
                      setClearing(true);
                      try {
                        await onClearAll();
                        setConfirmClear(false);
                        setFeedback({
                          type: 'success',
                          text: 'تم تفريغ جميع البيانات بنجاح. المنظومة الآن فارغة وجاهزة للعمل الفعلي.',
                        });
                      } finally {
                        setClearing(false);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-md bg-[#DC2626] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {clearing ? 'جارٍ التفريغ...' : 'تأكيد التفريغ'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1.5 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>

            {!cloudMode && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">
                  تحميل البيانات التجريبية النموذجية عند الحاجة فقط للمعاينة
                </span>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600 hover:text-[#231A0E] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    بيانات تجريبية
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onResetDemo();
                        setConfirmReset(false);
                        setFeedback({
                          type: 'success',
                          text: 'تمت إعادة تحميل البيانات النموذجية الأساسية بنجاح.',
                        });
                      }}
                      className="px-2.5 py-1.5 rounded-md bg-[#D4AF37] text-[#231A0E] text-xs font-bold cursor-pointer"
                    >
                      تأكيد
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-2.5 py-1.5 rounded-md bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
