import { useState, type FormEvent, type ChangeEvent } from 'react';
import { X, Upload, MapPin, Loader2, ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  getNeighborhoodsForMunicipality,
  MUNICIPALITIES,
  MUNICIPALITY_COORDS,
  REJECTION_REASON_TITLES,
  type CleanlinessType,
  type FieldRecord,
  type LightingAxis,
  type LightingFaultType,
  type MunicipalityName,
  type PillarCategory,
  type PriorityLevel,
  type RecordStatus,
  type RejectedAttemptRecord,
} from '../types/rasd';
import { generateNextCode } from '../utils/formatters';
import { compressImageForCloud } from '../utils/image';
import { validateImageFileRules } from '../utils/moderation';
import { moderateAndVerifySubmission } from '../services/moderationService';
import { InteractiveMap } from './InteractiveMap';

interface AddRecordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (record: FieldRecord) => Promise<unknown> | void;
  onLogRejection?: (attempt: RejectedAttemptRecord) => Promise<void> | void;
  existingRecords: FieldRecord[];
  defaultCategory?: PillarCategory;
  defaultMunicipality?: 'الكل' | MunicipalityName;
  cloudMode?: boolean;
}

export function AddRecordModal({
  isOpen,
  onClose,
  onAdd,
  onLogRejection,
  existingRecords,
  defaultCategory = 'cleanliness',
  defaultMunicipality = 'الوادي',
  cloudMode = false,
}: AddRecordModalProps) {
  const initMun: MunicipalityName =
    defaultMunicipality === 'الكل' ? 'الوادي' : defaultMunicipality;

  const [category, setCategory] = useState<PillarCategory>(defaultCategory);
  const [municipality, setMunicipality] = useState<MunicipalityName>(initMun);
  const [neighborhood, setNeighborhood] = useState<string>(
    () => getNeighborhoodsForMunicipality(initMun)[0] || 'وسط المدينة'
  );
  const [street, setStreet] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [status, setStatus] = useState<Exclude<RecordStatus, 'pending_review'>>('new');
  const [priority, setPriority] = useState<PriorityLevel>('medium');
  const [assignedTeam, setAssignedTeam] = useState<string>(
    `وحدة التدخل الميداني — بلدية ${initMun}`
  );
  const [notes, setNotes] = useState<string>('');

  // Pillar-specific
  const [cleanlinessType, setCleanlinessType] = useState<CleanlinessType>('نقطة سوداء');
  const [lightingFaultType, setLightingFaultType] = useState<LightingFaultType>('مصباح تالف');
  const [lightingAxis, setLightingAxis] = useState<LightingAxis>('المحاور الكبرى');
  const [affectedPolesCount, setAffectedPolesCount] = useState<number>(4);
  const [treeSpecies, setTreeSpecies] = useState<string>('نخيل التمر وأشجار الفيكس');
  const [plantedCount, setPlantedCount] = useState<number>(100);
  const [survivingCount, setSurvivingCount] = useState<number>(92);
  const [lastIrrigationDate, setLastIrrigationDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [needsMaintenance, setNeedsMaintenance] = useState<boolean>(false);
  const [maintenanceReason, setMaintenanceReason] = useState<string>('');

  // Coordinates & photo
  const [lat, setLat] = useState<number>(MUNICIPALITY_COORDS[initMun].lat);
  const [lng, setLng] = useState<number>(MUNICIPALITY_COORDS[initMun].lng);
  const [locationConfirmed, setLocationConfirmed] = useState<boolean>(false);
  const [showMapPicker, setShowMapPicker] = useState<boolean>(true);
  const [imageData, setImageData] = useState<string | undefined>(undefined);
  const [compressing, setCompressing] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  if (!isOpen) return null;

  const municipalityNeighborhoods = getNeighborhoodsForMunicipality(municipality);

  const handleMunicipalityChange = (val: MunicipalityName) => {
    setMunicipality(val);
    const nextHoods = getNeighborhoodsForMunicipality(val);
    setNeighborhood(nextHoods[0] || '');
    setLat(MUNICIPALITY_COORDS[val].lat);
    setLng(MUNICIPALITY_COORDS[val].lng);
    setLocationConfirmed(false);
    setAssignedTeam(`وحدة التدخل الميداني — بلدية ${val}`);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setCompressing(true);
    try {
      const ruleCheck = await validateImageFileRules(file);
      if (!ruleCheck.valid) {
        const rCode = ruleCheck.reasonCode || 'invalid_image_format';
        setErrorMsg(
          ruleCheck.message || 'صيغة أو مواصفات الصورة غير مطابقة لشروط المنصة.'
        );
        if (onLogRejection) {
          await onLogRejection({
            id: `rej_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            reasonCode: rCode,
            reasonLabel: REJECTION_REASON_TITLES[rCode],
            category,
            municipality,
            neighborhood,
            source: 'admin',
            hadImage: true,
            visibility: 'wilaya',
            createdAt: new Date().toISOString(),
          });
        }
        return;
      }

      const compressed = await compressImageForCloud(file);
      setImageData(compressed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر ضغط أو قراءة الصورة المختارة. يرجى اختيار صورة صالحة.'
      );
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || compressing) return;
    setErrorMsg('');

    if (category === 'afforestation' && Number(survivingCount) > Number(plantedCount)) {
      setErrorMsg('عدد الأشجار الناجية لا يمكن أن يتجاوز العدد المغروس.');
      return;
    }

    setSubmitting(true);
    try {
      const moderation = await moderateAndVerifySubmission({
        input: {
          category,
          title,
          notes,
          municipality,
          neighborhood,
          street,
          lat,
          lng,
          locationConfirmed,
        },
        imageDataUrl: imageData,
        source: 'admin',
        skipVisionCheck: !imageData,
        onRecordRejected: onLogRejection,
      });

      if (!moderation.allowed) {
        // Keep all form fields & attachments intact so the operator can easily correct them
        setErrorMsg(
          moderation.rejection?.message || 'تعذر قبول البلاغ وفق قواعد الجودة والتحقق.'
        );
        return;
      }

      const effectiveStatus: RecordStatus =
        moderation.assignedStatus === 'pending_review' ? 'pending_review' : status;

      const now = new Date().toISOString();
      const newRecord: FieldRecord = {
        id: `rec-${Date.now()}`,
        code: generateNextCode(existingRecords, category, municipality),
        category,
        title: title.trim(),
        municipality,
        neighborhood: neighborhood.trim(),
        street: street.trim(),
        lat: Number(lat) || MUNICIPALITY_COORDS[municipality].lat,
        lng: Number(lng) || MUNICIPALITY_COORDS[municipality].lng,
        status: effectiveStatus,
        priority,
        assignedTeam: assignedTeam.trim() || 'الفرقة البلدية المختصة',
        reportedAt: now,
        updatedAt: now,
        notes:
          effectiveStatus === 'pending_review'
            ? `${notes.trim() || 'بلاغ ميداني مسجل عبر منظومة رصد الوادي.'}\n[تنبيه آلي]: بانتظار المراجعة الأولية لعدم توفر الفحص الآلي للصورة.`
            : notes.trim() || 'بلاغ ميداني مسجل عبر منظومة رصد الوادي.',
        beforeImage: imageData,
        ...(category === 'cleanliness' && { cleanlinessType }),
        ...(category === 'lighting' && {
          lightingFaultType,
          lightingAxis,
          affectedPolesCount: Number(affectedPolesCount) || 1,
        }),
        ...(category === 'afforestation' && {
          treeSpecies: treeSpecies.trim() || 'نخيل وأشجار ظل',
          plantedCount: Math.max(1, Number(plantedCount) || 1),
          survivingCount: Math.min(
            Math.max(0, Number(survivingCount) || 0),
            Math.max(1, Number(plantedCount) || 1)
          ),
          lastIrrigationDate,
          needsMaintenance,
          maintenanceReason: needsMaintenance ? maintenanceReason.trim() : undefined,
        }),
      };

      await onAdd(newRecord);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="إضافة بلاغ أو رصد ميداني"
    >
      <div
        className="absolute inset-0 bg-[#06130C]/60 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div className="relative w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#004B27] text-white px-6 py-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold">إضافة بلاغ / رصد ميداني جديد</h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {cloudMode
                ? 'يُحفظ السجل فورياً في قاعدة البيانات السحابية ويُوثَّق في سجل التدقيق الرسمي'
                : 'يُحفظ السجل محلياً ويظهر فوراً على لوحة القيادة والخريطة الميدانية'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          <div className="bg-[#EDF2EF] border border-[#D7E2DC] rounded-xl px-3.5 py-2.5 text-[11px] text-[#004B27] flex items-center gap-2 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[#006233] shrink-0" />
            <span>
              تخضع البلاغات الميدانية لفحص الصرامة والجودة (النظافة، الإنارة، التشجير فقط) مع تحديد الشارع والموقع الجغرافي بدقة.
            </span>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-[#DC2626] text-xs font-bold px-3.5 py-2.5 rounded-lg flex items-start gap-2 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Category segmented selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              المحور / القطاع
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: 'cleanliness', label: 'النظافة والنفايات' },
                  { key: 'lighting', label: 'الإنارة العمومية' },
                  { key: 'afforestation', label: 'التشجير والمساحات' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setCategory(cat.key)}
                  className={`py-2 px-3 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    category === cat.key
                      ? 'bg-[#006233] text-white border-[#006233]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              عنوان الرصد أو البلاغ *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: تراكم مخلفات بناء قرب محور الدوران الغربي"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/50 focus:border-[#006233]"
              required
            />
          </div>

          {/* Municipality / Neighborhood / Street */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                البلدية
              </label>
              <select
                value={municipality}
                onChange={(e) => handleMunicipalityChange(e.target.value as MunicipalityName)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
              >
                {MUNICIPALITIES.map((m) => (
                  <option key={m} value={m}>
                    بلدية {m}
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
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
                required
              >
                {municipalityNeighborhoods.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              الشارع أو المعلم القريب *
            </label>
            <input
              type="text"
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              placeholder="مثال: مقابل المدرسة الابتدائية أو المسجد"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
              required
            />
          </div>

          {/* Pillar-specific fields */}
          {category === 'cleanliness' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-[#F4F7F5] border border-slate-200 rounded-xl">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  نوع النقطة
                </label>
                <select
                  value={cleanlinessType}
                  onChange={(e) => setCleanlinessType(e.target.value as CleanlinessType)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="نقطة سوداء">نقطة سوداء</option>
                  <option value="مخلفات بناء">مخلفات بناء</option>
                  <option value="حاوية ممتلئة">حاوية ممتلئة</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  الجهة المكلفة بالرفع
                </label>
                <input
                  type="text"
                  value={assignedTeam}
                  onChange={(e) => setAssignedTeam(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                />
              </div>
            </div>
          )}

          {category === 'lighting' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-[#F4F7F5] border border-slate-200 rounded-xl">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  نوع العطب
                </label>
                <select
                  value={lightingFaultType}
                  onChange={(e) => setLightingFaultType(e.target.value as LightingFaultType)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="مصباح تالف">مصباح تالف</option>
                  <option value="كابل مقطوع">كابل مقطوع</option>
                  <option value="خزانة تحكم">خزانة تحكم</option>
                  <option value="تخريب">تخريب</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  المحور
                </label>
                <select
                  value={lightingAxis}
                  onChange={(e) => setLightingAxis(e.target.value as LightingAxis)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="المحاور الكبرى">المحاور الكبرى</option>
                  <option value="الأحياء السكنية">الأحياء السكنية</option>
                  <option value="محيط المؤسسات">محيط المؤسسات</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  عدد الأعمدة المتأثرة
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={affectedPolesCount}
                  onChange={(e) => setAffectedPolesCount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white tabular-nums"
                />
              </div>
            </div>
          )}

          {category === 'afforestation' && (
            <div className="space-y-3 p-3.5 bg-[#F4F7F5] border border-slate-200 rounded-xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    نوع الأشجار
                  </label>
                  <input
                    type="text"
                    value={treeSpecies}
                    onChange={(e) => setTreeSpecies(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    تاريخ آخر سقي
                  </label>
                  <input
                    type="date"
                    value={lastIrrigationDate}
                    onChange={(e) => setLastIrrigationDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    العدد المغروس
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={plantedCount}
                    onChange={(e) => setPlantedCount(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    العدد الناجي
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={survivingCount}
                    onChange={(e) => setSurvivingCount(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white tabular-nums"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={needsMaintenance}
                  onChange={(e) => setNeedsMaintenance(e.target.checked)}
                  className="rounded border-slate-300 text-[#D97706] focus:ring-[#D97706]"
                />
                الموقع يحتاج إلى تنبيه سقي أو إزالة رمال عاجلة
              </label>
              {needsMaintenance && (
                <input
                  type="text"
                  value={maintenanceReason}
                  onChange={(e) => setMaintenanceReason(e.target.value)}
                  placeholder="سبب التنبيه (مثال: تعطل شبكة التقطير أو تراكم رمال)"
                  className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-xs"
                />
              )}
            </div>
          )}

          {/* Priority, Status, Assigned Team */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                درجة الأولوية / الخطورة
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="urgent">عاجل</option>
                <option value="medium">متوسط</option>
                <option value="normal">عادي</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                الحالة الأولية
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as Exclude<RecordStatus, 'pending_review'>)
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="new">جديد</option>
                <option value="in_progress">قيد المعالجة</option>
                <option value="completed">مكتمل</option>
              </select>
            </div>
          </div>

          {category !== 'cleanliness' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                الجهة المكلفة بالتدخل
              </label>
              <input
                type="text"
                value={assignedTeam}
                onChange={(e) => setAssignedTeam(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          )}

          {/* Coordinates with map picker & mandatory confirmation */}
          <div className="space-y-2 p-3.5 rounded-xl border border-slate-200 bg-[#F4F7F5]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-700">
                  الإحداثيات الجغرافية الدقيقة *
                </label>
                {locationConfirmed ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#16A34A]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    مؤكدة
                  </span>
                ) : (
                  <span className="text-[11px] font-bold text-[#D97706]">
                    بانتظار التأكيد على الخريطة أو GPS
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {!locationConfirmed && (
                  <button
                    type="button"
                    onClick={() => setLocationConfirmed(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-slate-300 hover:border-[#006233] text-[11px] font-bold text-[#004B27] cursor-pointer"
                  >
                    اعتماد إحداثيات {municipality}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowMapPicker((p) => !p)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#006233] hover:text-[#004B27] cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {showMapPicker ? 'إخفاء الخريطة' : 'تحديد على الخريطة'}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                step="0.00001"
                value={lat}
                onChange={(e) => {
                  setLat(Number(e.target.value));
                  setLocationConfirmed(true);
                }}
                dir="ltr"
                placeholder="خط العرض (Lat)"
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
              />
              <input
                type="number"
                step="0.00001"
                value={lng}
                onChange={(e) => {
                  setLng(Number(e.target.value));
                  setLocationConfirmed(true);
                }}
                dir="ltr"
                placeholder="خط الطول (Lng)"
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
              />
            </div>
            {showMapPicker && (
              <div className="mt-2">
                <InteractiveMap
                  records={[]}
                  selectedMunicipality={municipality}
                  pickerMode
                  pickedCoords={{ lat, lng }}
                  onPickCoords={(c) => {
                    setLat(c.lat);
                    setLng(c.lng);
                    setLocationConfirmed(true);
                  }}
                  showLayerControls={false}
                  showGpsButton
                  heightClass="h-52"
                  compact
                />
              </div>
            )}
          </div>

          {/* Notes & Image Upload */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              الوصف والملاحظات الميدانية *
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="صف المشكلة الميدانية بدقة (تراكم نفايات، أعمدة معطلة، أو حاجة للتشجير والسقي)..."
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/50"
            />
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-dashed border-[#006233]/60 bg-[#EDF2EF] hover:bg-[#D7E2DC] text-xs font-bold text-[#004B27] cursor-pointer">
                {compressing ? (
                  <Loader2 className="w-4 h-4 text-[#006233] animate-spin" />
                ) : (
                  <Upload className="w-4 h-4 text-[#006233]" />
                )}
                {compressing
                  ? 'جارٍ فحص وضغط الصورة...'
                  : imageData
                    ? 'تم فحص وضغط الصورة (تغيير)'
                    : 'إرفاق صورة ميدانية (JPG / PNG / WEBP)'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  disabled={compressing || submitting}
                  className="hidden"
                  onChange={(e) => void handleImageUpload(e)}
                />
              </label>
              {imageData && (
                <div className="relative">
                  <img
                    src={imageData}
                    alt="معاينة الصورة المرفقة"
                    className="w-14 h-10 object-cover rounded border border-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => setImageData(undefined)}
                    className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-[#DC2626] text-white flex items-center justify-center cursor-pointer"
                    aria-label="إزالة الصورة"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              يتم فحص الصور المرفقة للتحقق من صلتها بالميدان. في حال تعذر الفحص الآلي، يدخل السجل بحالة "بانتظار المراجعة الأولية".
            </p>
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting || compressing}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#006233] hover:bg-[#00391D] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {submitting ? 'جاري التحقق والحفظ...' : 'حفظ الرصد الميداني'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
