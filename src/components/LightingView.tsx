import { useState } from 'react';
import { Plus, Lightbulb } from 'lucide-react';
import type { FieldRecord, LightingAxis, RecordStatus } from '../types/rasd';
import { formatArabicDate, getElapsedHours } from '../utils/formatters';
import { PriorityText, SlaText } from './StatusIndicator';

interface LightingViewProps {
  records: FieldRecord[];
  onSelectRecord: (record: FieldRecord) => void;
  onUpdateStatus: (id: string, status: RecordStatus) => void;
  onOpenAddModal: () => void;
}

export function LightingView({
  records,
  onSelectRecord,
  onUpdateStatus,
  onOpenAddModal,
}: LightingViewProps) {
  const [axisFilter, setAxisFilter] = useState<'الكل' | LightingAxis>('الكل');
  const [faultFilter, setFaultFilter] = useState<string>('الكل');

  const baseRecords = records.filter((r) => r.category === 'lighting');
  const filteredRecords = baseRecords
    .filter((r) => axisFilter === 'الكل' || r.lightingAxis === axisFilter)
    .filter((r) => faultFilter === 'الكل' || r.lightingFaultType === faultFilter);

  const delayedCount = baseRecords.filter(
    (r) => r.status !== 'completed' && getElapsedHours(r.reportedAt) >= 48
  ).length;
  const affectedPoles = baseRecords
    .filter((r) => r.status !== 'completed')
    .reduce((acc, r) => acc + (r.affectedPolesCount ?? 0), 0);

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#006233]">
            الإنارة العمومية
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {baseRecords.length} بلاغ إنارة · {affectedPoles} عمود متأثر حالياً ·{' '}
            <span className={delayedCount > 0 ? 'text-[#DC2626] font-bold' : ''}>
              {delayedCount} متأخر (+48 ساعة)
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#006233] hover:bg-[#00391D] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          تسجيل عطب إنارة
        </button>
      </div>

      {/* Filters bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
          {(['الكل', 'المحاور الكبرى', 'الأحياء السكنية', 'محيط المؤسسات'] as const).map(
            (axis) => (
              <button
                key={axis}
                type="button"
                onClick={() => setAxisFilter(axis)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  axisFilter === axis
                    ? 'bg-white text-[#006233] shadow-sm'
                    : 'text-slate-600 hover:text-[#006233]'
                }`}
              >
                {axis}
              </button>
            )
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {['الكل', 'مصباح تالف', 'كابل مقطوع', 'خزانة تحكم', 'تخريب'].map((fault) => (
            <button
              key={fault}
              type="button"
              onClick={() => setFaultFilter(fault)}
              className={`px-2.5 py-1 rounded-md border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                faultFilter === fault
                  ? 'bg-[#006233] text-white border-[#006233]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {fault}
            </button>
          ))}
        </div>
      </div>

      {/* Fault summary strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {['مصباح تالف', 'كابل مقطوع', 'خزانة تحكم', 'تخريب'].map((fault) => {
          const subset = baseRecords.filter((r) => r.lightingFaultType === fault);
          const open = subset.filter((r) => r.status !== 'completed').length;
          return (
            <div
              key={fault}
              className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between"
            >
              <div>
                <div className="text-xs font-semibold text-slate-600">{fault}</div>
                <div className="font-display text-xl font-extrabold text-[#006233] tabular-nums mt-0.5">
                  {subset.length}
                </div>
              </div>
              <div className="text-left text-[11px] font-semibold tabular-nums">
                {open > 0 ? (
                  <span className="text-[#D97706]">{open} قيد المتابعة</span>
                ) : (
                  <span className="text-[#16A34A]">مستقر</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Data Table */}
      {filteredRecords.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 text-center text-sm text-slate-500">
          لا توجد أعطاب مطابقة للمحور أو الفئة المختارة.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F4F7F5] border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-4 whitespace-nowrap">الرمز</th>
                  <th className="py-3 px-4 whitespace-nowrap">العطب والموقع</th>
                  <th className="py-3 px-4 whitespace-nowrap">الفئة</th>
                  <th className="py-3 px-4 whitespace-nowrap">المحور</th>
                  <th className="py-3 px-4 whitespace-nowrap">الأعمدة</th>
                  <th className="py-3 px-4 whitespace-nowrap">مؤشر آجال المعالجة (SLA)</th>
                  <th className="py-3 px-4 whitespace-nowrap">الأولوية</th>
                  <th className="py-3 px-4 whitespace-nowrap">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.map((rec) => {
                  const elapsed = getElapsedHours(rec.reportedAt);
                  const delayed = rec.status !== 'completed' && elapsed >= 48;
                  return (
                    <tr
                      key={rec.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        delayed ? 'bg-red-50/25' : ''
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectRecord(rec)}
                          className="font-mono text-xs font-bold text-[#006233] hover:text-[#006233] tabular-nums cursor-pointer"
                        >
                          {rec.code}
                        </button>
                      </td>
                      <td className="py-3 px-4 min-w-[240px]">
                        <button
                          type="button"
                          onClick={() => onSelectRecord(rec)}
                          className="text-right group cursor-pointer"
                        >
                          <div className="font-semibold text-xs text-slate-900 group-hover:text-[#006233] flex items-center gap-1.5">
                            <Lightbulb className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                            <span>{rec.title}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            بلدية {rec.municipality} · {rec.neighborhood} · {formatArabicDate(rec.reportedAt)}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                        {rec.lightingFaultType || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {rec.lightingAxis || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-bold text-slate-900 whitespace-nowrap tabular-nums">
                        {rec.affectedPolesCount ?? '—'} عمود
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <SlaText hours={elapsed} status={rec.status} showMeter />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <PriorityText priority={rec.priority} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          value={rec.status}
                          onChange={(e) =>
                            onUpdateStatus(rec.id, e.target.value as RecordStatus)
                          }
                          className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border bg-white cursor-pointer ${
                            rec.status === 'completed'
                              ? 'border-emerald-300 text-[#16A34A]'
                              : rec.status === 'in_progress'
                                ? 'border-amber-300 text-[#D97706]'
                                : 'border-red-300 text-[#DC2626]'
                          }`}
                        >
                          <option value="new">جديد</option>
                          <option value="in_progress">قيد المعالجة</option>
                          <option value="completed">مكتمل</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
