import { useState } from 'react';
import { Plus, MapPin } from 'lucide-react';
import type {
  FieldRecord,
  MapColorMode,
  MunicipalityName,
  PillarCategory,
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
  const [colorMode, setColorMode] = useState<MapColorMode>('category');

  const handleToggleLayer = (cat: PillarCategory) => {
    setLayers((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const visibleRecords = records.filter((r) => layers[r.category]);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Main Map Area */}
        <div className="xl:col-span-9">
          <InteractiveMap
            records={records}
            selectedMunicipality={selectedMunicipality}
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
                فعّل إحدى الطبقات من أعلى الخريطة لعرض النقاط الميدانية.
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
                      {rec.neighborhood}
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
