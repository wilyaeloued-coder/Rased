import { useEffect, useMemo, useState } from 'react';
import { Plus, MapPin, Filter, RotateCcw } from 'lucide-react';
import {
  MUNICIPALITIES,
  STATUS_LABELS,
  type FieldRecord,
  type MapColorMode,
  type MunicipalityName,
  type PillarCategory,
  type RecordStatus,
} from '../types/rasd';
import { InteractiveMap } from './InteractiveMap';
import { getElapsedHours } from '../utils/formatters';
import { CategoryIconLabel, SlaText, StatusText } from './StatusIndicator';

interface FullMapViewProps {
  records: FieldRecord[];
  selectedMunicipality: 'الكل' | MunicipalityName;
  onSelectRecord: (record: FieldRecord) => void;
  onOpenAddModal: () => void;
  presentationMode: boolean;
}

export function FullMapView({
  records,
  selectedMunicipality,
  onSelectRecord,
  onOpenAddModal,
  presentationMode,
}: FullMapViewProps) {
  const [layers, setLayers] = useState<Record<PillarCategory, boolean>>({
    cleanliness: true,
    lighting: true,
    afforestation: true,
  });
  const [statusFilter, setStatusFilter] = useState<'الكل' | RecordStatus>('الكل');
  const [mapMunicipality, setMapMunicipality] = useState<'الكل' | MunicipalityName>(
    selectedMunicipality
  );
  const [colorMode, setColorMode] = useState<MapColorMode>('category');

  useEffect(() => {
    setMapMunicipality(selectedMunicipality);
  }, [selectedMunicipality]);

  const handleToggleLayer = (cat: PillarCategory) => {
    setLayers((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const selectedCategoryDropdown: 'all' | PillarCategory | 'custom' = useMemo(() => {
    const activeCount = [layers.cleanliness, layers.lighting, layers.afforestation].filter(
      Boolean
    ).length;
    if (activeCount === 3) return 'all';
    if (activeCount === 1) {
      if (layers.cleanliness) return 'cleanliness';
      if (layers.lighting) return 'lighting';
      if (layers.afforestation) return 'afforestation';
    }
    return 'custom';
  }, [layers]);

  const handleCategorySelect = (val: string) => {
    if (val === 'all') {
      setLayers({ cleanliness: true, lighting: true, afforestation: true });
    } else if (val === 'cleanliness' || val === 'lighting' || val === 'afforestation') {
      setLayers({
        cleanliness: val === 'cleanliness',
        lighting: val === 'lighting',
        afforestation: val === 'afforestation',
      });
    }
  };

  // Filtered by status + municipality (passed to InteractiveMap so its category layer badges stay accurate)
  const mapScopedRecords = useMemo(() => {
    return records.filter((r) => {
      if (statusFilter !== 'الكل' && r.status !== statusFilter) return false;
      if (mapMunicipality !== 'الكل' && r.municipality !== mapMunicipality) return false;
      return true;
    });
  }, [records, statusFilter, mapMunicipality]);

  const visibleRecords = useMemo(
    () => mapScopedRecords.filter((r) => layers[r.category]),
    [mapScopedRecords, layers]
  );

  const hasLocalMapFilters =
    statusFilter !== 'الكل' ||
    mapMunicipality !== selectedMunicipality ||
    selectedCategoryDropdown !== 'all';

  const handleResetMapFilters = () => {
    setLayers({ cleanliness: true, lighting: true, afforestation: true });
    setStatusFilter('الكل');
    setMapMunicipality(selectedMunicipality);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#006233]">
              الخريطة الميدانية الشاملة
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              معروض حالياً {visibleRecords.length} مؤشر جغرافي من أصل {records.length} · انقر على أي نقطة لعرض البطاقة المصورة أو فتح التفاصيل
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#006233] hover:bg-[#00391D] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            إضافة موقع على الخريطة
          </button>
        </div>

        {/* Dedicated Map Filters: Category, Status, Municipality */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <Filter className="w-3.5 h-3.5 text-[#006233]" />
            تصفية الخريطة:
          </span>

          <select
            value={selectedCategoryDropdown}
            onChange={(e) => handleCategorySelect(e.target.value)}
            aria-label="تصفية الخريطة حسب التصنيف"
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#006233]/40 cursor-pointer"
          >
            <option value="all">كل التصنيفات</option>
            <option value="cleanliness">النظافة ورفع النفايات</option>
            <option value="lighting">الإنارة العمومية</option>
            <option value="afforestation">التشجير والمساحات</option>
            {selectedCategoryDropdown === 'custom' && (
              <option value="custom" disabled>
                طبقات مخصصة
              </option>
            )}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'الكل' | RecordStatus)}
            aria-label="تصفية الخريطة حسب الحالة"
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#006233]/40 cursor-pointer"
          >
            <option value="الكل">كل الحالات</option>
            <option value="new">{STATUS_LABELS.new}</option>
            <option value="in_progress">{STATUS_LABELS.in_progress}</option>
            <option value="completed">{STATUS_LABELS.completed}</option>
            <option value="pending_review">{STATUS_LABELS.pending_review}</option>
          </select>

          <select
            value={mapMunicipality}
            onChange={(e) =>
              setMapMunicipality(e.target.value as 'الكل' | MunicipalityName)
            }
            aria-label="تصفية الخريطة حسب البلدية"
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#004B27] focus:outline-none focus:ring-2 focus:ring-[#006233]/40 cursor-pointer"
          >
            <option value="الكل">جميع بلديات الولاية (22)</option>
            {MUNICIPALITIES.map((mun) => (
              <option key={mun} value={mun}>
                بلدية {mun}
              </option>
            ))}
          </select>

          {hasLocalMapFilters && (
            <button
              type="button"
              onClick={handleResetMapFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-[#DC2626] hover:bg-red-50 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              إعادة ضبط الخريطة
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Main Map Area */}
        <div className="xl:col-span-9">
          <InteractiveMap
            records={mapScopedRecords}
            selectedMunicipality={mapMunicipality}
            onSelectRecord={onSelectRecord}
            activeLayers={layers}
            onToggleLayer={handleToggleLayer}
            colorMode={colorMode}
            onChangeColorMode={setColorMode}
            showColorToggle
            showLegend
            showGpsButton
            enablePopupDetails
            heightClass={presentationMode ? 'h-[72vh] min-h-[540px]' : 'h-[64vh] min-h-[480px]'}
          />
        </div>

        {/* Synchronized Side List */}
        <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden max-h-[64vh] min-h-[480px]">
          <div className="px-4 py-3 border-b border-slate-200 bg-[#F4F7F5] flex items-center justify-between">
            <span className="font-display text-sm font-bold text-[#006233]">
              النقاط الظاهرة
            </span>
            <span className="text-xs font-bold text-slate-500 tabular-nums">
              {visibleRecords.length}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {visibleRecords.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                لا توجد نقاط مطابقة لفلاتر الخريطة الحالية.
              </div>
            ) : (
              visibleRecords.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => onSelectRecord(rec)}
                  className="w-full text-right p-3.5 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <CategoryIconLabel category={rec.category} />
                    <StatusText status={rec.status} />
                  </div>
                  <div className="text-xs font-bold text-slate-900 leading-snug mb-1">
                    {rec.title}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 shrink-0" />
                      بلدية {rec.municipality} · {rec.neighborhood}
                    </span>
                    <SlaText hours={getElapsedHours(rec.reportedAt)} status={rec.status} />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
