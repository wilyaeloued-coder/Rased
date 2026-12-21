import { useState } from 'react';
import { Plus, Droplets, AlertTriangle, Trees } from 'lucide-react';
import type { FieldRecord, RecordStatus } from '../types/rasd';
import {
  formatArabicDate,
  getDaysSince,
  getSurvivalRate,
} from '../utils/formatters';
import { MaintenanceAlertBadge, ResilientImage, StatusProgressSteps, StatusText } from './StatusIndicator';

interface AfforestationViewProps {
  records: FieldRecord[];
  onSelectRecord: (record: FieldRecord) => void;
  onUpdateStatus: (id: string, status: RecordStatus) => void;
  onOpenAddModal: () => void;
}

export function AfforestationView({
  records,
  onSelectRecord,
  onUpdateStatus,
  onOpenAddModal,
}: AfforestationViewProps) {
  const [onlyAlerts, setOnlyAlerts] = useState(false);

  const baseRecords = records.filter((r) => r.category === 'afforestation');
  const filteredRecords = onlyAlerts
    ? baseRecords.filter((r) => r.needsMaintenance)
    : baseRecords;

  const totalPlanted = baseRecords.reduce((acc, r) => acc + (r.plantedCount ?? 0), 0);
  const totalSurviving = baseRecords.reduce((acc, r) => acc + (r.survivingCount ?? 0), 0);
  const avgSurvival =
    totalPlanted > 0 ? Math.round((totalSurviving / totalPlanted) * 100) : 0;
  const alertsCount = baseRecords.filter((r) => r.needsMaintenance).length;

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#006233]">
            التشجير والمساحات الخضراء
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {baseRecords.length} مواقع مغروسة · {totalPlanted} شجرة · نسبة البقاء الإجمالية {avgSurvival}%
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyAlerts((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
              onlyAlerts
                ? 'bg-[#D97706] text-white border-[#D97706]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            مواقع تحتاج سقي / صيانة ({alertsCount})
          </button>

          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#006233] hover:bg-[#00391D] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة موقع تشجير
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">إجمالي الأشجار المغروسة</div>
          <div className="font-display text-2xl font-extrabold text-[#006233] tabular-nums mt-1">
            {totalPlanted}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">الأشجار الناجية</div>
          <div className="font-display text-2xl font-extrabold text-[#16A34A] tabular-nums mt-1">
            {totalSurviving}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">نسبة البقاء الإجمالية</div>
          <div
            className={`font-display text-2xl font-extrabold tabular-nums mt-1 ${
              avgSurvival >= 85 ? 'text-[#16A34A]' : 'text-[#D97706]'
            }`}
          >
            {avgSurvival}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 font-medium">تنبيهات السقي والصيانة</div>
          <div
            className={`font-display text-2xl font-extrabold tabular-nums mt-1 ${
              alertsCount > 0 ? 'text-[#D97706]' : 'text-[#16A34A]'
            }`}
          >
            {alertsCount}
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      {filteredRecords.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 text-center text-sm text-slate-500">
          لا توجد مواقع تشجير مطابقة لخيار التصفية المحدد.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredRecords.map((rec) => {
            const survival = getSurvivalRate(rec) ?? 0;
            const daysSinceWater = getDaysSince(rec.lastIrrigationDate);
            const barColor =
              survival >= 85
                ? '#16A34A'
                : survival >= 75
                  ? '#D97706'
                  : '#DC2626';

            return (
              <div
                key={rec.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-slate-300 transition-colors"
              >
                <div className="relative h-40 bg-slate-100">
                  <ResilientImage
                    src={rec.beforeImage}
                    alt={rec.title}
                    className="w-full h-full"
                    fallbackTitle="موقع تشجير"
                  />
                  {rec.needsMaintenance && (
                    <div className="absolute top-3 right-3">
                      <MaintenanceAlertBadge reason={rec.maintenanceReason} />
                    </div>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                      <span className="font-mono font-bold text-slate-700 tabular-nums">
                        {rec.code}
                      </span>
                      <span>
                        بلدية {rec.municipality} · {rec.neighborhood}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectRecord(rec)}
                      className="text-right font-display text-sm font-bold text-[#006233] hover:text-[#006233] leading-snug cursor-pointer"
                    >
                      {rec.title}
                    </button>
                    <div className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
                      <Trees className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                      <span>{rec.treeSpecies || 'نخيل وأشجار ظل'}</span>
                    </div>
                  </div>

                  {/* Survival progress bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-600">
                        الناجي: <strong className="text-slate-900">{rec.survivingCount ?? 0}</strong> من{' '}
                        {rec.plantedCount ?? 0}
                      </span>
                      <span className="font-display font-extrabold" style={{ color: barColor }}>
                        {survival}%
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${survival}%`, backgroundColor: barColor }}
                      />
                    </div>
                  </div>

                  {/* Irrigation date */}
                  <div className="flex items-center justify-between text-xs text-slate-600 bg-[#F4F7F5] border border-slate-100 rounded-lg px-3 py-2 tabular-nums">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Droplets className="w-3.5 h-3.5 text-sky-600" />
                      آخر سقي:{' '}
                      {rec.lastIrrigationDate
                        ? formatArabicDate(rec.lastIrrigationDate)
                        : 'غير مسجل'}
                    </span>
                    {daysSinceWater !== null && (
                      <span
                        className={`font-bold ${
                          daysSinceWater >= 6 ? 'text-[#D97706]' : 'text-slate-500'
                        }`}
                      >
                        منذ {daysSinceWater} يوم
                      </span>
                    )}
                  </div>

                  {rec.needsMaintenance && rec.maintenanceReason && (
                    <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      {rec.maintenanceReason}
                    </p>
                  )}

                  <div className="pt-1">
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
            );
          })}
        </div>
      )}
    </div>
  );
}
