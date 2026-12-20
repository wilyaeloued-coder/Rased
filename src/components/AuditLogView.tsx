import { ClipboardList, PlusCircle, RefreshCw, Trash2, Database, UserCheck, ShieldCheck } from 'lucide-react';
import { AUDIT_ACTION_LABELS, type AuditActionType, type AuditLogEntry } from '../types/rasd';
import { formatArabicDateTime } from '../utils/formatters';

interface AuditLogViewProps {
  logs: AuditLogEntry[];
  cloudMode: boolean;
  isAdmin: boolean;
}

const ACTION_META: Record<
  AuditActionType,
  { icon: typeof PlusCircle; bg: string; text: string; border: string }
> = {
  create: {
    icon: PlusCircle,
    bg: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
  },
  status_update: {
    icon: RefreshCw,
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    border: 'border-amber-200',
  },
  delete: {
    icon: Trash2,
    bg: 'bg-red-50',
    text: 'text-red-700',
    border: 'border-red-200',
  },
  seed: {
    icon: Database,
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
  },
};

export function AuditLogView({ logs, cloudMode, isAdmin }: AuditLogViewProps) {
  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-[#E5DEC9] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#0B1528] text-[#C8A24A] flex items-center justify-center shrink-0">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold text-[#0B1528]">
              سجل التدقيق والمتابعة الرسمي
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              توثيق زمني غير قابل للتعديل أو الحذف لكل عمليات الإضافة وتحديث الحالات والحذف على مستوى المنظومة.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-bold ${
              cloudMode
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            {cloudMode ? 'متصل بقاعدة البيانات السحابية' : 'سجل الجلسة المحلية (معاينة)'}
          </span>
          {cloudMode && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C8A24A]/40 bg-[#C8A24A]/10 text-[#0B1528] font-bold">
              {isAdmin ? <ShieldCheck className="w-3.5 h-3.5 text-[#A68232]" /> : <UserCheck className="w-3.5 h-3.5 text-[#A68232]" />}
              {isAdmin ? 'صلاحية: مشرف الولاية' : 'صلاحية: عون ميداني'}
            </span>
          )}
        </div>
      </div>

      {/* Audit Entries */}
      <div className="bg-white rounded-2xl border border-[#E5DEC9] shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-[#FAF9F6]">
          <span className="text-xs font-bold text-[#0B1528]">
            العمليات الموثقة ({logs.length})
          </span>
          <span className="text-[11px] text-slate-500">
            مرتبة من الأحدث إلى الأقدم
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="text-sm font-bold text-slate-700">لا توجد عمليات مسجلة بعد</div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              ستظهر هنا تلقائياً كل عملية إضافة بلاغ أو تحديث حالة تدخل أو حذف فور تنفيذها.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {logs.map((entry) => {
              const meta = ACTION_META[entry.action] || ACTION_META.create;
              const Icon = meta.icon;
              return (
                <div
                  key={entry.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-[#FAF9F6] transition-colors"
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${meta.bg} ${meta.text} ${meta.border}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${meta.bg} ${meta.text} ${meta.border}`}
                        >
                          {AUDIT_ACTION_LABELS[entry.action] || entry.action}
                        </span>
                        <span className="text-xs font-bold text-[#0B1528] tabular-nums">
                          {entry.recordCode}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-xs text-slate-600 font-medium">
                          {entry.actorName}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                        {entry.summary}
                      </p>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap shrink-0 sm:text-left">
                    {formatArabicDateTime(entry.createdAt)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
