import type { FieldRecord, MunicipalityName } from '../types/rasd';
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from '../types/rasd';
import { formatArabicDate, getElapsedHours, getSurvivalRate } from '../utils/formatters';
import { ElOuedEmblem } from './ElOuedEmblem';

interface PrintableExecutiveReportProps {
  records: FieldRecord[];
  selectedMunicipality: 'الكل' | MunicipalityName;
  stats: {
    total: number;
    lightingCoverage: number;
    openBlackspots: number;
    totalPlanted: number;
    survivalRate: number;
    delayed48: number;
    completed: number;
  };
  priorities: FieldRecord[];
}

export function PrintableExecutiveReport({
  records,
  selectedMunicipality,
  stats,
  priorities,
}: PrintableExecutiveReportProps) {
  const scopeLabel =
    selectedMunicipality === 'الكل'
      ? 'جميع بلديات الولاية المدرجة'
      : `بلدية ${selectedMunicipality}`;

  return (
    <div className="print-only bg-white text-[#004B27] p-2" dir="rtl">
      {/* Formal Government Header */}
      <div className="border-b-2 border-[#004B27] pb-4 mb-5 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <ElOuedEmblem className="w-14 h-14 shrink-0" variant="print" />
          <div>
            <div className="text-[11px] font-bold text-slate-700">
              الجمهورية الجزائرية الديمقراطية الشعبية
            </div>
            <div className="text-sm font-extrabold text-[#004B27] mt-0.5">
              ولاية الوادي — خلية المتابعة والتنسيق الميداني
            </div>
            <h1 className="font-display text-lg font-extrabold text-[#004B27] mt-1.5">
              تقرير تنفيذي موجز: وضعية النظافة والإنارة العمومية والتشجير
            </h1>
            <div className="text-xs text-slate-600 mt-1">
              النطاق الجغرافي: <strong>{scopeLabel}</strong> · تاريخ الإصدار:{' '}
              <span className="tabular-nums">{formatArabicDate(new Date().toISOString())}</span>
            </div>
          </div>
        </div>
        <div className="text-center shrink-0 border-2 border-[#006233] bg-[#EDF2EF] px-3 py-2 rounded-lg">
          <div className="font-display text-sm font-extrabold text-[#004B27]">رصد الوادي</div>
          <div className="text-[10px] text-[#006233] font-bold">المنظومة الولائية الرسمية</div>
        </div>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-5 gap-2.5 mb-5 print-break-inside-avoid">
        <div className="border border-slate-300 p-2.5 rounded">
          <div className="text-[10px] text-slate-600">إجمالي النقاط</div>
          <div className="font-display text-lg font-extrabold tabular-nums mt-0.5">
            {stats.total}
          </div>
        </div>
        <div className="border border-slate-300 p-2.5 rounded">
          <div className="text-[10px] text-slate-600">تغطية الإنارة</div>
          <div className="font-display text-lg font-extrabold tabular-nums mt-0.5 text-[#16A34A]">
            {stats.lightingCoverage}%
          </div>
        </div>
        <div className="border border-slate-300 p-2.5 rounded">
          <div className="text-[10px] text-slate-600">بؤر النظافة المفتوحة</div>
          <div className="font-display text-lg font-extrabold tabular-nums mt-0.5 text-[#D97706]">
            {stats.openBlackspots}
          </div>
        </div>
        <div className="border border-slate-300 p-2.5 rounded">
          <div className="text-[10px] text-slate-600">الأشجار / النجاة</div>
          <div className="font-display text-lg font-extrabold tabular-nums mt-0.5 text-[#16A34A]">
            {stats.survivalRate}%
          </div>
          <div className="text-[9px] text-slate-500 tabular-nums">
            {stats.totalPlanted} شجرة مغروسة
          </div>
        </div>
        <div className="border border-slate-300 p-2.5 rounded">
          <div className="text-[10px] text-slate-600">متأخرة (+48 ساعة)</div>
          <div className="font-display text-lg font-extrabold tabular-nums mt-0.5 text-[#DC2626]">
            {stats.delayed48}
          </div>
        </div>
      </div>

      {/* Category & Status Distribution Breakdown */}
      <div className="grid grid-cols-2 gap-3 mb-5 print-break-inside-avoid">
        <div className="border border-slate-300 p-2.5 rounded">
          <div className="text-[10px] font-bold text-[#004B27] border-b border-slate-200 pb-1 mb-1.5">
            توزيع البلاغات حسب النوع
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-[10px] tabular-nums">
            <div>
              <div className="text-slate-600">النظافة</div>
              <div className="font-display text-sm font-extrabold text-[#DC2626]">
                {records.filter((r) => r.category === 'cleanliness').length}
              </div>
            </div>
            <div>
              <div className="text-slate-600">الإنارة</div>
              <div className="font-display text-sm font-extrabold text-[#D97706]">
                {records.filter((r) => r.category === 'lighting').length}
              </div>
            </div>
            <div>
              <div className="text-slate-600">التشجير</div>
              <div className="font-display text-sm font-extrabold text-[#16A34A]">
                {records.filter((r) => r.category === 'afforestation').length}
              </div>
            </div>
          </div>
        </div>

        <div className="border border-slate-300 p-2.5 rounded">
          <div className="text-[10px] font-bold text-[#004B27] border-b border-slate-200 pb-1 mb-1.5">
            توزيع البلاغات حسب الحالة
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-[10px] tabular-nums">
            <div>
              <div className="text-slate-600">جديد</div>
              <div className="font-display text-sm font-extrabold text-[#DC2626]">
                {records.filter((r) => r.status === 'new').length}
              </div>
            </div>
            <div>
              <div className="text-slate-600">قيد المعالجة</div>
              <div className="font-display text-sm font-extrabold text-[#D97706]">
                {records.filter((r) => r.status === 'in_progress').length}
              </div>
            </div>
            <div>
              <div className="text-slate-600">مكتمل</div>
              <div className="font-display text-sm font-extrabold text-[#16A34A]">
                {records.filter((r) => r.status === 'completed').length}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top 3 Immediate Decisions */}
      <div className="mb-5 print-break-inside-avoid">
        <h2 className="font-display text-sm font-bold border-b border-slate-300 pb-1 mb-2.5">
          أولاً: أولويات القرار الفوري (أهم 3 تدخلات عاجلة)
        </h2>
        <div className="space-y-2">
          {priorities.map((p, idx) => (
            <div key={p.id} className="border border-slate-300 p-2.5 rounded flex items-center justify-between">
              <div>
                <div className="font-bold text-xs">
                  {idx + 1}. {p.title}
                </div>
                <div className="text-[10px] text-slate-600 mt-0.5">
                  {CATEGORY_LABELS[p.category]} · بلدية {p.municipality} — {p.neighborhood} · {p.assignedTeam}
                </div>
              </div>
              <div className="text-left text-[10px] font-bold text-[#DC2626] tabular-nums shrink-0 mr-4">
                {getElapsedHours(p.reportedAt)} ساعة · {STATUS_LABELS[p.status]}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Detailed Summary Table */}
      <div className="mb-6">
        <h2 className="font-display text-sm font-bold border-b border-slate-300 pb-1 mb-2.5">
          ثانياً: جدول المتابعة التفصيلي ({records.length} نقطة ميدانية)
        </h2>
        <table className="text-[10px] w-full text-right">
          <thead className="bg-slate-100">
            <tr>
              <th>الرمز</th>
              <th>المحور</th>
              <th>الموقع والحي</th>
              <th>الوصف</th>
              <th>الأولوية</th>
              <th>المدة</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => {
              const survival = getSurvivalRate(r);
              return (
                <tr key={r.id}>
                  <td className="tabular-nums whitespace-nowrap font-semibold">{r.code}</td>
                  <td className="whitespace-nowrap">{CATEGORY_LABELS[r.category]}</td>
                  <td className="whitespace-nowrap">
                    {r.municipality} / {r.neighborhood}
                  </td>
                  <td>
                    {r.title}
                    {survival !== null ? ` (بقاء: ${survival}%)` : ''}
                  </td>
                  <td className="whitespace-nowrap">{PRIORITY_LABELS[r.priority]}</td>
                  <td className="tabular-nums whitespace-nowrap">
                    {r.status === 'completed' ? 'مغلق' : `${getElapsedHours(r.reportedAt)} سا`}
                  </td>
                  <td className="whitespace-nowrap font-semibold">{STATUS_LABELS[r.status]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Formal Signature Block */}
      <div className="mt-10 pt-4 border-t border-slate-300 flex items-start justify-between text-xs print-break-inside-avoid">
        <div>
          <div className="font-bold">رئيس خلية المتابعة الولائية</div>
          <div className="text-slate-400 mt-8">التوقيع والختم</div>
        </div>
        <div className="text-left">
          <div className="font-bold">عُرض على أنظار السيد والي ولاية الوادي</div>
          <div className="text-slate-400 mt-8">التوجيهات والملاحظات</div>
        </div>
      </div>
    </div>
  );
}
