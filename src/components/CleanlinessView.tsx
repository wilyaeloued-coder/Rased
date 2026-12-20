import { useState } from 'react';
import { LayoutGrid, List, Plus, Eye } from 'lucide-react';
import type { FieldRecord, RecordStatus } from '../types/rasd';
import { formatArabicDate, getElapsedHours } from '../utils/formatters';
import {
  PriorityText,
  ResilientImage,
  SlaText,
  StatusProgressSteps,
  StatusText,
} from './StatusIndicator';

interface CleanlinessViewProps {
  records: FieldRecord[];
  onSelectRecord: (record: FieldRecord) => void;
  onUpdateStatus: (id: string, status: RecordStatus) => void;
  onOpenAddModal: () => void;
}

export function CleanlinessView({
  records,
  onSelectRecord,
  onUpdateStatus,
  onOpenAddModal,
}: CleanlinessViewProps) {
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [typeFilter, setTypeFilter] = useState<string>('الكل');

  const cleanlinessRecords = records
    .filter((r) => r.category === 'cleanliness')
    .filter((r) => typeFilter === 'الكل' || r.cleanlinessType === typeFilter);

  const openCount = cleanlinessRecords.filter((r) => r.status !== 'completed').length;
  const completedCount = cleanlinessRecords.filter((r) => r.status === 'completed').length;

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F172A]">
            النظافة ورفع النفايات
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {cleanlinessRecords.length} نقطة مسجلة · {openCount} مفتوحة · {completedCount} تمت معالجتها
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Type filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {['الكل', 'نقطة سوداء', 'مخلفات بناء', 'حاوية ممتلئة'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  typeFilter === t
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-slate-600 hover:text-[#0F172A]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Table / Cards toggle */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-slate-500 hover:text-[#0F172A]'
              }`}
              title="عرض الجدول"
              aria-label="عرض الجدول"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-slate-500 hover:text-[#0F172A]'
              }`}
              title="عرض البطاقات"
              aria-label="عرض البطاقات"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة رصد جديد
          </button>
        </div>
      </div>

      {/* Empty state */}
      {cleanlinessRecords.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-16 px-6 text-center">
          <p className="text-sm font-semibold text-slate-700">
            لا توجد نقاط نظافة مطابقة للبحث أو التصفية الحالية
          </p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            يمكنك تعديل خيارات التصفية أو تسجيل نقطة جديدة الآن
          </p>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة أول نقطة
          </button>
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-slate-600">
                <tr>
                  <th className="py-3 px-4 whitespace-nowrap">رمز النقطة</th>
                  <th className="py-3 px-4 whitespace-nowrap">الحي / الشارع</th>
                  <th className="py-3 px-4 whitespace-nowrap">النوع</th>
                  <th className="py-3 px-4 whitespace-nowrap">الخطورة</th>
                  <th className="py-3 px-4 whitespace-nowrap">الجهة المكلفة</th>
                  <th className="py-3 px-4 whitespace-nowrap">تاريخ الرصد</th>
                  <th className="py-3 px-4 whitespace-nowrap">الحالة (تحديث سريع)</th>
                  <th className="py-3 px-4 whitespace-nowrap">معاينة الصور</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cleanlinessRecords.map((rec) => (
                  <tr
                    key={rec.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectRecord(rec)}
                        className="font-mono text-xs font-bold text-[#0F172A] hover:text-[#A68232] tabular-nums cursor-pointer"
                      >
                        {rec.code}
                      </button>
                    </td>
                    <td className="py-3 px-4 min-w-[210px]">
                      <button
                        type="button"
                        onClick={() => onSelectRecord(rec)}
                        className="text-right group cursor-pointer"
                      >
                        <div className="font-semibold text-slate-900 group-hover:text-[#A68232] text-xs">
                          {rec.neighborhood} — بلدية {rec.municipality}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                          {rec.street}
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                      {rec.cleanlinessType || 'نقطة سوداء'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <PriorityText priority={rec.priority} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 max-w-[180px] truncate">
                      {rec.assignedTeam}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      <div className="mb-1">{formatArabicDate(rec.reportedAt)}</div>
                      <SlaText hours={getElapsedHours(rec.reportedAt)} status={rec.status} showMeter />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <select
                        value={rec.status}
                        onChange={(e) =>
                          onUpdateStatus(rec.id, e.target.value as RecordStatus)
                        }
                        aria-label={`تحديث حالة ${rec.code}`}
                        className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border bg-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#C8A24A]/50 ${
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
                    <td className="py-3 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectRecord(rec)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] hover:text-[#A68232] cursor-pointer"
                      >
                        <ResilientImage
                          src={rec.beforeImage}
                          alt={rec.title}
                          className="w-10 h-7 rounded border border-slate-200"
                          fallbackTitle="قبل"
                        />
                        {rec.afterImage && (
                          <ResilientImage
                            src={rec.afterImage}
                            alt={`بعد ${rec.title}`}
                            className="w-10 h-7 rounded border border-emerald-300"
                            fallbackTitle="بعد"
                          />
                        )}
                        <Eye className="w-3.5 h-3.5 text-slate-400" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {cleanlinessRecords.map((rec) => (
            <div
              key={rec.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
            >
              {/* Before / After visual strip */}
              <div className={`grid ${rec.afterImage ? 'grid-cols-2' : 'grid-cols-1'} bg-slate-100 h-40`}>
                <div className="relative h-full overflow-hidden">
                  <ResilientImage
                    src={rec.beforeImage}
                    alt={rec.title}
                    className="w-full h-full"
                    fallbackTitle="قبل التدخل"
                  />
                  <span className="absolute bottom-2 right-2 bg-[#0F172A]/85 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                    قبل
                  </span>
                </div>
                {rec.afterImage && (
                  <div className="relative h-full overflow-hidden border-r border-white">
                    <ResilientImage
                      src={rec.afterImage}
                      alt={`بعد — ${rec.title}`}
                      className="w-full h-full"
                      fallbackTitle="بعد التدخل"
                    />
                    <span className="absolute bottom-2 right-2 bg-[#16A34A]/90 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                      بعد
                    </span>
                  </div>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mb-1.5">
                  <span className="font-mono font-bold text-slate-700 tabular-nums">
                    {rec.code} · {rec.cleanlinessType}
                  </span>
                  <PriorityText priority={rec.priority} />
                </div>

                <button
                  type="button"
                  onClick={() => onSelectRecord(rec)}
                  className="text-right font-display text-sm font-bold text-[#0F172A] hover:text-[#A68232] leading-snug mb-1.5 cursor-pointer"
                >
                  {rec.title}
                </button>

                <p className="text-xs text-slate-500 mb-3">
                  {rec.neighborhood} · {rec.street}
                </p>

                <div className="mb-3">
                  <StatusProgressSteps status={rec.status} />
                </div>

                <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <StatusText status={rec.status} />
                  <select
                    value={rec.status}
                    onChange={(e) =>
                      onUpdateStatus(rec.id, e.target.value as RecordStatus)
                    }
                    className="text-xs font-semibold px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
                  >
                    <option value="new">جديد</option>
                    <option value="in_progress">قيد المعالجة</option>
                    <option value="completed">مكتمل</option>
                  </select>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
