import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Layers,
  LocateFixed,
  Map as MapIcon,
  Globe,
  MapPin,
} from 'lucide-react';
import type { FieldRecord, MunicipalityName, PillarCategory } from '../types/rasd';
import { MUNICIPALITIES, MUNICIPALITY_COORDS } from '../types/rasd';
import { getCategoryColor, getElapsedHours } from '../utils/formatters';

type FreeBaseLayerId = 'osm' | 'satellite';

const BASE_LAYER_STORAGE_KEY = 'rasd_free_map_layer_v2';

const FREE_TILE_CONFIG: Record<
  FreeBaseLayerId,
  { url: string; subdomains?: string; maxZoom: number; label: string }
> = {
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    subdomains: 'abc',
    maxZoom: 19,
    label: 'OpenStreetMap',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 18,
    label: 'قمر صناعي',
  },
};

const PROVINCE_CENTER = { lat: 33.44, lng: 6.62, zoom: 9 };

interface InteractiveMapProps {
  records: FieldRecord[];
  selectedMunicipality: 'الكل' | MunicipalityName;
  onSelectRecord?: (record: FieldRecord) => void;
  heightClass?: string;
  showLayerControls?: boolean;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  activeLayers?: Record<PillarCategory, boolean>;
  onToggleLayer?: (layer: PillarCategory) => void;
  compact?: boolean;
  allowProviderSwitch?: boolean;
}

export function InteractiveMap({
  records,
  selectedMunicipality,
  onSelectRecord,
  heightClass = 'h-[420px]',
  showLayerControls = true,
  pickerMode = false,
  pickedCoords = null,
  onPickCoords,
  activeLayers,
  onToggleLayer,
  compact = false,
  allowProviderSwitch = true,
}: InteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const hubsLayerRef = useRef<L.LayerGroup | null>(null);
  const pickerMarkerRef = useRef<L.Marker | null>(null);

  const [baseLayer, setBaseLayer] = useState<FreeBaseLayerId>(() => {
    try {
      const saved = localStorage.getItem(BASE_LAYER_STORAGE_KEY);
      return saved === 'satellite' ? 'satellite' : 'osm';
    } catch {
      return 'osm';
    }
  });

  const [internalLayers, setInternalLayers] = useState<Record<PillarCategory, boolean>>({
    cleanliness: true,
    lighting: true,
    afforestation: true,
  });

  const layers = activeLayers || internalLayers;
  const handleToggleLayer = (cat: PillarCategory) => {
    if (onToggleLayer) {
      onToggleLayer(cat);
    } else {
      setInternalLayers((prev) => ({ ...prev, [cat]: !prev[cat] }));
    }
  };

  const handleSelectBaseLayer = (next: FreeBaseLayerId) => {
    setBaseLayer(next);
    try {
      localStorage.setItem(BASE_LAYER_STORAGE_KEY, next);
    } catch {
      // ignore storage error
    }
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialTarget =
      selectedMunicipality === 'الكل'
        ? PROVINCE_CENTER
        : MUNICIPALITY_COORDS[selectedMunicipality];

    const map = L.map(containerRef.current, {
      center: [initialTarget.lat, initialTarget.lng],
      zoom: initialTarget.zoom,
      zoomControl: false,
      attributionControl: false,
    });

    L.control.zoom({ position: 'topleft' }).addTo(map);

    // Municipality hubs layer (clickable quick jump pins on province view)
    const hubsGroup = L.layerGroup().addTo(map);
    MUNICIPALITIES.forEach((mun) => {
      const coord = MUNICIPALITY_COORDS[mun];
      const hubIcon = L.divIcon({
        className: 'municipality-hub-label',
        html: `<div style="direction:rtl;white-space:nowrap;font-family:Cairo,Tajawal,sans-serif;font-size:11px;font-weight:800;color:#0F172A;background:rgba(255,255,255,0.92);border:1px solid #C8A24A;padding:2px 8px;border-radius:999px;box-shadow:0 2px 6px rgba(15,23,42,0.16);transform:translate(-50%, 14px);cursor:pointer;">بلدية ${mun}</div>`,
        iconSize: [0, 0],
      });
      const hubMarker = L.marker([coord.lat, coord.lng], {
        icon: hubIcon,
        zIndexOffset: -100,
      });
      hubMarker.on('click', () => {
        map.setView([coord.lat, coord.lng], coord.zoom, { animate: true });
      });
      hubMarker.addTo(hubsGroup);
    });
    hubsLayerRef.current = hubsGroup;

    const markersGroup = L.layerGroup().addTo(map);
    markersLayerRef.current = markersGroup;

    mapRef.current = map;

    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between OpenStreetMap and Satellite tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const cfg = FREE_TILE_CONFIG[baseLayer];
    const newTileLayer = L.tileLayer(cfg.url, {
      maxZoom: cfg.maxZoom,
      ...(cfg.subdomains ? { subdomains: cfg.subdomains } : {}),
    });

    newTileLayer.addTo(map);
    tileLayerRef.current = newTileLayer;
  }, [baseLayer]);

  // Show municipality hub labels when zoomed out to province level
  useEffect(() => {
    const map = mapRef.current;
    const hubs = hubsLayerRef.current;
    if (!map || !hubs) return;

    const syncHubs = () => {
      const z = map.getZoom();
      if (z <= 11 && !pickerMode) {
        if (!map.hasLayer(hubs)) hubs.addTo(map);
      } else {
        if (map.hasLayer(hubs)) map.removeLayer(hubs);
      }
    };

    syncHubs();
    map.on('zoomend', syncHubs);
    return () => {
      map.off('zoomend', syncHubs);
    };
  }, [pickerMode]);

  // Attach picker click listener
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pickerMode || !onPickCoords) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      onPickCoords({
        lat: Number(e.latlng.lat.toFixed(5)),
        lng: Number(e.latlng.lng.toFixed(5)),
      });
    };

    map.on('click', handleClick);
    map.getContainer().style.cursor = 'crosshair';

    return () => {
      map.off('click', handleClick);
      map.getContainer().style.cursor = '';
    };
  }, [pickerMode, onPickCoords]);

  // Update picked marker in picker mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pickerMode) return;

    if (pickerMarkerRef.current) {
      map.removeLayer(pickerMarkerRef.current);
      pickerMarkerRef.current = null;
    }

    if (pickedCoords) {
      const icon = L.divIcon({
        className: 'picker-pin',
        html: `<div style="width:26px;height:26px;border-radius:999px;background:#0F172A;border:3px solid #C8A24A;box-shadow:0 4px 12px rgba(15,23,42,0.35);display:flex;align-items:center;justify-content:center;">
          <div style="width:6px;height:6px;border-radius:999px;background:#FFFFFF;"></div>
        </div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      pickerMarkerRef.current = L.marker([pickedCoords.lat, pickedCoords.lng], {
        icon,
      }).addTo(map);
    }
  }, [pickerMode, pickedCoords]);

  // Re-center map when municipality filter changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || pickerMode) return;

    if (selectedMunicipality === 'الكل') {
      map.setView([PROVINCE_CENTER.lat, PROVINCE_CENTER.lng], PROVINCE_CENTER.zoom, {
        animate: true,
      });
    } else {
      const target = MUNICIPALITY_COORDS[selectedMunicipality];
      map.setView([target.lat, target.lng], target.zoom, { animate: true });
    }
  }, [selectedMunicipality, pickerMode]);

  // Re-render record pins when records or layers change
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    const visibleRecords = records.filter((r) => layers[r.category]);

    visibleRecords.forEach((rec) => {
      const baseColor = getCategoryColor(rec.category);
      const ringColor =
        rec.status === 'completed'
          ? '#16A34A'
          : rec.priority === 'urgent'
            ? '#0F172A'
            : '#FFFFFF';
      const elapsed = getElapsedHours(rec.reportedAt);

      const categoryGlyph =
        rec.category === 'cleanliness'
          ? '<path d="M3 6h18M8 6V4h8v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14Z" stroke="white" stroke-width="2" fill="none" stroke-linecap="round"/>'
          : rec.category === 'lighting'
            ? '<path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Zm-3 19h6" stroke="white" stroke-width="2" fill="none" stroke-linecap="round"/>'
            : '<path d="M12 22V10m0 0-5-5m5 5 5-5M7 10a5 5 0 0 1 10 0" stroke="white" stroke-width="2" fill="none" stroke-linecap="round"/>';

      const iconSize = rec.priority === 'urgent' && rec.status !== 'completed' ? 34 : 28;

      const icon = L.divIcon({
        className: 'rasd-marker-pin',
        html: `<div style="position:relative;width:${iconSize}px;height:${iconSize}px;border-radius:999px;background:${baseColor};border:2.5px solid ${ringColor};box-shadow:0 4px 10px rgba(15,23,42,0.28);display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <svg width="${iconSize * 0.48}" height="${iconSize * 0.48}" viewBox="0 0 24 24">${categoryGlyph}</svg>
        </div>`,
        iconSize: [iconSize, iconSize],
        iconAnchor: [iconSize / 2, iconSize / 2],
      });

      const marker = L.marker([rec.lat, rec.lng], { icon });

      marker.on('click', () => {
        if (onSelectRecord && !pickerMode) {
          onSelectRecord(rec);
        }
      });

      const statusText =
        rec.status === 'completed'
          ? 'مكتمل'
          : rec.status === 'in_progress'
            ? 'قيد المعالجة'
            : 'جديد';

      marker.bindTooltip(
        `<div style="direction:rtl;text-align:right;font-family:Tajawal,sans-serif;min-width:165px;">
          <div style="font-weight:700;color:#0F172A;font-size:12px;margin-bottom:2px;">${rec.title}</div>
          <div style="font-size:11px;color:#475569;">بلدية ${rec.municipality} · ${rec.neighborhood} · ${statusText}${rec.status !== 'completed' && elapsed >= 48 ? ` · <span style="color:#DC2626;font-weight:700;">متأخر ${elapsed} سا</span>` : ''}</div>
        </div>`,
        { direction: 'top', offset: [0, -14], opacity: 0.98 }
      );

      marker.addTo(markersGroup);
    });
  }, [records, layers, onSelectRecord, pickerMode]);

  // Handle container resize cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = window.setTimeout(() => map.invalidateSize(), 260);
    return () => window.clearTimeout(timer);
  }, [heightClass]);

  const jumpToMunicipality = (target: 'الكل' | MunicipalityName) => {
    const map = mapRef.current;
    if (!map) return;
    if (target === 'الكل') {
      map.setView([PROVINCE_CENTER.lat, PROVINCE_CENTER.lng], PROVINCE_CENTER.zoom, {
        animate: true,
      });
    } else {
      const c = MUNICIPALITY_COORDS[target];
      map.setView([c.lat, c.lng], c.zoom, { animate: true });
    }
  };

  const layerOptions: Array<{
    id: FreeBaseLayerId;
    label: string;
    icon: typeof MapIcon;
  }> = [
    { id: 'osm', label: 'OpenStreetMap', icon: MapIcon },
    { id: 'satellite', label: 'قمر صناعي', icon: Globe },
  ];

  return (
    <div className="space-y-2.5">
      {/* Map Switcher: OpenStreetMap & Satellite */}
      {allowProviderSwitch && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/80">
            {layerOptions.map((opt) => {
              const Icon = opt.icon;
              const active = baseLayer === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectBaseLayer(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold transition-all duration-200 whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#0F172A] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white/80 hover:text-[#0F172A]'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${
                      active ? 'text-[#C8A24A]' : 'text-slate-500'
                    }`}
                  />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Map Frame */}
      <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-[#EFECE4]">
        <div ref={containerRef} className={`w-full z-0 ${heightClass}`} />

        {/* Top-right category layer controls */}
        {showLayerControls && !pickerMode && (
          <div className="absolute top-3 right-3 z-[400] flex flex-wrap items-center gap-1.5 bg-white/95 backdrop-blur-sm p-1.5 rounded-lg border border-slate-200 shadow-sm">
            <span className="hidden sm:inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-slate-500">
              <Layers className="w-3.5 h-3.5" />
              الطبقات
            </span>
            {(
              [
                { key: 'cleanliness', label: 'النظافة', color: '#DC2626' },
                { key: 'lighting', label: 'الإنارة', color: '#D97706' },
                { key: 'afforestation', label: 'التشجير', color: '#16A34A' },
              ] as const
            ).map((item) => {
              const active = layers[item.key];
              const count = records.filter((r) => r.category === item.key).length;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleToggleLayer(item.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                  <span
                    className={`tabular-nums text-[11px] ${active ? 'text-slate-300' : 'text-slate-400'}`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom-right quick jump across El Oued Province + Recenter */}
        {!pickerMode && (
          <div className="absolute bottom-3 right-3 z-[400] flex flex-wrap items-center gap-1.5 max-w-[85%]">
            {!compact && (
              <div className="hidden md:flex items-center gap-1 bg-white/95 backdrop-blur-sm p-1 rounded-lg border border-slate-200 shadow-sm">
                <button
                  type="button"
                  onClick={() => jumpToMunicipality('الكل')}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold text-[#0F172A] hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                  title="عرض كامل ولاية الوادي"
                >
                  <MapPin className="w-3 h-3 text-[#C8A24A]" />
                  كل الولاية
                </button>
                {MUNICIPALITIES.map((mun) => (
                  <button
                    key={mun}
                    type="button"
                    onClick={() => jumpToMunicipality(mun)}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] whitespace-nowrap cursor-pointer"
                  >
                    {mun}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => jumpToMunicipality(selectedMunicipality)}
              className="inline-flex items-center justify-center p-2 rounded-lg bg-white/95 hover:bg-white text-slate-700 border border-slate-200 shadow-sm transition-colors cursor-pointer"
              title="إعادة التمركز على البلدية المحددة"
              aria-label="إعادة التمركز على البلدية المحددة"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Picker helper hint */}
        {pickerMode && (
          <div className="absolute top-3 right-3 z-[400] bg-[#0F172A]/95 text-white px-3 py-1.5 rounded-lg text-xs font-medium shadow-md">
            انقر على الموقع المطلوب في الخريطة لتحديد الإحداثيات
          </div>
        )}

        {/* Subtle bottom-left coordinates & open map credit */}
        {!compact && (
          <div className="hidden sm:flex absolute bottom-3 left-3 z-[400] items-center gap-2 bg-white/90 px-2.5 py-1 rounded-md border border-slate-200 text-[11px] text-slate-600 tabular-nums shadow-sm">
            <span>{FREE_TILE_CONFIG[baseLayer].label}</span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span>33.3683° N, 6.8674° E</span>
          </div>
        )}
      </div>
    </div>
  );
}
