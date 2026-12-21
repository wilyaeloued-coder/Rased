import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  FileSpreadsheet,
  Download,
  Upload,
  Printer,
  Search,
  MessageSquarePlus,
  X,
  RotateCcw,
  Eye,
  Trash2,
  Lightbulb,
  Trees,
  CheckCircle2,
  Clock,
  AlertCircle,
  ClipboardList,
  Camera,
  Loader2,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  MUNICIPALITIES,
  type FieldRecord,
  type MunicipalityName,
  type PillarCategory,
  type RecordStatus,
} from '../types/rasd';
import {
  exportRecordsAsCSV,
  exportRecordsAsJSON,
  validateImportedRecords,
} from '../utils/storage';
import { formatArabicDate, getElapsedHours } from '../utils/formatters';
import { compressImageForCloud } from '../utils/image';
import { CategoryIconLabel, PriorityText, SlaText, StatusText } from './StatusIndicator';

interface AdminReportsViewProps {
  records: FieldRecord[];
  onSelectRecord: (record: FieldRecord) => void;
  onUpdateStatus: (id: string, status: RecordStatus) => void;
  onUpdateDetails: (
    id: string,
    updates: { status?: RecordStatus; notes?: string; assignedTeam?: string }
  ) => void;
  onUpdateImage?: (id: string, which: 'before' | 'after', dataUrl: string) => Promise<boolean | void> | boolean | void;
  onImportRecords: (incoming: FieldRecord[], mode: 'merge' | 'replace') => void;
  onPrintReport: () => void;
  cloudMode: boolean;
  isAdmin: boolean;
}

export function AdminReportsView({
  records,
  onSelectRecord,
  onUpdateStatus,
  onUpdateDetails,
  onUpdateImage,
  onImportRecords,
  onPrintReport,
  cloudMode,
  isAdmin,
}: AdminReportsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | PillarCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | RecordStatus>('all');
  const [munFilter, setMunFilter] = useState<'الكل' | MunicipalityName>('الكل');
  const [hoodFilter, setHoodFilter] = useState<string>('الكل');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [noteModalRecord, setNoteModalRecord] = useState<FieldRecord | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [teamDraft, setTeamDraft] = useState('');
  const [afterPhotoDraft, setAfterPhotoDraft] = useState<string | null>(null);
  const [compressingAfter, setCompressingAfter] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [afterPhotoError, setAfterPhotoError] = useState('');

  const [pendingImport, setPendingImport] = useState<FieldRecord[] | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const counts = useMemo(
    () => ({
      total: records.length,
      cleanliness: records.filter((r) => r.category === 'cleanliness').length,
      lighting: records.filter((r) => r.category === 'lighting').length,
      afforestation: records.filter((r) => r.category === 'afforestation').length,
      new: records.filter((r) => r.status === 'new').length,
      in_progress: records.filter((r) => r.status === 'in_progress').length,
      completed: records.filter((r) => r.status === 'completed').length,
    }),
    [records]
  );

  const availableHoods = useMemo(() => {
    const scope = munFilter === 'الكل' ? records : records.filter((r) => r.municipality === munFilter);
    return Array.from(new Set(scope.map((r) => r.neighborhood))).sort();
  }, [records, munFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (catFilter !== 'all' && r.category !== catFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (munFilter !== 'الكل' && r.municipality !== munFilter) return false;
      if (hoodFilter !== 'الكل' && r.neighborhood !== hoodFilter) return false;

      if (dateFrom) {
        const recDate = r.reportedAt.slice(0, 10);
        if (recDate < dateFrom) return false;
      }
      if (dateTo) {
        const recDate = r.reportedAt.slice(0, 10);
        if (recDate > dateTo) return false;
      }
      if (q) {
        const hay = [r.code, r.title, r.municipality, r.neighborhood, r.street, r.assignedTeam, r.notes]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, search, catFilter, statusFilter, munFilter, hoodFilter, dateFrom, dateTo]);

  const openNoteModal = (rec: FieldRecord) => {
    setNoteModalRecord(rec);
    setNoteDraft(rec.notes || '');
    setTeamDraft(rec.assignedTeam || '');
    setAfterPhotoDraft(null);
    setAfterPhotoError('');
  };

  const handleAfterPhotoPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAfterPhotoError('');
    setCompressingAfter(true);
    try {
      const compressed = await compressImageForCloud(file);
      setAfterPhotoDraft(compressed);
    } catch (err) {
      setAfterPhotoError(err instanceof Error ? err.message : 'تعذر ضغط الصورة المرفقة.');
    } finally {
      setCompressingAfter(false);
    }
  };

  const handleSaveNote = async () => {
    if (!noteModalRecord) return;
    setSavingNote(true);
    try {
      onUpdateDetails(noteModalRecord.id, {
        notes: noteDraft.trim(),
        assignedTeam: teamDraft.trim(),
      });
      if (afterPhotoDraft && onUpdateImage) {
        await onUpdateImage(noteModalRecord.id, 'after', afterPhotoDraft);
      }
      setNoteModalRecord(null);
      setAfterPhotoDraft(null);
    } finally {
      setSavingNote(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const valid = validateImportedRecords(parsed);
        if (!valid) {
          setFeedback({ kind: 'err', text: 'الملف غير صالح أو لا يحتوي على بلاغات مطابقة.' });
          return;
        }
        setPendingImport(valid);
        setFeedback(null);
      } catch {
        setFeedback({ kind: 'err', text: 'تعذر قراءة ملف JSON. تأكد من سلامة الملف.' });
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const resetAllFilters = () => {
    setSearch('');
    setCatFilter('all');
    setStatusFilter('all');
    setMunFilter('الكل');
    setHoodFilter('الكل');
    setDateFrom('');
    setDateTo('');
  };

  const statCards: Array<{
    key: string;
    label: string;
    value: number;
    icon: typeof ClipboardList;
    active: boolean;
    onClick: () => void;
    tone: string;
  }> = [
    {
      key: 'total',
      label: 'إجمالي البلاغات',
      value: counts.total,
      icon: ClipboardList,
      active: catFilter === 'all' && statusFilter === 'all',
      onClick: () => {
        setCatFilter('all');
        setStatusFilter('all');
      },
      tone: 'text-[#231A0E]',
    },
    {
      key: 'cleanliness',
      label: 'نظافة',
      value: counts.cleanliness,
      icon: Trash2,
      active: catFilter === 'cleanliness',
      onClick: () => setCatFilter(catFilter === 'cleanliness' ? 'all' : 'cleanliness'),
      tone: 'text-[#DC2626]',
    },
    {
      key: 'lighting',
      label: 'إنارة',
      value: counts.lighting,
      icon: Lightbulb,
      active: catFilter === 'lighting',
      onClick: () => setCatFilter(catFilter === 'lighting' ? 'all' : 'lighting'),
      tone: 'text-[#D97706]',
    },
    {
      key: 'afforestation',
      label: 'تشجير',
      value: counts.afforestation,
      icon: Trees,
      active: catFilter === 'afforestation',
      onClick: () => setCatFilter(catFilter === 'afforestation' ? 'all' : 'afforestation'),
      tone: 'text-[#16A34A]',
    },
    {
      key: 'new',
      label: 'جديد',
      value: counts.new,
      icon: AlertCircle,
      active: statusFilter === 'new',
      onClick: () => setStatusFilter(statusFilter === 'new' ? 'all' : 'new'),
      tone: 'text-[#DC2626]',
    },
    {
      key: 'in_progress',
      label: 'قيد المعالجة',
      value: counts.in_progress,
      icon: Clock,
      active: statusFilter === 'in_progress',
      onClick: () => setStatusFilter(statusFilter === 'in_progress' ? 'all' : 'in_progress'),
      tone: 'text-[#D97706]',
    },
    {
      key: 'completed',
      label: 'مكتمل',
      value: counts.completed,
      icon: CheckCircle2,
      active: statusFilter === 'completed',
      onClick: () => setStatusFilter(statusFilter === 'completed' ? 'all' : 'completed'),
      tone: 'text-[#16A34A]',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header & Direct Export/Import Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#231A0E]">
            إدارة البلاغات والتقارير
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            اضغط على أي بطاقة إحصائية بالأعلى لتصفية الجدول فوراً · المعروض حالياً: <strong className="tabular-nums text-[#231A0E]">{filtered.length}</strong> بلاغ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              exportRecordsAsCSV(filtered);
              setFeedback({ kind: 'ok', text: 'تم تصدير ملف Excel / CSV (UTF-8 BOM) للبلاغات المعروضة.' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            تصدير Excel/CSV
          </button>

          <button
            type="button"
            onClick={() => {
              exportRecordsAsJSON(records);
              setFeedback({ kind: 'ok', text: 'تم حفظ نسخة احتياطية كاملة بصيغة JSON.' });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#231A0E] text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            حفظ JSON
          </button>

          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold whitespace-nowrap cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            استرجاع JSON
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleFileChange}
            />
          </label>

          <button
            type="button"
            onClick={onPrintReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89628] text-[#231A0E] text-xs font-extrabold whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            طباعة تقرير A4
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-[#DC2626]'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Interactive Statistics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2.5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.key}
              type="button"
              onClick={card.onClick}
              className={`text-right rounded-xl p-3 border transition-all cursor-pointer ${
                card.active
                  ? 'bg-[#231A0E] text-white border-[#D4AF37] shadow-sm'
                  : 'bg-white border-slate-200 hover:border-[#D4AF37]'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className={`text-[11px] font-semibold ${card.active ? 'text-[#D4AF37]' : 'text-slate-600'}`}>
                  {card.label}
                </span>
                <Icon className={`w-3.5 h-3.5 ${card.active ? 'text-[#D4AF37]' : card.tone}`} />
              </div>
              <div className={`font-display text-xl font-extrabold tabular-nums ${card.active ? 'text-white' : card.tone}`}>
                {card.value}
              </div>
            </button>
          );
        })}
      </div>

      {/* Comprehensive Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث برمز التتبع، الوصف، الحي، الفرقة..."
              className="w-full pr-9 pl-3 py-2 rounded-lg border border-slate-300 bg-[#FDFBF5] focus:bg-white text-xs"
            />
          </div>

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'all' | PillarCategory)}
            aria-label="النوع"
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
          >
            <option value="all">كل الأنواع</option>
            <option value="cleanliness">النظافة</option>
            <option value="lighting">الإنارة العمومية</option>
            <option value="afforestation">التشجير</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | RecordStatus)}
            aria-label="الحالة"
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
          >
            <option value="all">كل الحالات</option>
            <option value="new">جديد</option>
            <option value="in_progress">قيد المعالجة</option>
            <option value="completed">مكتمل</option>
          </select>

          <select
            value={munFilter}
            onChange={(e) => {
              setMunFilter(e.target.value as 'الكل' | MunicipalityName);
              setHoodFilter('الكل');
            }}
            aria-label="البلدية"
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
          >
            <option value="الكل">كل البلديات</option>
            {MUNICIPALITIES.map((m) => (
              <option key={m} value={m}>
                بلدية {m}
              </option>
            ))}
          </select>

          <select
            value={hoodFilter}
            onChange={(e) => setHoodFilter(e.target.value)}
            aria-label="الحي"
            className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
          >
            <option value="الكل">كل الأحياء</option>
            {availableHoods.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-600 font-semibold">
              من تاريخ:
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-600 font-semibold">
              إلى تاريخ:
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-[#DC2626] hover:bg-red-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            مسح الفلاتر
          </button>
        </div>
      </div>

      {/* Responsive Table (Desktop/Tablet) & Cards (Mobile) */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-14 text-center text-sm text-slate-500">
          لا توجد بلاغات مطابقة لخيارات التصفية المحددة.
        </div>
      ) : (
        <>
          {/* Table for md+ */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-[#FDFBF5] border-b border-slate-200 text-xs font-bold text-slate-600">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">رقم التتبع</th>
                    <th className="py-3 px-4 whitespace-nowrap">النوع</th>
                    <th className="py-3 px-4 whitespace-nowrap">البلاغ والموقع</th>
                    <th className="py-3 px-4 whitespace-nowrap">الأولوية</th>
                    <th className="py-3 px-4 whitespace-nowrap">التاريخ / SLA</th>
                    <th className="py-3 px-4 whitespace-nowrap">الحالة</th>
                    <th className="py-3 px-4 whitespace-nowrap">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((rec) => {
                    const locked = cloudMode && !isAdmin && rec.status === 'completed';
                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectRecord(rec)}
                            className="font-mono text-xs font-extrabold text-[#231A0E] hover:text-[#9A7418] tabular-nums cursor-pointer"
                          >
                            {rec.code}
                          </button>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <CategoryIconLabel category={rec.category} />
                        </td>
                        <td className="py-3 px-4 min-w-[230px]">
                          <div className="font-bold text-xs text-slate-900">{rec.title}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            بلدية {rec.municipality} · {rec.neighborhood} · {rec.assignedTeam}
                            {(rec.hasAfterImage || rec.afterImage) && (
                              <span className="text-[#16A34A] font-semibold"> · موثّق بصورة بعد العملية</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <PriorityText priority={rec.priority} />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600 tabular-nums">
                          <div className="mb-0.5">{formatArabicDate(rec.reportedAt)}</div>
                          <SlaText hours={getElapsedHours(rec.reportedAt)} status={rec.status} />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <select
                            disabled={locked}
                            value={rec.status}
                            onChange={(e) => onUpdateStatus(rec.id, e.target.value as RecordStatus)}
                            className={`text-xs font-bold px-2.5 py-1.5 rounded-lg border bg-white ${
                              rec.status === 'completed'
                                ? 'border-emerald-300 text-[#16A34A]'
                                : rec.status === 'in_progress'
                                  ? 'border-amber-300 text-[#D97706]'
                                  : 'border-red-300 text-[#DC2626]'
                            } ${locked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            <option value="new">جديد</option>
                            <option value="in_progress">قيد المعالجة</option>
                            <option value="completed">مكتمل</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => openNoteModal(rec)}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-amber-50 hover:border-amber-300 text-slate-600 hover:text-[#D97706] cursor-pointer disabled:opacity-50"
                              title="ملاحظة إدارية / توجيه للفرقة"
                              aria-label="ملاحظة إدارية / توجيه للفرقة"
                            >
                              <MessageSquarePlus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onSelectRecord(rec)}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 hover:text-[#231A0E] cursor-pointer"
                              title="فتح التفاصيل الكاملة"
                              aria-label="فتح التفاصيل الكاملة"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card Layout */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {filtered.map((rec) => {
              const locked = cloudMode && !isAdmin && rec.status === 'completed';
              return (
                <div
                  key={rec.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-extrabold text-[#231A0E] tabular-nums">
                      {rec.code}
                    </span>
                    <StatusText status={rec.status} />
                  </div>
                  <div className="font-bold text-sm text-slate-900">{rec.title}</div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span>{CATEGORY_LABELS[rec.category]}</span>
                    <span>·</span>
                    <span>بلدية {rec.municipality} — {rec.neighborhood}</span>
                    {(rec.hasAfterImage || rec.afterImage) && (
                      <>
                        <span>·</span>
                        <span className="text-[#16A34A] font-semibold">موثّق بصورة بعد العملية</span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <select
                      disabled={locked}
                      value={rec.status}
                      onChange={(e) => onUpdateStatus(rec.id, e.target.value as RecordStatus)}
                      className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="new">جديد</option>
                      <option value="in_progress">قيد المعالجة</option>
                      <option value="completed">مكتمل</option>
                    </select>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => openNoteModal(rec)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        توجيه
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectRecord(rec)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#231A0E] text-white text-xs font-bold cursor-pointer"
                      >
                        التفاصيل
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Quick Admin Note / Team Directive Modal */}
      {noteModalRecord && (
        <div
          className="fixed inset-0 z-[1200] bg-[#110D07]/70 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="bg-[#231A0E] text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold">ملاحظة إدارية / توجيه للفرقة</h3>
                <div className="font-mono text-[11px] text-[#D4AF37]">{noteModalRecord.code}</div>
              </div>
              <button
                type="button"
                onClick={() => setNoteModalRecord(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  الفرقة المكلفة بالتدخل
                </label>
                <input
                  type="text"
                  disabled={cloudMode && !isAdmin}
                  value={teamDraft}
                  onChange={(e) => setTeamDraft(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs disabled:opacity-60"
                />
                {cloudMode && !isAdmin && (
                  <p className="text-[10px] text-slate-500 mt-1">
                    تغيير الفرقة المكلفة متاح فقط لمشرف الولاية في الوضع السحابي.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  الملاحظة الإدارية / التوجيه الميداني
                </label>
                <textarea
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="أضف تعليمات للفرقة الميدانية أو تحديثاً يظهر للمواطن عند التتبع..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              {onUpdateImage && (
                <div className="space-y-2 pt-1 border-t border-slate-100">
                  <label className="block text-xs font-bold text-slate-700">
                    صورة المكان بعد العملية (اختياري)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[#D4AF37]/70 bg-[#FDFBF5] hover:bg-[#F3EFE3] text-xs font-bold text-[#231A0E] cursor-pointer">
                      {compressingAfter ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 text-[#D4AF37]" />
                      )}
                      {compressingAfter
                        ? 'جاري ضغط الصورة...'
                        : afterPhotoDraft
                          ? 'تغيير صورة ما بعد العملية'
                          : 'التقاط أو رفع صورة بعد العملية'}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={compressingAfter || savingNote}
                        className="hidden"
                        onChange={(e) => void handleAfterPhotoPick(e)}
                      />
                    </label>
                    {afterPhotoDraft && (
                      <div className="relative">
                        <img
                          src={afterPhotoDraft}
                          alt="معاينة صورة بعد العملية"
                          className="w-16 h-14 object-cover rounded-lg border border-[#E6D5A8]"
                        />
                        <button
                          type="button"
                          onClick={() => setAfterPhotoDraft(null)}
                          className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-[#DC2626] text-white flex items-center justify-center cursor-pointer"
                          aria-label="إزالة الصورة"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  {afterPhotoError && (
                    <p className="text-[11px] font-semibold text-[#DC2626]">{afterPhotoError}</p>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={() => setNoteModalRecord(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={savingNote || compressingAfter}
                  onClick={() => void handleSaveNote()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#231A0E] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />}
                  حفظ التوجيه
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Import Merge vs Replace Choice Modal */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-[1200] bg-[#110D07]/70 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="font-display text-base font-extrabold text-[#231A0E]">
              استرجاع بيانات JSON ({pendingImport.length} بلاغ)
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              هل ترغب في <strong>دمج</strong> البلاغات المستوردة مع البيانات الحالية أم <strong>استبدال</strong> القائمة بالكامل؟
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onImportRecords(pendingImport, 'merge');
                  setPendingImport(null);
                  setFeedback({ kind: 'ok', text: `تم دمج ${pendingImport.length} سجل بنجاح.` });
                }}
                className="py-2.5 px-3 rounded-xl bg-[#231A0E] text-white text-xs font-bold cursor-pointer"
              >
                دمج مع الحالية
              </button>
              <button
                type="button"
                onClick={() => {
                  onImportRecords(pendingImport, 'replace');
                  setPendingImport(null);
                  setFeedback({ kind: 'ok', text: `تم استبدال القائمة بـ ${pendingImport.length} سجل.` });
                }}
                className="py-2.5 px-3 rounded-xl bg-[#D4AF37] text-[#231A0E] text-xs font-extrabold cursor-pointer"
              >
                استبدال الكل
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPendingImport(null)}
              className="w-full py-1.5 text-xs text-slate-500 font-semibold cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
