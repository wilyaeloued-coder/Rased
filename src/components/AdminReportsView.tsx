import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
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
  ShieldAlert,
  ShieldCheck,
  ImageOff,
  Check,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  MUNICIPALITIES,
  REJECTION_REASON_TITLES,
  type FieldRecord,
  type MunicipalityName,
  type PillarCategory,
  type RecordStatus,
  type RejectedAttemptRecord,
  type RejectionReasonCode,
} from '../types/rasd';
import {
  exportRecordsAsCSV,
  exportRecordsAsJSON,
  validateImportedRecords,
} from '../utils/storage';
import { formatArabicDate, formatArabicDateTime, getElapsedHours } from '../utils/formatters';
import { compressImageForCloud } from '../utils/image';
import { getFieldMediaFromCloud } from '../services/supabaseService';
import { CategoryIconLabel, PriorityText, ResilientImage, SlaText, StatusText } from './StatusIndicator';

function PendingReportThumb({
  record,
  cloudReadActive,
}: {
  record: FieldRecord;
  cloudReadActive: boolean;
}) {
  const [cloudUrl, setCloudUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if ((record.beforeImage || record.hasBeforeImage) && cloudReadActive) {
      setLoading(true);
      void getFieldMediaFromCloud(record, 'before')
        .then((url) => {
          if (!cancelled && url) setCloudUrl(url);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      setLoading(false);
    }
    return () => {
      cancelled = true;
    };
  }, [record.id, record.beforeImage, record.hasBeforeImage, cloudReadActive]);

  const src = cloudUrl || record.beforeImage || undefined;
  if (loading) {
    return (
      <div className="w-24 h-20 rounded-xl border border-slate-200 bg-[#EDF2EF] flex items-center justify-center shrink-0">
        <Loader2 className="w-4 h-4 animate-spin text-[#006233]" />
      </div>
    );
  }
  return (
    <ResilientImage
      src={src}
      alt={record.title}
      className="w-24 h-20 rounded-xl border border-slate-200 shrink-0"
      fallbackTitle="بدون صورة"
    />
  );
}

interface AdminReportsViewProps {
  records: FieldRecord[];
  rejectedAttempts: RejectedAttemptRecord[];
  onSelectRecord: (record: FieldRecord) => void;
  onUpdateStatus: (id: string, status: RecordStatus) => void;
  onUpdateDetails: (
    id: string,
    updates: { status?: RecordStatus; notes?: string; assignedTeam?: string }
  ) => void;
  onUpdateImage?: (id: string, which: 'before' | 'after', dataUrl: string) => Promise<boolean | void> | boolean | void;
  onImportRecords: (incoming: FieldRecord[], mode: 'merge' | 'replace') => void;
  onApprovePending: (id: string) => void;
  onRejectPending: (record: FieldRecord) => void;
  onClearLocalRejections?: () => void;
  onPrintReport: () => void;
  cloudMode: boolean;
  cloudReadActive?: boolean;
  isAdmin: boolean;
  currentUserId?: string | null;
}

export function AdminReportsView({
  records,
  rejectedAttempts,
  onSelectRecord,
  onUpdateStatus,
  onUpdateDetails,
  onUpdateImage,
  onImportRecords,
  onApprovePending,
  onRejectPending,
  onClearLocalRejections,
  onPrintReport,
  cloudMode,
  cloudReadActive = false,
  isAdmin,
  currentUserId = null,
}: AdminReportsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<'reports' | 'moderation'>('reports');
  const [rejectionFilter, setRejectionFilter] = useState<'all' | RejectionReasonCode>('all');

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

  const pendingReviewRecords = useMemo(
    () => records.filter((r) => r.status === 'pending_review'),
    [records]
  );

  const moderationStats = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    return {
      totalRejected: rejectedAttempts.length,
      rejectedToday: rejectedAttempts.filter((a) => a.createdAt.slice(0, 10) === todayKey).length,
      profanityBlocked: rejectedAttempts.filter(
        (a) => a.reasonCode === 'profanity_or_abuse'
      ).length,
      textOffTopic: rejectedAttempts.filter(
        (a) =>
          a.reasonCode === 'empty_or_test_text' ||
          a.reasonCode === 'gibberish_repeated_text' ||
          a.reasonCode === 'off_topic_content' ||
          a.reasonCode === 'missing_domain_relevance' ||
          a.reasonCode === 'category_mismatch' ||
          a.reasonCode === 'missing_location_pin' ||
          a.reasonCode === 'out_of_wilaya_bounds' ||
          a.reasonCode === 'missing_street' ||
          a.reasonCode === 'invalid_neighborhood' ||
          a.reasonCode === 'missing_category'
      ).length,
      imageRejected: rejectedAttempts.filter(
        (a) =>
          a.reasonCode === 'invalid_image_format' ||
          a.reasonCode === 'image_too_large_or_small' ||
          a.reasonCode === 'image_screenshot_or_meme' ||
          a.reasonCode === 'image_selfie_or_face' ||
          a.reasonCode === 'image_ad_or_logo' ||
          a.reasonCode === 'image_nsfw_or_violent' ||
          a.reasonCode === 'image_off_topic'
      ).length,
    };
  }, [rejectedAttempts]);

  const filteredRejections = useMemo(() => {
    if (rejectionFilter === 'all') return rejectedAttempts;
    return rejectedAttempts.filter((a) => a.reasonCode === rejectionFilter);
  }, [rejectedAttempts, rejectionFilter]);

  const counts = useMemo(
    () => ({
      total: records.length,
      cleanliness: records.filter((r) => r.category === 'cleanliness').length,
      lighting: records.filter((r) => r.category === 'lighting').length,
      afforestation: records.filter((r) => r.category === 'afforestation').length,
      pending_review: records.filter((r) => r.status === 'pending_review').length,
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
      tone: 'text-[#004B27]',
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
      key: 'pending_review',
      label: 'مراجعة أولية',
      value: counts.pending_review,
      icon: ShieldAlert,
      active: statusFilter === 'pending_review',
      onClick: () =>
        setStatusFilter(statusFilter === 'pending_review' ? 'all' : 'pending_review'),
      tone: 'text-slate-700',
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
          <h2 className="font-display text-lg font-bold text-[#004B27]">
            إدارة البلاغات والتقارير
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            اضغط على أي بطاقة إحصائية بالأعلى لتصفية الجدول فوراً · المعروض حالياً: <strong className="tabular-nums text-[#004B27]">{filtered.length}</strong> بلاغ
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[#004B27] text-xs font-bold whitespace-nowrap cursor-pointer"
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#006233] hover:bg-[#004B27] text-white text-xs font-extrabold whitespace-nowrap cursor-pointer"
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

      {/* Sub-navigation Tabs: Field Reports vs. Moderation & Rejections */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-xl p-2">
        <button
          type="button"
          onClick={() => setActiveTab('reports')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
            activeTab === 'reports'
              ? 'bg-[#004B27] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ClipboardList className="w-4 h-4" />
          <span>سجل البلاغات الميدانية</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[11px] tabular-nums ${
              activeTab === 'reports' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            {records.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('moderation')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
            activeTab === 'moderation'
              ? 'bg-[#004B27] text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          <span>المراجعة الأولية وسجل المرفوضات</span>
          <span
            className={`px-1.5 py-0.5 rounded text-[11px] tabular-nums ${
              activeTab === 'moderation'
                ? 'bg-white/20 text-white'
                : pendingReviewRecords.length > 0
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-700'
            }`}
          >
            {pendingReviewRecords.length + rejectedAttempts.length}
          </span>
        </button>
      </div>

      {activeTab === 'reports' ? (
        <>
          {/* Interactive Statistics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
            {statCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.key}
                  type="button"
                  onClick={card.onClick}
                  className={`text-right rounded-xl p-3 border transition-all cursor-pointer ${
                    card.active
                      ? 'bg-[#004B27] text-white border-[#006233] shadow-sm'
                      : 'bg-white border-slate-200 hover:border-[#006233]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className={`text-[11px] font-semibold ${card.active ? 'text-emerald-200' : 'text-slate-600'}`}>
                      {card.label}
                    </span>
                    <Icon className={`w-3.5 h-3.5 ${card.active ? 'text-emerald-200' : card.tone}`} />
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
                  className="w-full pr-9 pl-3 py-2 rounded-lg border border-slate-300 bg-[#EDF2EF] focus:bg-white text-xs"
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
                <option value="pending_review">بانتظار المراجعة الأولية</option>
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
                <thead className="bg-[#EDF2EF] border-b border-slate-200 text-xs font-bold text-slate-600">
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
                            className="font-mono text-xs font-extrabold text-[#004B27] hover:text-[#006233] tabular-nums cursor-pointer"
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
                                  : rec.status === 'pending_review'
                                    ? 'border-slate-300 text-slate-700'
                                    : 'border-red-300 text-[#DC2626]'
                            } ${locked ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            <option value="pending_review">بانتظار المراجعة الأولية</option>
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
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 hover:text-[#004B27] cursor-pointer"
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
                    <span className="font-mono text-xs font-extrabold text-[#004B27] tabular-nums">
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
                      <option value="pending_review">بانتظار المراجعة الأولية</option>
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
                        className="px-2.5 py-1.5 rounded-lg bg-[#004B27] text-white text-xs font-bold cursor-pointer"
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
        </>
      ) : (
        <div className="space-y-4">
          {/* Moderation Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] font-semibold text-slate-500">بانتظار المراجعة الأولية</div>
              <div className="font-display text-xl font-extrabold text-[#D97706] tabular-nums mt-1">
                {pendingReviewRecords.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] font-semibold text-slate-500">إجمالي المرفوضات</div>
              <div className="font-display text-xl font-extrabold text-[#DC2626] tabular-nums mt-1">
                {moderationStats.totalRejected}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] font-semibold text-slate-500">مرفوضات اليوم</div>
              <div className="font-display text-xl font-extrabold text-[#004B27] tabular-nums mt-1">
                {moderationStats.rejectedToday}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] font-semibold text-slate-500">ألفاظ بذيئة محجوبة</div>
              <div className="font-display text-xl font-extrabold text-[#DC2626] tabular-nums mt-1">
                {moderationStats.profanityBlocked}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <div className="text-[11px] font-semibold text-slate-500">صور مرفوضة</div>
              <div className="font-display text-xl font-extrabold text-slate-700 tabular-nums mt-1">
                {moderationStats.imageRejected}
              </div>
            </div>
          </div>

          {/* Section 1: Manual Review Queue */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 bg-[#EDF2EF] border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#006233]" />
                <h3 className="font-display text-sm font-extrabold text-[#004B27]">
                  قائمة المراجعة الأولية للبلاغات المشكوك فيها أو غير المفحوصة آلياً ({pendingReviewRecords.length})
                </h3>
              </div>
              <span className="text-[11px] text-slate-600">
                لا تُحتسب هذه البلاغات ضمن المؤشرات الرسمية إلا بعد اعتمادها من المشرف
              </span>
            </div>

            {pendingReviewRecords.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500">
                لا توجد بلاغات معلقة بانتظار المراجعة الأولية حالياً.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingReviewRecords.map((rec) => {
                  const canDelete = !cloudMode || isAdmin;
                  void currentUserId;
                  return (
                    <div
                      key={rec.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <PendingReportThumb record={rec} cloudReadActive={cloudReadActive} />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-extrabold text-[#004B27]">
                              {rec.code}
                            </span>
                            <CategoryIconLabel category={rec.category} />
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {formatArabicDateTime(rec.reportedAt)}
                            </span>
                          </div>
                          <div className="font-bold text-sm text-slate-900">{rec.title}</div>
                          <div className="text-xs text-slate-600">
                            بلدية {rec.municipality} — {rec.neighborhood} ({rec.street})
                          </div>
                          {rec.notes && (
                            <p className="text-[11px] text-slate-500 line-clamp-2">{rec.notes}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSelectRecord(rec)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          معاينة
                        </button>
                        <button
                          type="button"
                          onClick={() => onApprovePending(rec.id)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          اعتماد كبلاغ رسمي
                        </button>
                        <button
                          type="button"
                          disabled={!canDelete}
                          onClick={() => onRejectPending(rec)}
                          title={
                            canDelete
                              ? 'رفض وحذف البلاغ مع توثيق سبب الرفض في السجل'
                              : 'الحذف النهائي متاح لمشرف الولاية فقط'
                          }
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-[#DC2626] text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          رفض وحذف
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 2: Sanitized Rejected Attempts Log */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-extrabold text-[#004B27] flex items-center gap-2">
                  <ImageOff className="w-4 h-4 text-[#DC2626]" />
                  <span>سجل المحاولات المرفوضة ({filteredRejections.length})</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  يُسجَّل سبب الرفض والوقت والحي والقطاع فقط لأغراض المراقبة دون تخزين أو عرض أي ألفاظ بذيئة.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={rejectionFilter}
                  onChange={(e) =>
                    setRejectionFilter(e.target.value as 'all' | RejectionReasonCode)
                  }
                  aria-label="تصفية سجل المرفوضات"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                >
                  <option value="all">كل أسباب الرفض</option>
                  {(Object.keys(REJECTION_REASON_TITLES) as RejectionReasonCode[]).map((code) => (
                    <option key={code} value={code}>
                      {REJECTION_REASON_TITLES[code]}
                    </option>
                  ))}
                </select>

                {!cloudMode && rejectedAttempts.length > 0 && onClearLocalRejections && (
                  <button
                    type="button"
                    onClick={onClearLocalRejections}
                    className="px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[#DC2626] text-xs font-bold cursor-pointer"
                  >
                    مسح السجل المحلي
                  </button>
                )}
              </div>
            </div>

            {filteredRejections.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-500">
                لا توجد محاولات مرفوضة مسجلة ضمن هذا التصنيف.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-[#EDF2EF] border-b border-slate-200 font-bold text-slate-700">
                    <tr>
                      <th className="py-2.5 px-4 whitespace-nowrap">سبب الرفض (منقّح)</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">القطاع</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">البلدية والحي</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">المرفق</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">المصدر</th>
                      <th className="py-2.5 px-4 whitespace-nowrap">التوقيت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRejections.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-bold text-[#DC2626]">
                          {item.reasonLabel || REJECTION_REASON_TITLES[item.reasonCode]}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          {CATEGORY_LABELS[item.category]}
                        </td>
                        <td className="py-2.5 px-4">
                          بلدية {item.municipality} — {item.neighborhood}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap text-slate-600">
                          {item.hadImage ? 'صورة مرفقة مرفوضة' : 'بدون صورة'}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                            {item.source === 'citizen' ? 'بوابة المواطن' : 'لوحة الإدارة'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap tabular-nums text-slate-500">
                          {formatArabicDateTime(item.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick Admin Note / Team Directive Modal */}
      {noteModalRecord && (
        <div
          className="fixed inset-0 z-[1200] bg-[#06130C]/70 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
            <div className="bg-[#004B27] text-white px-5 py-3.5 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold">ملاحظة إدارية / توجيه للفرقة</h3>
                <div className="font-mono text-[11px] text-emerald-200">{noteModalRecord.code}</div>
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
                    <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[#006233]/70 bg-[#EDF2EF] hover:bg-[#D7E2DC] text-xs font-bold text-[#004B27] cursor-pointer">
                      {compressingAfter ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#006233]" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 text-[#006233]" />
                      )}
                      {compressingAfter
                        ? 'جاري ضغط الصورة...'
                        : afterPhotoDraft
                          ? 'تغيير صورة ما بعد العملية'
                          : 'التقاط أو رفع صورة بعد العملية'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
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
                          className="w-16 h-14 object-cover rounded-lg border border-[#D7E2DC]"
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#004B27] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {savingNote && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-200" />}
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
          className="fixed inset-0 z-[1200] bg-[#06130C]/70 flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-4">
            <h3 className="font-display text-base font-extrabold text-[#004B27]">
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
                className="py-2.5 px-3 rounded-xl bg-[#004B27] text-white text-xs font-bold cursor-pointer"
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
                className="py-2.5 px-3 rounded-xl bg-[#006233] text-white text-xs font-extrabold cursor-pointer"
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
