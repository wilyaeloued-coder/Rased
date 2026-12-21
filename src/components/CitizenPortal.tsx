import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Trash2,
  Lightbulb,
  Trees,
  Camera,
  Copy,
  Check,
  Search,
  Send,
  MapPin,
  Users,
  MessageSquareText,
  ArrowLeft,
  Loader2,
  Sun,
  Moon,
  PlusCircle,
  ClipboardCheck,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  getNeighborhoodsForMunicipality,
  MUNICIPALITIES,
  MUNICIPALITY_COORDS,
  PRIORITY_LABELS,
  type FieldRecord,
  type MunicipalityName,
  type PillarCategory,
  type PriorityLevel,
} from '../types/rasd';
import { formatArabicDateTime, generateNextCode, getElapsedHours } from '../utils/formatters';
import { compressImageForCloud } from '../utils/image';
import {
  getFieldMediaFromCloud,
  getFieldRecordByCodeFromCloud,
} from '../services/firestoreService';
import { ElOuedEmblem } from './ElOuedEmblem';
import { InteractiveMap } from './InteractiveMap';
import {
  CategoryIconLabel,
  PriorityText,
  ResilientImage,
  SlaText,
  StatusProgressSteps,
  StatusText,
} from './StatusIndicator';
import { OfflineIndicator } from './OfflineIndicator';
import { PWAInstallButton } from './PWAInstallButton';

interface CitizenPortalProps {
  mode: 'report' | 'track';
  records: FieldRecord[];
  onSwitchMode: (mode: 'report' | 'track') => void;
  onSubmitReport: (record: FieldRecord) => Promise<{ savedToCloud: boolean } | void> | void;
  isDark: boolean;
  onToggleTheme: () => void;
  initialTrackCode?: string;
  cloudMode: boolean;
  cloudReadActive?: boolean;
}

const CATEGORY_CARDS: Array<{
  id: PillarCategory;
  title: string;
  subtitle: string;
  icon: typeof Trash2;
  activeBorder: string;
  iconBg: string;
}> = [
  {
    id: 'cleanliness',
    title: 'نفايات ونظافة',
    subtitle: 'نقطة سوداء، حاوية ممتلئة، مخلفات بناء',
    icon: Trash2,
    activeBorder: 'border-[#DC2626] bg-red-50/70',
    iconBg: 'bg-red-100 text-[#DC2626]',
  },
  {
    id: 'lighting',
    title: 'إنارة عمومية',
    subtitle: 'مصباح تالف، كابل مقطوع، خزانة تحكم',
    icon: Lightbulb,
    activeBorder: 'border-[#D97706] bg-amber-50/70',
    iconBg: 'bg-amber-100 text-[#D97706]',
  },
  {
    id: 'afforestation',
    title: 'تشجير ومساحات',
    subtitle: 'نقص سقي، رمال، صيانة أشجار ومساحات خضراء',
    icon: Trees,
    activeBorder: 'border-[#16A34A] bg-emerald-50/70',
    iconBg: 'bg-emerald-100 text-[#16A34A]',
  },
];

export function CitizenPortal({
  mode,
  records,
  onSwitchMode,
  onSubmitReport,
  isDark,
  onToggleTheme,
  initialTrackCode = '',
  cloudMode,
  cloudReadActive = false,
}: CitizenPortalProps) {
  // Report form state
  const [category, setCategory] = useState<PillarCategory>('cleanliness');
  const [municipality, setMunicipality] = useState<MunicipalityName>('الوادي');
  const [neighborhood, setNeighborhood] = useState('وسط المدينة');
  const [street, setStreet] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>(
    MUNICIPALITY_COORDS['الوادي']
  );
  const [imagePreview, setImagePreview] = useState<string | undefined>(undefined);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState<FieldRecord | null>(null);
  const [submittedToCloud, setSubmittedToCloud] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Track state
  const [trackInput, setTrackInput] = useState(initialTrackCode);
  const [trackedCode, setTrackedCode] = useState(initialTrackCode);
  const [trackCopied, setTrackCopied] = useState(false);
  const [cloudTrackedRecord, setCloudTrackedRecord] = useState<FieldRecord | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackedBeforeUrl, setTrackedBeforeUrl] = useState<string | null>(null);
  const [trackedAfterUrl, setTrackedAfterUrl] = useState<string | null>(null);
  const [loadingTrackedMedia, setLoadingTrackedMedia] = useState(false);

  useEffect(() => {
    if (initialTrackCode) {
      setTrackInput(initialTrackCode);
      setTrackedCode(initialTrackCode);
    }
  }, [initialTrackCode]);

  const localTrackedMatch = useMemo(() => {
    const clean = trackedCode.trim().toUpperCase();
    if (!clean) return null;
    return records.find((r) => r.code.toUpperCase() === clean) || null;
  }, [records, trackedCode]);

  // Query Firestore directly when tracking a report so cross-device lookup always works
  useEffect(() => {
    const clean = trackedCode.trim().toUpperCase();
    setCloudTrackedRecord(null);
    if (!clean || !cloudReadActive) {
      setTrackingLoading(false);
      return;
    }

    let cancelled = false;
    setTrackingLoading(true);
    void getFieldRecordByCodeFromCloud(clean)
      .then((found) => {
        if (!cancelled) setCloudTrackedRecord(found);
      })
      .finally(() => {
        if (!cancelled) setTrackingLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [trackedCode, cloudReadActive]);

  const trackedRecord = useMemo(() => {
    // Prefer the newer record between live onSnapshot (localTrackedMatch) and direct query (cloudTrackedRecord)
    if (localTrackedMatch && cloudTrackedRecord && localTrackedMatch.id === cloudTrackedRecord.id) {
      const liveTs = new Date(localTrackedMatch.updatedAt).getTime() || 0;
      const fetchedTs = new Date(cloudTrackedRecord.updatedAt).getTime() || 0;
      const base = liveTs >= fetchedTs ? localTrackedMatch : cloudTrackedRecord;
      return {
        ...base,
        ...(localTrackedMatch.beforeImage ? { beforeImage: localTrackedMatch.beforeImage } : {}),
        ...(localTrackedMatch.afterImage ? { afterImage: localTrackedMatch.afterImage } : {}),
      };
    }
    if (localTrackedMatch) return localTrackedMatch;
    return cloudTrackedRecord;
  }, [cloudTrackedRecord, localTrackedMatch]);

  // Fetch before & after intervention photos from Firestore /media subcollection
  useEffect(() => {
    setTrackedBeforeUrl(null);
    setTrackedAfterUrl(null);
    if (!trackedRecord || !cloudReadActive) {
      setLoadingTrackedMedia(false);
      return;
    }

    const needBefore = Boolean(trackedRecord.hasBeforeImage && !trackedRecord.beforeImage);
    const needAfter = Boolean(trackedRecord.hasAfterImage && !trackedRecord.afterImage);
    if (!needBefore && !needAfter) {
      setLoadingTrackedMedia(false);
      return;
    }

    let cancelled = false;
    setLoadingTrackedMedia(true);
    void Promise.all([
      needBefore ? getFieldMediaFromCloud(trackedRecord.id, 'before') : Promise.resolve(null),
      needAfter ? getFieldMediaFromCloud(trackedRecord.id, 'after') : Promise.resolve(null),
    ])
      .then(([beforeUrl, afterUrl]) => {
        if (cancelled) return;
        if (beforeUrl) setTrackedBeforeUrl(beforeUrl);
        if (afterUrl) setTrackedAfterUrl(afterUrl);
      })
      .finally(() => {
        if (!cancelled) setLoadingTrackedMedia(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    trackedRecord?.id,
    trackedRecord?.hasBeforeImage,
    trackedRecord?.hasAfterImage,
    trackedRecord?.beforeImage,
    trackedRecord?.afterImage,
    cloudReadActive,
  ]);

  const effectiveTrackedBefore = trackedRecord?.beforeImage || trackedBeforeUrl || undefined;
  const effectiveTrackedAfter = trackedRecord?.afterImage || trackedAfterUrl || undefined;

  const quickTrackSamples = useMemo(() => records.slice(0, 4), [records]);

  const municipalityNeighborhoods = useMemo(
    () => getNeighborhoodsForMunicipality(municipality),
    [municipality]
  );

  const handleMunicipalityChange = (next: MunicipalityName) => {
    setMunicipality(next);
    const nextHoods = getNeighborhoodsForMunicipality(next);
    setNeighborhood(nextHoods[0] || '');
    setCoords({
      lat: MUNICIPALITY_COORDS[next].lat,
      lng: MUNICIPALITY_COORDS[next].lng,
    });
  };

  const handleImagePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setCompressing(true);
    try {
      const compressed = await compressImageForCloud(file);
      setImagePreview(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر معالجة الصورة المرفقة.');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleCopy = async (text: string, which: 'confirm' | 'track') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
    }
    if (which === 'confirm') {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } else {
      setTrackCopied(true);
      window.setTimeout(() => setTrackCopied(false), 2000);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 3) {
      setFormError('يرجى كتابة وصف مختصر واضح للبلاغ (3 أحرف على الأقل).');
      return;
    }
    if (!municipalityNeighborhoods.includes(neighborhood)) {
      setFormError('يرجى اختيار حي تابع للبلدية المحددة من بلديات ولاية الوادي.');
      return;
    }

    const now = new Date().toISOString();
    const code = generateNextCode(records, category, municipality);
    const defaultTeam =
      category === 'cleanliness'
        ? `مصلحة النظافة — بلدية ${municipality}`
        : category === 'lighting'
          ? `فرقة الإنارة العمومية — بلدية ${municipality}`
          : `مصلحة المساحات الخضراء — بلدية ${municipality}`;

    const newRecord: FieldRecord = {
      id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code,
      category,
      title: title.trim(),
      municipality,
      neighborhood: neighborhood.trim(),
      street: street.trim() || `${neighborhood.trim()} — بلدية ${municipality}`,
      lat: coords.lat,
      lng: coords.lng,
      status: 'new',
      priority,
      assignedTeam: defaultTeam,
      reportedAt: now,
      updatedAt: now,
      notes: notes.trim() || 'بلاغ مرسل عبر بوابة المواطن والمراقب الميداني — رصد الوادي.',
      beforeImage: imagePreview,
      ...(category === 'cleanliness' && { cleanlinessType: 'نقطة سوداء' as const }),
      ...(category === 'lighting' && {
        lightingFaultType: 'مصباح تالف' as const,
        lightingAxis: 'الأحياء السكنية' as const,
        affectedPolesCount: 1,
      }),
      ...(category === 'afforestation' && {
        treeSpecies: 'أشجار ظل ونخيل',
        plantedCount: 1,
        survivingCount: 1,
        needsMaintenance: true,
        maintenanceReason: 'بلاغ صيانة أو سقي عبر بوابة المواطن',
      }),
    };

    setSubmitting(true);
    try {
      const result = await onSubmitReport(newRecord);
      setSubmittedToCloud(Boolean(result?.savedToCloud));
      setSubmittedRecord(newRecord);
      setTrackInput(code);
      setTrackedCode(code);
      // Reset fields for next report
      setTitle('');
      setNotes('');
      setStreet('');
      setImagePreview(undefined);
    } catch {
      setFormError('تعذر إرسال البلاغ حالياً. يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTrackedCode(trackInput.trim().toUpperCase());
  };

  return (
    <div className="no-print min-h-screen bg-[#FBF7EE] text-[#231A0E] flex flex-col pb-20 md:pb-8">
      {/* Top Heritage Header */}
      <header className="sticky top-0 z-30 bg-[#231A0E] text-white border-b border-[#D4AF37]/30">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ElOuedEmblem className="w-10 h-10 shrink-0" variant="dark" />
            <div className="min-w-0">
              <div className="font-display text-base sm:text-lg font-extrabold leading-none truncate">
                رصد الوادي
              </div>
              <div className="text-[11px] text-[#D4AF37] font-semibold mt-1 truncate">
                بوابة المواطن والمراقب الميداني — ولاية الوادي
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Desktop mode switcher */}
            <nav className="hidden md:flex items-center gap-1 bg-white/10 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => onSwitchMode('report')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  mode === 'report'
                    ? 'bg-[#D4AF37] text-[#231A0E]'
                    : 'text-amber-50/90 hover:text-white'
                }`}
              >
                <PlusCircle className="w-3.5 h-3.5" />
                تبليغ جديد
              </button>
              <button
                type="button"
                onClick={() => onSwitchMode('track')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  mode === 'track'
                    ? 'bg-[#D4AF37] text-[#231A0E]'
                    : 'text-amber-100/80 hover:text-white'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                تتبع بلاغي
              </button>
            </nav>

            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
              aria-label={isDark ? 'الوضع النهاري' : 'الوضع الليلي'}
              title={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#F0D06B]" />
              ) : (
                <Moon className="w-4 h-4 text-[#D4AF37]" />
              )}
            </button>
          </div>
        </div>
      </header>

      <OfflineIndicator />

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-5 sm:py-7 space-y-5">
        {mode === 'report' ? (
          submittedRecord ? (
            /* Confirmation Card with Unique Tracking Number */
            <div className="bg-white border border-[#E6D5A8] rounded-2xl shadow-lg p-6 sm:p-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#16A34A] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>

              <div className="space-y-1.5">
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#231A0E]">
                  تم استلام بلاغك بنجاح
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  احتفظ برقم التتبع التالي لمتابعة حالة المعالجة وتوجيهات الفرقة الميدانية ببلدية {submittedRecord.municipality}.
                </p>
                <p className="text-[11px] font-semibold text-[#9A7418]">
                  {submittedToCloud
                    ? 'تم حفظ البلاغ في قاعدة البيانات المركزية ويمكن تتبعه من أي جهاز.'
                    : 'تم حفظ البلاغ محلياً على هذا الجهاز لعدم توفر اتصال بقاعدة البيانات حالياً.'}
                </p>
              </div>

              <div className="inline-flex flex-col sm:flex-row items-center gap-3 bg-[#FDFBF5] border-2 border-dashed border-[#D4AF37] rounded-2xl px-6 py-4 mx-auto">
                <div>
                  <div className="text-[11px] font-semibold text-slate-500">رقم التتبع الخاص بك</div>
                  <div className="font-mono text-2xl sm:text-3xl font-extrabold text-[#231A0E] tracking-wider tabular-nums mt-0.5">
                    {submittedRecord.code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(submittedRecord.code, 'confirm')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#231A0E] hover:bg-[#3A2B16] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      تم النسخ
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[#D4AF37]" />
                      نسخ الرقم
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setTrackInput(submittedRecord.code);
                    setTrackedCode(submittedRecord.code);
                    setSubmittedRecord(null);
                    onSwitchMode('track');
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#B89628] text-[#231A0E] text-sm font-extrabold cursor-pointer"
                >
                  تتبع بلاغي الآن
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSubmittedRecord(null)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
                >
                  إرسال بلاغ آخر
                </button>
              </div>
            </div>
          ) : (
            /* New Report Form */
            <form
              onSubmit={handleSubmit}
              className="bg-white border border-[#E6D5A8] rounded-2xl shadow-sm overflow-hidden"
            >
              <div className="px-5 sm:px-6 py-4 bg-[#FDFBF5] border-b border-[#E6D5A8]">
                <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#231A0E]">
                  إرسال بلاغ ميداني جديد
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  {cloudMode || cloudReadActive
                    ? 'يُرسل البلاغ مباشرة إلى قاعدة البيانات المركزية لولاية الوادي ويصدر لك رقم تتبع فوري.'
                    : 'ساهم في تحسين خدمات بلدية الوادي وبلديات الولاية وسيصدر لك رقم تتبع فوري.'}
                </p>
              </div>

              <div className="p-5 sm:p-6 space-y-6">
                {formError && (
                  <div className="bg-red-50 border border-red-200 text-[#DC2626] rounded-xl px-4 py-3 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* 1. Category Icon Cards */}
                <div className="space-y-2.5">
                  <label className="block text-sm font-bold text-[#231A0E]">
                    1. اختر نوع البلاغ
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {CATEGORY_CARDS.map((card) => {
                      const Icon = card.icon;
                      const active = category === card.id;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => setCategory(card.id)}
                          className={`text-right p-4 rounded-xl border-2 transition-all cursor-pointer flex sm:flex-col items-center sm:items-start gap-3 ${
                            active
                              ? `${card.activeBorder} shadow-sm`
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div
                            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="font-display text-sm font-extrabold text-[#231A0E]">
                              {card.title}
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                              {card.subtitle}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Map Location Picker + GPS */}
                <div className="space-y-3">
                  <label className="block text-sm font-bold text-[#231A0E]">
                    2. حدد الموقع على الخريطة أو عبر GPS
                  </label>
                  <InteractiveMap
                    records={[]}
                    selectedMunicipality={municipality}
                    pickerMode
                    pickedCoords={coords}
                    onPickCoords={setCoords}
                    showLayerControls={false}
                    showGpsButton
                    heightClass="h-[260px] sm:h-[300px]"
                    compact
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        البلدية *
                      </label>
                      <select
                        value={municipality}
                        onChange={(e) =>
                          handleMunicipalityChange(e.target.value as MunicipalityName)
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
                      >
                        {MUNICIPALITIES.map((mun) => (
                          <option key={mun} value={mun}>
                            بلدية {mun}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        الحي / القطاع (بلدية {municipality}) *
                      </label>
                      <select
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
                        required
                      >
                        {municipalityNeighborhoods.map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        الشارع أو المعلم القريب
                      </label>
                      <input
                        type="text"
                        value={street}
                        onChange={(e) => setStreet(e.target.value)}
                        placeholder="مثال: قرب المسجد أو المدرسة"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
                      />
                    </div>
                  </div>
                </div>

                {/* 3. Details & Priority */}
                <div className="space-y-3">
                  <label className="block text-sm font-bold text-[#231A0E]">
                    3. وصف البلاغ ودرجة الاستعجال
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="وصف مختصر (مثال: تراكم نفايات أمام المدخل الرئيسي لحي الرمال)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
                    required
                  />
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="تفاصيل إضافية اختيارية تساعد الفرقة الميدانية على سرعة التدخل..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
                  />

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {(
                      [
                        { id: 'normal', label: 'عادي' },
                        { id: 'medium', label: 'متوسط' },
                        { id: 'urgent', label: 'عاجل' },
                      ] as const
                    ).map((p) => {
                      const active = priority === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setPriority(p.id)}
                          className={`py-2 px-3 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                            active
                              ? p.id === 'urgent'
                                ? 'bg-[#DC2626] text-white border-[#DC2626]'
                                : p.id === 'medium'
                                  ? 'bg-[#D97706] text-white border-[#D97706]'
                                  : 'bg-[#231A0E] text-white border-[#231A0E]'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Photo Upload (Camera + Compression) */}
                <div className="space-y-2.5">
                  <label className="block text-sm font-bold text-[#231A0E]">
                    4. إرفاق صورة (اختياري — تُضغط تلقائياً لتسريع الإرسال)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-[#D4AF37]/60 bg-[#FDFBF5] hover:bg-[#F3EFE3] text-xs font-bold text-[#231A0E] cursor-pointer transition-colors">
                      {compressing ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37]" />
                      ) : (
                        <Camera className="w-4 h-4 text-[#D4AF37]" />
                      )}
                      {compressing
                        ? 'جاري ضغط الصورة...'
                        : imagePreview
                          ? 'تغيير الصورة'
                          : 'التقاط صورة بالكاميرا أو اختيار ملف'}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => void handleImagePick(e)}
                      />
                    </label>

                    {imagePreview && (
                      <div className="relative">
                        <img
                          src={imagePreview}
                          alt="معاينة الصورة المرفقة"
                          className="w-20 h-16 object-cover rounded-lg border border-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => setImagePreview(undefined)}
                          className="absolute -top-2 -left-2 w-5 h-5 rounded-full bg-[#DC2626] text-white flex items-center justify-center cursor-pointer"
                          aria-label="إزالة الصورة"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Submit Button */}
                <div className="pt-3 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={submitting || compressing}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 rounded-xl bg-[#231A0E] hover:bg-[#3A2B16] text-white text-sm font-extrabold shadow-md cursor-pointer disabled:opacity-60 transition-colors"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37]" />
                    ) : (
                      <Send className="w-4 h-4 text-[#D4AF37]" />
                    )}
                    إرسال البلاغ وإصدار رقم التتبع
                  </button>
                </div>
              </div>
            </form>
          )
        ) : (
          /* Track Report View */
          <div className="space-y-5">
            <div className="bg-white border border-[#E6D5A8] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <div>
                <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#231A0E]">
                  تتبع حالة البلاغ
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  أدخل رقم التتبع الذي ظهر لك عند إرسال البلاغ لمعرفة آخر المستجدات.
                </p>
              </div>

              <form onSubmit={handleTrackSubmit} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={trackInput}
                    onChange={(e) => setTrackInput(e.target.value)}
                    placeholder="مثال: CLN-W39-01"
                    dir="ltr"
                    className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 bg-[#FDFBF5] focus:bg-white font-mono text-sm font-bold text-right focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
                  />
                </div>
                <button
                  type="submit"
                  className="px-6 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#B89628] text-[#231A0E] text-sm font-extrabold whitespace-nowrap cursor-pointer"
                >
                  بحث عن البلاغ
                </button>
              </form>

              {/* Quick sample buttons */}
              {quickTrackSamples.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11px] font-semibold text-slate-500">
                    بلاغات حديثة للتجربة:
                  </span>
                  {quickTrackSamples.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => {
                        setTrackInput(sample.code);
                        setTrackedCode(sample.code);
                      }}
                      className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] font-bold cursor-pointer transition-colors ${
                        trackedCode.toUpperCase() === sample.code.toUpperCase()
                          ? 'bg-[#231A0E] text-[#D4AF37] border-[#231A0E]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {sample.code}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {trackedCode && trackingLoading && !trackedRecord && (
              <div className="bg-white border border-[#E6D5A8] rounded-2xl p-6 text-center space-y-2">
                <Loader2 className="w-7 h-7 animate-spin text-[#D4AF37] mx-auto" />
                <div className="font-display text-sm font-bold text-[#231A0E]">
                  جاري البحث عن البلاغ "{trackedCode}" في قاعدة البيانات...
                </div>
              </div>
            )}

            {trackedCode && !trackingLoading && !trackedRecord && (
              <div className="bg-white border border-amber-200 rounded-2xl p-6 text-center space-y-2">
                <AlertCircle className="w-8 h-8 text-[#D97706] mx-auto" />
                <div className="font-display text-sm font-bold text-[#231A0E]">
                  لم يتم العثور على بلاغ بالرمز "{trackedCode}"
                </div>
                <p className="text-xs text-slate-500">
                  تحقق من كتابة الرمز بشكل صحيح أو جرّب أحد الأزرار السريعة أعلاه.
                </p>
              </div>
            )}

            {trackedRecord && (
              <div className="bg-white border border-[#E6D5A8] rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-[#231A0E] text-white px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#D4AF37]">
                        {trackedRecord.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopy(trackedRecord.code, 'track')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold cursor-pointer"
                      >
                        {trackCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                        {trackCopied ? 'تم النسخ' : 'نسخ'}
                      </button>
                    </div>
                    <h2 className="font-display text-base sm:text-lg font-bold mt-1">
                      {trackedRecord.title}
                    </h2>
                  </div>
                  <div className="bg-white/95 rounded-lg px-3 py-1.5">
                    <StatusText status={trackedRecord.status} />
                  </div>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  {/* Lifecycle Progress */}
                  <div className="bg-[#FDFBF5] border border-[#E6D5A8] rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#231A0E]">مسار معالجة البلاغ</span>
                      <SlaText
                        hours={getElapsedHours(trackedRecord.reportedAt)}
                        status={trackedRecord.status}
                        showMeter
                      />
                    </div>
                    <StatusProgressSteps status={trackedRecord.status} />
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                      <CategoryIconLabel category={trackedRecord.category} />
                      <span className="text-[#C8B280]">·</span>
                      <PriorityText priority={trackedRecord.priority} />
                      <span className="text-[#C8B280]">·</span>
                      <span className="text-slate-600 tabular-nums">
                        {CATEGORY_LABELS[trackedRecord.category]} ({PRIORITY_LABELS[trackedRecord.priority]})
                      </span>
                    </div>
                  </div>

                  {/* Info Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3 text-sm">
                      <div className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-white">
                        <MapPin className="w-4 h-4 text-[#D4AF37] mt-0.5 shrink-0" />
                        <div>
                          <div className="text-xs text-slate-500">الموقع</div>
                          <div className="font-bold text-[#231A0E] text-xs mt-0.5">
                            بلدية {trackedRecord.municipality} — {trackedRecord.neighborhood}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">{trackedRecord.street}</div>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-white">
                        <Users className="w-4 h-4 text-[#D4AF37] mt-0.5 shrink-0" />
                        <div>
                          <div className="text-xs text-slate-500">الفرقة المكلفة</div>
                          <div className="font-bold text-[#231A0E] text-xs mt-0.5">
                            {trackedRecord.assignedTeam}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-white">
                        <MessageSquareText className="w-4 h-4 text-[#D4AF37] mt-0.5 shrink-0" />
                        <div>
                          <div className="text-xs text-slate-500">الملاحظات والتحديثات الإدارية</div>
                          <p className="text-xs text-slate-700 leading-relaxed mt-0.5">
                            {trackedRecord.notes || 'لا توجد تحديثات إدارية إضافية حالياً.'}
                          </p>
                          <div className="text-[10px] text-slate-400 mt-1.5 tabular-nums">
                            آخر تحديث: {formatArabicDateTime(trackedRecord.updatedAt)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {loadingTrackedMedia ? (
                        <div className="w-full h-44 rounded-xl border border-slate-200 bg-[#FDFBF5] flex items-center justify-center gap-2 text-xs text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin text-[#D4AF37]" />
                          جاري تحميل صور البلاغ...
                        </div>
                      ) : effectiveTrackedAfter || trackedRecord.hasAfterImage ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <div className="text-[11px] font-bold text-slate-600">
                              صورة البلاغ (قبل التدخل)
                            </div>
                            <ResilientImage
                              src={effectiveTrackedBefore}
                              alt={`قبل التدخل — ${trackedRecord.title}`}
                              className="w-full h-40 rounded-xl border border-slate-200"
                              fallbackTitle="لا توجد صورة قبل التدخل"
                            />
                          </div>
                          <div className="space-y-1">
                            <div className="text-[11px] font-bold text-[#16A34A]">
                              صورة المكان (بعد العملية)
                            </div>
                            <ResilientImage
                              src={effectiveTrackedAfter}
                              alt={`بعد العملية — ${trackedRecord.title}`}
                              className="w-full h-40 rounded-xl border border-[#E6D5A8]"
                              fallbackTitle="تعذر عرض صورة ما بعد العملية"
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="text-[11px] font-bold text-slate-600">
                            صورة البلاغ (قبل التدخل)
                          </div>
                          <ResilientImage
                            src={effectiveTrackedBefore}
                            alt={trackedRecord.title}
                            className="w-full h-44 rounded-xl border border-slate-200"
                            fallbackTitle="لا توجد صورة مرفقة"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Single-record map */}
                  <InteractiveMap
                    records={[trackedRecord]}
                    selectedMunicipality={trackedRecord.municipality}
                    focusZoom={15}
                    showLayerControls={false}
                    showGpsButton={false}
                    enablePopupDetails={false}
                    heightClass="h-[240px]"
                    compact
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Fixed Bottom Navigation on Mobile */}
      <nav
        aria-label="التنقل السفلي"
        className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-[#231A0E] text-white border-t border-[#D4AF37]/40 grid grid-cols-2 h-16 shadow-2xl"
      >
        <button
          type="button"
          onClick={() => onSwitchMode('report')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
            mode === 'report' ? 'text-[#F0D06B]' : 'text-amber-100/75'
          }`}
        >
          <PlusCircle className="w-5 h-5" />
          <span>تبليغ جديد</span>
        </button>
        <button
          type="button"
          onClick={() => onSwitchMode('track')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
            mode === 'track' ? 'text-[#F0D06B]' : 'text-amber-100/75'
          }`}
        >
          <ClipboardCheck className="w-5 h-5" />
          <span>تتبع بلاغي</span>
        </button>
      </nav>

      {/* Prominent floating direct install card */}
      <PWAInstallButton variant="floating" />
    </div>
  );
}
