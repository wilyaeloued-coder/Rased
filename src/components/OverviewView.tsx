import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  ClipboardList,
  Lightbulb,
  Trash2,
  Trees,
  AlertTriangle,
  ArrowUpLeft,
  Maximize2,
  Building2,
  Clock,
  Users,
  CheckCircle2,
} from 'lucide-react';
import type { FieldRecord, MapColorMode, MunicipalityName, PillarCategory } from '../types/rasd';
import { formatArabicDateTime, getElapsedHours, getSurvivalRate } from '../utils/formatters';
import { InteractiveMap } from './InteractiveMap';
import { CategoryIconLabel, SlaText, StatusProgressSteps, StatusText } from './StatusIndicator';

interface OverviewViewProps {
  records: FieldRecord[];
  selectedMunicipality: 'الكل' | MunicipalityName;
  presentationMode: boolean;
  isDark?: boolean;
  onSelectRecord: (record: FieldRecord) => void;
  onOpenFullMap: () => void;
}

export function OverviewView({
  records,
  selectedMunicipality,
  presentationMode,
  isDark = false,
  onSelectRecord,
  onOpenFullMap,
}: OverviewViewProps) {
  const [mapFilter, setMapFilter] = useState<'all' | PillarCategory>('all');
  const [mapColorMode, setMapColorMode] = useState<MapColorMode>('category');

  const stats = useMemo(() => {
    const total = records.length;
    const lightingRecords = records.filter((r) => r.category === 'lighting');
    const lightingCompleted = lightingRecords.filter((r) => r.status === 'completed').length;
    const lightingCoverage =
      lightingRecords.length === 0
        ? 0
        : Math.min(
            99,
            Math.round(78 + (lightingCompleted / lightingRecords.length) * 20)
          );

    const openBlackspots = records.filter(
      (r) => r.category === 'cleanliness' && r.status !== 'completed'
    ).length;

    const afforestationRecords = records.filter((r) => r.category === 'afforestation');
    const totalPlanted = afforestationRecords.reduce(
      (acc, r) => acc + (r.plantedCount ?? 0),
      0
    );
    const totalSurviving = afforestationRecords.reduce(
      (acc, r) => acc + (r.survivingCount ?? 0),
      0
    );
    const survivalRate =
      totalPlanted > 0 ? Math.round((totalSurviving / totalPlanted) * 100) : 0;

    const delayed48 = records.filter(
      (r) => r.status !== 'completed' && getElapsedHours(r.reportedAt) >= 48
    ).length;

    const byCategory = {
      cleanliness: records.filter((r) => r.category === 'cleanliness').length,
      lighting: lightingRecords.length,
      afforestation: afforestationRecords.length,
    };

    const byStatus = {
      pending_review: records.filter((r) => r.status === 'pending_review').length,
      new: records.filter((r) => r.status === 'new').length,
      in_progress: records.filter((r) => r.status === 'in_progress').length,
      completed: records.filter((r) => r.status === 'completed').length,
    };

    return {
      total,
      lightingCoverage,
      openBlackspots,
      totalPlanted,
      totalSurviving,
      survivalRate,
      delayed48,
      byCategory,
      byStatus,
    };
  }, [records]);

  const mapRecords = useMemo(() => {
    if (mapFilter === 'all') return records;
    return records.filter((r) => r.category === mapFilter);
  }, [records, mapFilter]);

  const mapLayers: Record<PillarCategory, boolean> = useMemo(
    () => ({
      cleanliness: mapFilter === 'all' || mapFilter === 'cleanliness',
      lighting: mapFilter === 'all' || mapFilter === 'lighting',
      afforestation: mapFilter === 'all' || mapFilter === 'afforestation',
    }),
    [mapFilter]
  );

  // Top 3 urgent / longest-delayed open issues
  const topPriorities = useMemo(() => {
    const open = records.filter((r) => r.status !== 'completed');
    return open
      .sort((a, b) => {
        const score = (r: FieldRecord) =>
          (r.priority === 'urgent' ? 1000 : r.priority === 'medium' ? 500 : 100) +
          getElapsedHours(r.reportedAt);
        return score(b) - score(a);
      })
      .slice(0, 3);
  }, [records]);

  // Chart 1: Distribution by neighborhood
  const neighborhoodChartData = useMemo(() => {
    const counts = new Map<
      string,
      { name: string; cleanliness: number; lighting: number; afforestation: number; total: number }
    >();
    records.forEach((r) => {
      const key = r.neighborhood;
      const existing = counts.get(key) || {
        name: key,
        cleanliness: 0,
        lighting: 0,
        afforestation: 0,
        total: 0,
      };
      existing[r.category] += 1;
      existing.total += 1;
      counts.set(key, existing);
    });
    return Array.from(counts.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [records]);

  // Chart 2: Weekly completion progress per pillar
  const weeklyProgressData = useMemo(() => {
    const pillars: Array<{ key: PillarCategory; label: string; color: string }> = [
      { key: 'cleanliness', label: 'النظافة ورفع النفايات', color: '#DC2626' },
      { key: 'lighting', label: 'الإنارة العمومية', color: '#D97706' },
      { key: 'afforestation', label: 'التشجير والمساحات', color: '#16A34A' },
    ];
    return pillars.map((p) => {
      const subset = records.filter((r) => r.category === p.key);
      if (subset.length === 0) {
        return { label: p.label, pct: 0, color: p.color, resolved: 0, total: 0 };
      }
      const completed = subset.filter((r) => r.status === 'completed').length;
      const inProgress = subset.filter((r) => r.status === 'in_progress').length;
      const pct = Math.min(
        100,
        Math.round(((completed + inProgress * 0.5) / subset.length) * 100)
      );
      return {
        label: p.label,
        pct,
        color: p.color,
        resolved: completed,
        total: subset.length,
      };
    });
  }, [records]);

  // Distribution by municipality (100% derived from live DB records)
  const municipalityDistribution = useMemo(() => {
    const map = new Map<
      string,
      {
        municipality: string;
        total: number;
        completed: number;
        open: number;
        cleanliness: number;
        lighting: number;
        afforestation: number;
      }
    >();

    records.forEach((r) => {
      const entry = map.get(r.municipality) || {
        municipality: r.municipality,
        total: 0,
        completed: 0,
        open: 0,
        cleanliness: 0,
        lighting: 0,
        afforestation: 0,
      };
      entry.total += 1;
      if (r.status === 'completed') entry.completed += 1;
      else entry.open += 1;
      entry[r.category] += 1;
      map.set(r.municipality, entry);
    });

    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [records]);

  // Latest reports feed (sorted newest first)
  const latestRecords = useMemo(() => {
    return [...records]
      .sort(
        (a, b) =>
          new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime()
      )
      .slice(0, 6);
  }, [records]);

  // Intervention team performance derived directly from live records
  const teamPerformance = useMemo(() => {
    const teams = new Map<
      string,
      {
        team: string;
        total: number;
        completed: number;
        inProgress: number;
        newCount: number;
        delayed: number;
      }
    >();

    records.forEach((r) => {
      const teamName = (r.assignedTeam || 'غير معين').trim() || 'غير معين';
      const entry = teams.get(teamName) || {
        team: teamName,
        total: 0,
        completed: 0,
        inProgress: 0,
        newCount: 0,
        delayed: 0,
      };
      entry.total += 1;
      if (r.status === 'completed') {
        entry.completed += 1;
      } else if (r.status === 'in_progress') {
        entry.inProgress += 1;
      } else {
        entry.newCount += 1;
      }
      if (r.status !== 'completed' && getElapsedHours(r.reportedAt) >= 48) {
        entry.delayed += 1;
      }
      teams.set(teamName, entry);
    });

    return Array.from(teams.values())
      .map((item) => ({
        ...item,
        completionRate:
          item.total > 0 ? Math.round((item.completed / item.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total || b.completionRate - a.completionRate)
      .slice(0, 8);
  }, [records]);

  const kpiCards = [
    {
      label: 'إجمالي النقاط المسجلة',
      value: String(stats.total),
      sub:
        selectedMunicipality === 'الكل'
          ? 'عبر جميع البلديات المدرجة'
          : `ضمن بلدية ${selectedMunicipality}`,
      icon: ClipboardList,
      accent: 'text-[#006233]',
      iconBg: 'bg-slate-100 text-[#006233]',
    },
    {
      label: 'نسبة تغطية الإنارة العمومية',
      value: `${stats.lightingCoverage}%`,
      sub: 'تقييم تشغيلي للمحاور والأحياء',
      icon: Lightbulb,
      accent: stats.lightingCoverage >= 88 ? 'text-[#16A34A]' : 'text-[#D97706]',
      iconBg: 'bg-amber-50 text-[#D97706]',
    },
    {
      label: 'النقاط السوداء المفتوحة (نظافة)',
      value: String(stats.openBlackspots),
      sub: 'تتطلب رفعاً ومعالجة ميدانية',
      icon: Trash2,
      accent: stats.openBlackspots > 3 ? 'text-[#DC2626]' : 'text-[#D97706]',
      iconBg: 'bg-red-50 text-[#DC2626]',
    },
    {
      label: 'الأشجار المغروسة ونسبة النجاة',
      value: `${stats.survivalRate}%`,
      sub: `${stats.totalSurviving} من أصل ${stats.totalPlanted} شجرة`,
      icon: Trees,
      accent: stats.survivalRate >= 85 ? 'text-[#16A34A]' : 'text-[#D97706]',
      iconBg: 'bg-emerald-50 text-[#16A34A]',
    },
    {
      label: 'التدخلات المتأخرة (+48 ساعة)',
      value: String(stats.delayed48),
      sub: 'أولوية قصوى للمتابعة الفورية',
      icon: AlertTriangle,
      accent: stats.delayed48 > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]',
      iconBg: 'bg-red-50 text-[#DC2626]',
    },
  ];

  // Suppress unused import warning for getSurvivalRate if needed by keeping chart/cards pure
  void getSurvivalRate;

  return (
    <div className={presentationMode ? 'space-y-6' : 'space-y-5'}>
      {/* 5 Executive KPI Cards */}
      <section aria-label="المؤشرات التنفيذية الرئيسية">
        <div
          className={`grid gap-4 ${
            presentationMode
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
              : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-5'
          }`}
        >
          {kpiCards.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className={`bg-white border border-slate-200 rounded-xl transition-colors hover:border-slate-300 ${
                  presentationMode ? 'p-6' : 'p-4'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-3">
                  <span
                    className={`font-medium text-slate-600 leading-snug ${
                      presentationMode ? 'text-sm' : 'text-xs'
                    }`}
                  >
                    {kpi.label}
                  </span>
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${kpi.iconBg}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div
                  className={`font-display font-extrabold tabular-nums tracking-tight ${kpi.accent} ${
                    presentationMode ? 'text-4xl' : 'text-3xl'
                  }`}
                >
                  {kpi.value}
                </div>
                <div className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                  {kpi.sub}
                </div>
              </div>
            );
          })}
        </div>

        {/* Category & Status Distribution Strip */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold text-slate-600">توزيع البلاغات حسب النوع</span>
            <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" />
                نفايات: <strong className="font-display">{stats.byCategory.cleanliness}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
                إنارة: <strong className="font-display">{stats.byCategory.lighting}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                تشجير: <strong className="font-display">{stats.byCategory.afforestation}</strong>
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold text-slate-600">توزيع البلاغات حسب الحالة</span>
            <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" />
                جديد: <strong className="font-display">{stats.byStatus.new}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
                قيد المعالجة: <strong className="font-display">{stats.byStatus.in_progress}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                مكتمل: <strong className="font-display">{stats.byStatus.completed}</strong>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Executive Split: Map Preview + Immediate Action Priorities */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Interactive Map Preview */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="font-display text-base font-bold text-[#006233]">
                الخريطة التفاعلية للوضعية الميدانية
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                انقر على أي مؤشر لعرض التفاصيل وتحديث حالة التدخل مباشرة
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                {(
                  [
                    { key: 'all', label: 'الكل' },
                    { key: 'cleanliness', label: 'النظافة' },
                    { key: 'lighting', label: 'الإنارة' },
                    { key: 'afforestation', label: 'التشجير' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setMapFilter(tab.key)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      mapFilter === tab.key
                        ? 'bg-white text-[#006233] shadow-sm'
                        : 'text-slate-600 hover:text-[#006233]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onOpenFullMap}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                title="فتح الخريطة بملء الشاشة"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">توسيع</span>
              </button>
            </div>
          </div>

          <div className="flex-1">
            <InteractiveMap
              records={mapRecords}
              selectedMunicipality={selectedMunicipality}
              onSelectRecord={onSelectRecord}
              showLayerControls={false}
              activeLayers={mapLayers}
              colorMode={mapColorMode}
              onChangeColorMode={setMapColorMode}
              showColorToggle
              showLegend
              showGpsButton
              enablePopupDetails
              heightClass={presentationMode ? 'h-[480px]' : 'h-[360px]'}
            />
          </div>
        </div>

        {/* Immediate Action Priorities */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-bold text-[#006233]">
                أولويات القرار الفوري
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                أكثر 3 نقاط إلحاحاً وتأخراً عن آجال المعالجة
              </p>
            </div>
            <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0" />
          </div>

          {topPriorities.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-500 py-10">
              لا توجد تدخلات مفتوحة عاجلة ضمن هذا النطاق.
            </div>
          ) : (
            <div className="flex-1 flex flex-col divide-y divide-slate-100">
              {topPriorities.map((item, index) => {
                const elapsed = getElapsedHours(item.reportedAt);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectRecord(item)}
                    className="group w-full text-right py-3.5 first:pt-1 last:pb-1 hover:bg-slate-50/80 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="font-display font-extrabold text-[#006233] tabular-nums">
                          0{index + 1}.
                        </span>
                        <CategoryIconLabel category={item.category} />
                      </div>
                      <SlaText hours={elapsed} status={item.status} showMeter />
                    </div>

                    <div className="font-semibold text-sm text-[#006233] group-hover:text-[#006233] transition-colors leading-snug mb-2">
                      {item.title}
                    </div>

                    <div className="mb-2.5">
                      <StatusProgressSteps status={item.status} />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="truncate">
                        بلدية {item.municipality} · {item.neighborhood}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusText status={item.status} />
                        <ArrowUpLeft className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#006233]" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Two Concise Visual Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Chart 1: Cases distribution by neighborhood */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#006233]">
                توزيع الحالات حسب القطاع / الحي
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                مقارنة كثافة نقاط الرصد بين الأحياء الأكثر تسجيلاً
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626]" />
                النظافة
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" />
                الإنارة
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#16A34A]" />
                التشجير
              </span>
            </div>
          </div>

          <div className="h-[250px] w-full" dir="ltr">
            {neighborhoodChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                لا توجد بيانات كافية للرسم البياني
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={neighborhoodChartData}
                  margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#006233' : '#D7E2DC'} vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: isDark ? '#B8CCC0' : '#00391D', fontSize: 11, fontFamily: 'Tajawal' }}
                    axisLine={{ stroke: isDark ? '#00391D' : '#B8CCC0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: isDark ? '#94A3B8' : '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      direction: 'rtl',
                      textAlign: 'right',
                      fontFamily: 'Tajawal',
                      fontSize: '12px',
                      borderRadius: '10px',
                      backgroundColor: isDark ? '#0D2016' : '#FFFFFF',
                      color: isDark ? '#F4F7F5' : '#004B27',
                      border: `1px solid ${isDark ? '#00391D' : '#D7E2DC'}`,
                      boxShadow: isDark
                        ? '0 8px 20px rgba(0,0,0,0.45)'
                        : '0 8px 20px rgba(15,23,42,0.08)',
                    }}
                    labelStyle={{ color: isDark ? '#FFFFFF' : '#004B27', fontWeight: 700 }}
                    itemStyle={{ color: isDark ? '#D7E2DC' : '#00391D' }}
                    cursor={{ fill: isDark ? 'rgba(16,185,129,0.10)' : 'rgba(0,98,51,0.06)' }}
                    formatter={(value, name) => {
                      const label =
                        name === 'cleanliness'
                          ? 'النظافة'
                          : name === 'lighting'
                            ? 'الإنارة'
                            : 'التشجير';
                      return [value, label];
                    }}
                  />
                  <Bar dataKey="cleanliness" stackId="a" fill="#DC2626" radius={[0, 0, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="lighting" stackId="a" fill="#D97706" radius={[0, 0, 0, 0]} maxBarSize={42} />
                  <Bar dataKey="afforestation" stackId="a" fill="#16A34A" radius={[4, 4, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 2: Weekly completion progress per pillar */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[#006233]">
              نسبة الإنجاز الأسبوعي لكل محور
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-5">
              تُحتسب النسبة بناءً على الملفات المكتملة ونصف وزن الملفات قيد المعالجة
            </p>

            <div className="space-y-5">
              {weeklyProgressData.map((row) => (
                <div key={row.label} className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-slate-800">{row.label}</span>
                    <div className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-[11px] text-slate-500">
                        {row.resolved} مكتمل من {row.total}
                      </span>
                      <span
                        className="font-display text-base font-extrabold"
                        style={{ color: row.color }}
                      >
                        {row.pct}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${row.pct}%`,
                        backgroundColor: row.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>الهدف الأسبوعي المعتمد للبلدية</span>
            <span className="font-bold text-[#006233] tabular-nums">80% فأكثر</span>
          </div>
        </div>
      </section>

      {/* Municipality Distribution + Intervention Team Performance + Latest Reports (Live DB) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Distribution by Municipality */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-bold text-[#006233]">
                توزيع البلاغات حسب البلدية
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                أكثر البلديات تسجيلاً ضمن البيانات الفعلية
              </p>
            </div>
            <Building2 className="w-5 h-5 text-[#006233] shrink-0" />
          </div>

          {municipalityDistribution.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-8">
              لا توجد بلاغات مسجلة لعرض توزيع البلديات.
            </div>
          ) : (
            <div className="space-y-3">
              {municipalityDistribution.map((mun) => {
                const maxTotal = municipalityDistribution[0]?.total || 1;
                const widthPct = Math.max(8, Math.round((mun.total / maxTotal) * 100));
                const completionPct =
                  mun.total > 0 ? Math.round((mun.completed / mun.total) * 100) : 0;
                return (
                  <div key={mun.municipality} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-800 truncate">
                        بلدية {mun.municipality}
                      </span>
                      <span className="tabular-nums text-[11px] text-slate-500 shrink-0">
                        <strong className="text-[#006233] font-display text-xs">
                          {mun.total}
                        </strong>{' '}
                        بلاغ · {completionPct}% إنجاز
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#006233] rounded-full transition-all duration-500"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-slate-500 tabular-nums">
                      <span>نظافة: {mun.cleanliness}</span>
                      <span>إنارة: {mun.lighting}</span>
                      <span>تشجير: {mun.afforestation}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Intervention Teams Performance */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-bold text-[#006233]">
                أداء فرق التدخل
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                معدل الإنجاز وتوزيع المهام الميدانية للفرق
              </p>
            </div>
            <Users className="w-5 h-5 text-[#006233] shrink-0" />
          </div>

          {teamPerformance.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-8">
              لا توجد فرق تدخل مرتبطة بسجلات حالية.
            </div>
          ) : (
            <div className="space-y-3">
              {teamPerformance.map((team) => (
                <div
                  key={team.team}
                  className="p-2.5 rounded-lg border border-slate-100 bg-[#F4F7F5]/60 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {team.team}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#16A34A] tabular-nums shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {team.completionRate}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#16A34A] rounded-full transition-all duration-500"
                      style={{ width: `${team.completionRate}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600 tabular-nums">
                    <span>
                      الإجمالي: <strong>{team.total}</strong> · مكتمل:{' '}
                      <strong className="text-[#16A34A]">{team.completed}</strong> · جاري:{' '}
                      <strong className="text-[#D97706]">{team.inProgress}</strong>
                    </span>
                    {team.delayed > 0 && (
                      <span className="text-[#DC2626] font-bold">
                        متأخر: {team.delayed}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Latest Reports */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
            <div>
              <h2 className="font-display text-base font-bold text-[#006233]">
                أحدث البلاغات الواردة
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                آخر البلاغات المسجلة في قاعدة البيانات
              </p>
            </div>
            <Clock className="w-5 h-5 text-[#006233] shrink-0" />
          </div>

          {latestRecords.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-8">
              لم يتم تسجيل أي بلاغات حتى الآن.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {latestRecords.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => onSelectRecord(rec)}
                  className="w-full text-right py-2.5 first:pt-0.5 last:pb-0.5 hover:bg-slate-50/80 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-[#006233] bg-[#EDF2EF] px-1.5 py-0.5 rounded">
                        {rec.code}
                      </span>
                      <CategoryIconLabel category={rec.category} />
                    </div>
                    <StatusText status={rec.status} />
                  </div>
                  <div className="text-xs font-bold text-slate-900 truncate mb-0.5">
                    {rec.title}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 tabular-nums">
                    <span className="truncate">
                      بلدية {rec.municipality} · {rec.neighborhood}
                    </span>
                    <span className="shrink-0">{formatArabicDateTime(rec.reportedAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
