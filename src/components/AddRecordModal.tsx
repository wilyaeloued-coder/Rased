import { useState, type FormEvent, type ChangeEvent } from 'react';
import { X, Upload, MapPin, Loader2 } from 'lucide-react';
import {
  getNeighborhoodsForMunicipality,
  MUNICIPALITIES,
  MUNICIPALITY_COORDS,
  type CleanlinessType,
  type FieldRecord,
  type LightingAxis,
  type LightingFaultType,
  type MunicipalityName,
  type PillarCategory,
  type PriorityLevel,
  type RecordStatus,
} from '../types/rasd';
import { generateNextCode } from '../utils/formatters';
import { compressImageForCloud } from '../utils/image';
import { InteractiveMap } from './InteractiveMap';

interface AddRecordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (record: FieldRecord) => void;
  existingRecords: FieldRecord[];
  defaultCategory?: PillarCategory;
  defaultMunicipality?: 'الكل' | MunicipalityName;
  cloudMode?: boolean;
}

export function AddRecordModal({
  isOpen,
  onClose,
  onAdd,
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
  const [status, setStatus] = useState<RecordStatus>('new');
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
  const [showMapPicker, setShowMapPicker] = useState<boolean>(false);
  const [imageData, setImageData] = useState<string | undefined>(undefined);
  const [compressing, setCompressing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  if (!isOpen) return null;

  const municipalityNeighborhoods = getNeighborhoodsForMunicipality(municipality);

  const handleMunicipalityChange = (val: MunicipalityName) => {
    setMunicipality(val);
    const nextHoods = getNeighborhoodsForMunicipality(val);
    setNeighborhood(nextHoods[0] || '');
    setLat(MUNICIPALITY_COORDS[val].lat);
    setLng(MUNICIPALITY_COORDS[val].lng);
    setAssignedTeam(`وحدة التدخل الميداني — بلدية ${val}`);
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setCompressing(true);
    try {
      const compressed = await compressImageForCloud(file);
      setImageData(compressed);
    } catch {
      setErrorMsg('تعذر ضغط أو قراءة الصورة المختارة. يرجى اختيار صورة صالحة.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      setErrorMsg('يرجى إدخال عنوان واضح للبلاغ (3 أحرف على الأقل).');
      return;
    }
    if (!municipalityNeighborhoods.includes(neighborhood)) {
      setErrorMsg('يرجى اختيار حي تابع للبلدية المحددة من بلديات ولاية الوادي.');
      return;
    }
    if (category === 'afforestation' && Number(survivingCount) > Number(plantedCount)) {
      setErrorMsg('عدد الأشجار الناجية لا يمكن أن يتجاوز العدد المغروس.');
      return;
    }

    const now = new Date().toISOString();
    const newRecord: FieldRecord = {
      id: `rec-${Date.now()}`,
      code: generateNextCode(existingRecords, category, municipality),
      category,
      title: title.trim(),
      municipality,
      neighborhood: neighborhood.trim(),
      street: street.trim() || `${neighborhood.trim()} — بلدية ${municipality}`,
      lat: Number(lat) || MUNICIPALITY_COORDS[municipality].lat,
      lng: Number(lng) || MUNICIPALITY_COORDS[municipality].lng,
      status,
      priority,
      assignedTeam: assignedTeam.trim() || 'الفرقة البلدية المختصة',
      reportedAt: now,
      updatedAt: now,
      notes: notes.trim() || 'بلاغ ميداني مسجل عبر منظومة رصد الوادي.',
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

    onAdd(newRecord);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="إضافة بلاغ أو رصد ميداني"
    >
      <div
        className="absolute inset-0 bg-[#110D07]/60 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div className="relative w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#231A0E] text-white px-6 py-4 flex items-center justify-between shrink-0">
          <div>
            <h2 className="font-display text-lg font-bold">إضافة بلاغ / رصد ميداني جديد</h2>
            <p className="text-xs text-amber-100/80 mt-0.5">
              {cloudMode
                ? 'يُحفظ السجل فورياً في قاعدة البيانات السحابية ويُوثَّق في سجل التدقيق الرسمي'
                : 'يُحفظ السجل محلياً ويظهر فوراً على لوحة القيادة والخريطة الميدانية'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-amber-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-[#DC2626] text-xs font-semibold px-3.5 py-2.5 rounded-lg">
              {errorMsg}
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
                      ? 'bg-[#2A1F10] text-white border-[#2A1F10]'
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
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 focus:border-[#D4AF37]"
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
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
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
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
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
              الشارع أو المعلم القريب
            </label>
            <input
              type="text"
              value={street}
              onChange={(e) => setStreet(e.target.value)}
              placeholder="مثال: مقابل المدرسة الابتدائية أو المسجد"
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
            />
          </div>

          {/* Pillar-specific fields */}
          {category === 'cleanliness' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl">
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl">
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
            <div className="space-y-3 p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl">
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
                onChange={(e) => setStatus(e.target.value as RecordStatus)}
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

          {/* Coordinates with optional map picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                الإحداثيات الجغرافية
              </label>
              <button
                type="button"
                onClick={() => setShowMapPicker((p) => !p)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#9A7418] hover:text-[#2A1F10] cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                {showMapPicker ? 'إخفاء الخريطة' : 'التحديد بالنقر على الخريطة'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                step="0.00001"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                dir="ltr"
                placeholder="خط العرض (Lat)"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs tabular-nums"
              />
              <input
                type="number"
                step="0.00001"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                dir="ltr"
                placeholder="خط الطول (Lng)"
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs tabular-nums"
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
              ملاحظات وتفاصيل إضافية
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="اكتب أي تفاصيل ميدانية أو توصيات لفرقة التدخل..."
              className="w-full px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
              {compressing ? (
                <Loader2 className="w-4 h-4 text-[#D4AF37] animate-spin" />
              ) : (
                <Upload className="w-4 h-4 text-[#D4AF37]" />
              )}
              {compressing
                ? 'جارٍ ضغط الصورة...'
                : imageData
                  ? 'تم إرفاق وضغط الصورة (تغيير)'
                  : 'إرفاق صورة ميدانية (ضغط تلقائي)'}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => void handleImageUpload(e)}
              />
            </label>
            {imageData && (
              <img
                src={imageData}
                alt="معاينة الصورة المرفقة"
                className="w-12 h-9 object-cover rounded border border-slate-200"
              />
            )}
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-[#2A1F10] hover:bg-[#3A2B16] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              حفظ الرصد الميداني
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
