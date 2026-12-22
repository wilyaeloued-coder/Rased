import { useEffect, useState, type ChangeEvent } from 'react';
import {
  X,
  MapPin,
  Users,
  Calendar,
  Trash2,
  Upload,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Droplets,
  Lightbulb,
  Copy,
  Check,
  Edit3,
  Save,
  Camera,
  Loader2,
  ShieldAlert,
  Download,
} from 'lucide-react';
import type { FieldRecord, RecordStatus } from '../types/rasd';
import { compressImageForCloud } from '../utils/image';
import { validateImageFileRules } from '../utils/moderation';
import { getFieldMediaFromCloud, getSignedAttachmentUrl } from '../services/supabaseService';
import {
  formatArabicDateTime,
  formatArabicDate,
  getElapsedHours,
  getSurvivalRate,
  getDaysSince,
} from '../utils/formatters';
import {
  CategoryIconLabel,
  MaintenanceAlertBadge,
  PriorityText,
  ResilientImage,
  SlaText,
  StatusProgressSteps,
  StatusText,
} from './StatusIndicator';

interface RecordDetailDrawerProps {
  record: FieldRecord | null;
  onClose: () => void;
  onUpdateStatus: (id: string, newStatus: RecordStatus) => void;
  onUpdateDetails?: (
    id: string,
    updates: { status?: RecordStatus; notes?: string; assignedTeam?: string }
  ) => void;
  onUpdateImage: (id: string, which: 'before' | 'after', dataUrl: string) => Promise<boolean | void> | boolean | void;
  onDelete: (id: string) => void;
  onRejectPending?: (record: FieldRecord) => void;
  cloudMode?: boolean;
  cloudReadActive?: boolean;
  isAdmin?: boolean;
  currentUserId?: string | null;
}

export function RecordDetailDrawer({
  record,
  onClose,
  onUpdateStatus,
  onUpdateDetails,
  onUpdateImage,
  onDelete,
  onRejectPending,
  cloudMode = false,
  cloudReadActive = false,
  isAdmin = false,
  currentUserId = null,
}: RecordDetailDrawerProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editingDetails, setEditingDetails] = useState(false);
  const [teamDraft, setTeamDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [cloudBeforeUrl, setCloudBeforeUrl] = useState<string | null>(null);
  const [cloudAfterUrl, setCloudAfterUrl] = useState<string | null>(null);
  const [loadingBefore, setLoadingBefore] = useState(false);
  const [loadingAfter, setLoadingAfter] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<'before' | 'after' | null>(null);
  const [photoError, setPhotoError] = useState('');

  useEffect(() => {
    setConfirmDelete(false);
    setEditingDetails(false);
    setCopied(false);
    setPhotoError('');
    setCloudBeforeUrl(null);
    setCloudAfterUrl(null);
    setUploadingSlot(null);
    if (record) {
      setTeamDraft(record.assignedTeam || '');
      setNotesDraft(record.notes || '');
    }
  }, [record?.id]);

  // Lazy-load signed URLs from private Supabase Storage (rased-attachments)
  useEffect(() => {
    if (!record || !cloudReadActive) return;
    let cancelled = false;

    if (record.hasBeforeImage || record.beforeImage) {
      setLoadingBefore(true);
      void getFieldMediaFromCloud(record, 'before')
        .then((url) => {
          if (!cancelled && url) setCloudBeforeUrl(url);
        })
        .finally(() => {
          if (!cancelled) setLoadingBefore(false);
        });
    } else {
      setLoadingBefore(false);
    }

    if (record.hasAfterImage || record.afterImage) {
      setLoadingAfter(true);
      void getFieldMediaFromCloud(record, 'after')
        .then((url) => {
          if (!cancelled && url) setCloudAfterUrl(url);
        })
        .finally(() => {
          if (!cancelled) setLoadingAfter(false);
        });
    } else {
      setLoadingAfter(false);
    }

    return () => {
      cancelled = true;
    };
  }, [record?.id, record?.hasBeforeImage, record?.hasAfterImage, record?.beforeImage, record?.afterImage, cloudReadActive]);

  if (!record) return null;

  const canEditTeam = !cloudMode || isAdmin;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(record.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  const handleSaveDetails = () => {
    if (!onUpdateDetails) return;
    const updates: { notes?: string; assignedTeam?: string } = {
      notes: notesDraft.trim(),
    };
    if (canEditTeam && teamDraft.trim()) {
      updates.assignedTeam = teamDraft.trim();
    }
    onUpdateDetails(record.id, updates);
    setEditingDetails(false);
  };

  const isLockedForUser = cloudMode && !isAdmin && record.status === 'completed';
  // Requirement: Deletion strictly permitted for admin only when synced to Supabase
  const canDelete = !cloudMode || isAdmin;
  void currentUserId;

  const elapsed = getElapsedHours(record.reportedAt);
  const survival = getSurvivalRate(record);
  const irrigationDays = getDaysSince(record.lastIrrigationDate);

  const effectiveBeforeImage = cloudBeforeUrl || record.beforeImage || undefined;
  const effectiveAfterImage = cloudAfterUrl || record.afterImage || undefined;

  const handleDownloadAttachment = async (slot: 'before' | 'after') => {
    const rawRef = slot === 'before' ? record.beforeImage : record.afterImage;
    const fallbackUrl = slot === 'before' ? effectiveBeforeImage : effectiveAfterImage;
    const filename = `${record.code}-${slot}.jpg`;
    const downloadUrl =
      (rawRef
        ? await getSignedAttachmentUrl(rawRef, {
            downloadName: filename,
            recordCode: record.code,
          })
        : null) || fallbackUrl;
    if (!downloadUrl) return;
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleFileChange = async (which: 'before' | 'after', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isLockedForUser) return;
    setPhotoError('');
    setUploadingSlot(which);
    try {
      const ruleCheck = await validateImageFileRules(file);
      if (!ruleCheck.valid) {
        setPhotoError(
          ruleCheck.message || 'صيغة أو مواصفات الصورة غير مطابقة لشروط المنصة.'
        );
        return;
      }
      const compressed = await compressImageForCloud(file);
      const ok = await onUpdateImage(record.id, which, compressed);
      if (ok !== false) {
        if (which === 'before') setCloudBeforeUrl(compressed);
        else setCloudAfterUrl(compressed);
      }
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'تعذر ضغط أو رفع الصورة الميدانية.'
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex justify-end no-print"
      role="dialog"
      aria-modal="true"
      aria-label="تفاصيل الرصد الميداني"
    >
      {/* Scrim */}
      <div
        className="absolute inset-0 bg-[#06130C]/55 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
      />

      {/* Drawer Panel (RTL: anchors on the left side visually when justify-end in dir=rtl) */}
      <aside className="relative w-full max-w-lg bg-white h-full shadow-2xl border-r border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#006233] text-white px-6 py-4 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-200 font-semibold mb-1 tabular-nums">
              <span>{record.code}</span>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold text-[#FFFFFF] transition-colors cursor-pointer"
                title="نسخ رقم التتبع"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                {copied ? 'تم النسخ' : 'نسخ'}
              </button>
              <span aria-hidden="true">·</span>
              <span>بلدية {record.municipality}</span>
            </div>
            <h2 className="font-display text-lg font-bold leading-snug text-white">
              {record.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            aria-label="إغلاق اللوحة الجانبية"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Status & Meta strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-3">
              <CategoryIconLabel category={record.category} />
              <span className="text-[#B8CCC0]" aria-hidden="true">·</span>
              <StatusText status={record.status} />
              <span className="text-[#B8CCC0]" aria-hidden="true">·</span>
              <PriorityText priority={record.priority} />
            </div>
            <SlaText hours={elapsed} status={record.status} showMeter />
          </div>

          {/* Pending Initial Review Action Card */}
          {record.status === 'pending_review' && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
              <div className="flex items-start gap-2 text-xs text-amber-950 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold text-amber-900">
                    بلاغ قيد المراجعة الأولية (غير معتمد رسمياً بعد)
                  </div>
                  <p className="mt-0.5">
                    يُرجى التحقق من مطابقة الوصف والموقع والصورة قبل اعتماد هذا البلاغ ضمن السجلات الرسمية.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateStatus(record.id, 'new')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  اعتماد كبلاغ رسمي
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() =>
                      onRejectPending ? onRejectPending(record) : onDelete(record.id)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-[#DC2626] text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    رفض وحذف
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Direct Status Action Controls */}
          <div className="bg-[#EDF2EF] border border-[#D7E2DC] rounded-xl p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="text-xs font-bold text-[#004B27]">
                تحديث حالة التدخل الميداني مباشرة
              </div>
              {isLockedForUser && (
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                  سجل مغلق ومؤرشف
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: 'new', label: 'جديد', icon: AlertTriangle, activeCls: 'bg-[#DC2626] text-white border-[#DC2626]' },
                  { key: 'in_progress', label: 'قيد المعالجة', icon: Clock, activeCls: 'bg-[#D97706] text-white border-[#D97706]' },
                  { key: 'completed', label: 'مكتمل', icon: CheckCircle2, activeCls: 'bg-[#16A34A] text-white border-[#16A34A]' },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isActive = record.status === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={isLockedForUser}
                    onClick={() => onUpdateStatus(record.id, item.key)}
                    className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                      isActive
                        ? item.activeCls
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    } ${isLockedForUser ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </div>
            {isLockedForUser && (
              <p className="text-[11px] text-slate-600 mt-2.5 leading-relaxed">
                هذا البلاغ مكتمل ومؤرشف رسمياً. تعديل حالته أو حذفه متاح فقط لمشرف الولاية.
              </p>
            )}
            <div className="mt-4 pt-3 border-t border-slate-200/80">
              <StatusProgressSteps status={record.status} />
            </div>
          </div>

          {/* Pillar-specific technical summary */}
          {record.category === 'cleanliness' && (
            <div className="grid grid-cols-2 gap-4 py-3 border-y border-slate-100 text-sm">
              <div>
                <div className="text-xs text-slate-500 mb-0.5">نوع النقطة</div>
                <div className="font-semibold text-slate-900">
                  {record.cleanlinessType || 'نقطة سوداء'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-0.5">درجة الخطورة</div>
                <PriorityText priority={record.priority} />
              </div>
            </div>
          )}

          {record.category === 'lighting' && (
            <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-100 text-sm">
              <div>
                <div className="text-xs text-slate-500 mb-0.5 flex items-center gap-1">
                  <Lightbulb className="w-3.5 h-3.5 text-[#D97706]" />
                  نوع العطب
                </div>
                <div className="font-semibold text-slate-900">
                  {record.lightingFaultType || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-0.5">المحور</div>
                <div className="font-semibold text-slate-900">
                  {record.lightingAxis || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 mb-0.5">الأعمدة المتأثرة</div>
                <div className="font-bold text-slate-900 tabular-nums">
                  {record.affectedPolesCount ?? '—'} عمود
                </div>
              </div>
            </div>
          )}

          {record.category === 'afforestation' && (
            <div className="space-y-3 py-3 border-y border-slate-100">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div>
                  <div className="text-xs text-slate-500 mb-0.5">المغروس</div>
                  <div className="font-bold text-slate-900 tabular-nums">
                    {record.plantedCount ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 mb-0.5">الناجي</div>
                  <div className="font-bold text-[#16A34A] tabular-nums">
                    {record.survivingCount ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 mb-0.5">نسبة البقاء</div>
                  <div
                    className={`font-bold tabular-nums ${
                      (survival ?? 0) >= 85
                        ? 'text-[#16A34A]'
                        : (survival ?? 0) >= 70
                          ? 'text-[#D97706]'
                          : 'text-[#DC2626]'
                    }`}
                  >
                    {survival ?? 0}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 mb-0.5 flex items-center gap-1">
                    <Droplets className="w-3 h-3 text-sky-600" />
                    آخر سقي
                  </div>
                  <div className="font-semibold text-slate-900 text-xs tabular-nums">
                    {record.lastIrrigationDate
                      ? formatArabicDate(record.lastIrrigationDate)
                      : 'غير مسجل'}
                  </div>
                </div>
              </div>
              {record.treeSpecies && (
                <div className="text-xs text-slate-600">
                  <span className="text-slate-500">نوع الأشجار: </span>
                  <span className="font-semibold text-slate-800">{record.treeSpecies}</span>
                  {irrigationDays !== null && (
                    <>
                      <span className="mx-2 text-[#B8CCC0]">·</span>
                      <span className="tabular-nums">مرّ {irrigationDays} يوم على آخر سقي</span>
                    </>
                  )}
                </div>
              )}
              {record.needsMaintenance && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 text-xs text-amber-900 space-y-1.5">
                  <div>
                    <MaintenanceAlertBadge reason={record.maintenanceReason} />
                  </div>
                  <p>{record.maintenanceReason || 'الموقع يحتاج إلى متابعة سقي وإزالة الرمال.'}</p>
                </div>
              )}
            </div>
          )}

          {/* Location & Team Details */}
          <div className="space-y-3 text-sm">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#006233] mt-0.5 shrink-0" />
              <div>
                <div className="font-semibold text-slate-900">
                  {record.neighborhood} — بلدية {record.municipality}
                </div>
                <div className="text-slate-600 text-xs mt-0.5">{record.street}</div>
                <div className="text-[11px] text-slate-400 mt-1 tabular-nums" dir="ltr">
                  {record.lat.toFixed(5)}, {record.lng.toFixed(5)}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Users className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-500">الجهة / الفرقة المكلفة</div>
                  {onUpdateDetails && !isLockedForUser && !editingDetails && (
                    <button
                      type="button"
                      onClick={() => {
                        setTeamDraft(record.assignedTeam || '');
                        setNotesDraft(record.notes || '');
                        setEditingDetails(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#006233] hover:text-[#004B27] cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      تعديل التوجيه والفرقة
                    </button>
                  )}
                </div>
                <div className="font-semibold text-slate-800">{record.assignedTeam}</div>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Calendar className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <div className="text-xs text-slate-600 space-y-0.5">
                <div className="tabular-nums">
                  <span className="text-slate-500">تاريخ الرصد: </span>
                  {formatArabicDateTime(record.reportedAt)}
                </div>
                <div className="tabular-nums">
                  <span className="text-slate-500">آخر تحديث: </span>
                  {formatArabicDateTime(record.updatedAt)}
                </div>
              </div>
            </div>
          </div>

          {/* Notes & Administrative Directive Editor */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <h3 className="text-xs font-bold text-slate-700">
                الملاحظات الميدانية والتوجيهات الإدارية
              </h3>
            </div>
            {editingDetails && onUpdateDetails ? (
              <div className="bg-[#EDF2EF] border border-[#D7E2DC] rounded-xl p-3.5 space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    الفرقة المكلفة {!canEditTeam && <span className="text-slate-400 font-normal">(تعديل متاح لمشرف الولاية فقط)</span>}
                  </label>
                  <input
                    type="text"
                    value={teamDraft}
                    disabled={!canEditTeam}
                    onChange={(e) => setTeamDraft(e.target.value)}
                    placeholder="اسم الفرقة أو المصلحة المكلفة"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#006233]/40 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    الملاحظة الإدارية / التوجيه للفرقة
                  </label>
                  <textarea
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="أضف تحديثاً للمواطن أو توجيهاً للفرقة الميدانية..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#006233]/40"
                  />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingDetails(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveDetails}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#004B27] hover:bg-[#00391D] text-white text-xs font-bold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-emerald-200" />
                    حفظ التعديلات
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-700 leading-relaxed bg-[#F4F7F5] border border-slate-200 rounded-lg p-3.5">
                {record.notes || 'لا توجد ملاحظات إضافية مسجلة.'}
              </p>
            )}
          </div>

          {/* Photographic Evidence (Before / After for all categories) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-700">
                التوثيق المصور (قبل / بعد التدخل)
              </h3>
              {(effectiveAfterImage || record.hasAfterImage) && (
                <span className="text-[11px] font-bold text-[#16A34A]">
                  موثّق بعد العملية
                </span>
              )}
            </div>

            {photoError && (
              <div className="text-[11px] font-semibold text-[#DC2626] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {photoError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Before Intervention */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>قبل التدخل</span>
                  <div className="flex items-center gap-2">
                    {effectiveBeforeImage && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadAttachment('before')}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-[#004B27] cursor-pointer"
                        title="تحميل الصورة"
                      >
                        <Download className="w-3 h-3" />
                        تحميل
                      </button>
                    )}
                    {!isLockedForUser && (
                      <label className="inline-flex items-center gap-1 text-[#006233] hover:text-[#004B27] cursor-pointer">
                        {uploadingSlot === 'before' ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#006233]" />
                        ) : (
                          <Camera className="w-3 h-3 text-[#006233]" />
                        )}
                        {uploadingSlot === 'before' ? 'جاري الرفع...' : 'تحديث'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          disabled={uploadingSlot !== null}
                          className="hidden"
                          onChange={(e) => void handleFileChange('before', e)}
                        />
                      </label>
                    )}
                  </div>
                </div>
                {loadingBefore ? (
                  <div className="w-full h-36 rounded-lg border border-slate-200 bg-[#EDF2EF] flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-[#006233]" />
                    جاري تحميل الصورة...
                  </div>
                ) : (
                  <ResilientImage
                    src={effectiveBeforeImage}
                    alt={`صورة قبل التدخل — ${record.title}`}
                    className="w-full h-36 rounded-lg border border-slate-200"
                    fallbackTitle="لم تُرفق صورة قبل التدخل"
                  />
                )}
              </div>

              {/* After Intervention */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>بعد العملية / التدخل</span>
                  <div className="flex items-center gap-2">
                    {effectiveAfterImage && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadAttachment('after')}
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-[#004B27] cursor-pointer"
                        title="تحميل الصورة"
                      >
                        <Download className="w-3 h-3" />
                        تحميل
                      </button>
                    )}
                    {!isLockedForUser && (
                      <label className="inline-flex items-center gap-1 text-[#006233] hover:text-[#004B27] cursor-pointer font-bold">
                        {uploadingSlot === 'after' ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#006233]" />
                        ) : (
                          <Upload className="w-3 h-3 text-[#006233]" />
                        )}
                        {uploadingSlot === 'after'
                          ? 'جاري الرفع...'
                          : effectiveAfterImage
                            ? 'تغيير الصورة'
                            : 'إرفاق صورة'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          capture="environment"
                          disabled={uploadingSlot !== null}
                          className="hidden"
                          onChange={(e) => void handleFileChange('after', e)}
                        />
                      </label>
                    )}
                  </div>
                </div>
                {loadingAfter ? (
                  <div className="w-full h-36 rounded-lg border border-slate-200 bg-[#EDF2EF] flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-[#006233]" />
                    جاري تحميل الصورة...
                  </div>
                ) : (
                  <ResilientImage
                    src={effectiveAfterImage}
                    alt={`صورة بعد العملية — ${record.title}`}
                    className="w-full h-36 rounded-lg border border-[#D7E2DC]"
                    fallbackTitle="بانتظار صورة المكان بعد العملية"
                  />
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              تُضغط الصور تلقائياً وتُحفظ في مساحة التخزين الخاصة وتُعرض بروابط موقعة مؤقتاً.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          {!canDelete ? (
            <span className="text-[11px] text-slate-400 font-medium">
              حذف البلاغات متاح للمسؤول العام (admin) فقط
            </span>
          ) : !confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#DC2626] transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              حذف السجل
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#DC2626]">تأكيد الحذف؟</span>
              <button
                type="button"
                onClick={() => {
                  onDelete(record.id);
                  setConfirmDelete(false);
                }}
                className="px-2.5 py-1 rounded-md bg-[#DC2626] text-white text-xs font-bold cursor-pointer"
              >
                نعم، احذف
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-700 text-xs font-medium cursor-pointer"
              >
                تراجع
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-[#004B27] hover:bg-[#00391D] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </aside>
    </div>
  );
}
