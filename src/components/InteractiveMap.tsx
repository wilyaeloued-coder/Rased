import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Layers,
  LocateFixed,
  Map as MapIcon,
  Globe,
  MapPin,
  RefreshCw,
  AlertTriangle,
  Loader2,
  Navigation,
  Palette,
} from 'lucide-react';
import type {
  FieldRecord,
  MapColorMode,
  MunicipalityName,
  PillarCategory,
} from '../types/rasd';
import {
  CATEGORY_LABELS,
  CORE_MAP_MUNICIPALITIES,
  MUNICIPALITY_COORDS,
  STATUS_LABELS,
} from '../types/rasd';
import {
  escapeHtml,
  getCategoryColor,
  getElapsedHours,
  getStatusHexColor,
  sanitizeDisplayUrl,
} from '../utils/formatters';
import { getSignedAttachmentUrl, isStorageObjectPath } from '../services/supabaseService';

type FreeBaseLayerId = 'osm' | 'satellite';

const BASE_LAYER_STORAGE_KEY = 'rasd_free_map_layer_v2';

interface TileProviderEntry {
  url: string;
  subdomains?: string;
  maxZoom: number;
  maxNativeZoom?: number;
}

const FREE_TILE_CONFIG: Record<
  FreeBaseLayerId,
  { label: string; sources: TileProviderEntry[] }
> = {
  osm: {
    label: 'OpenStreetMap',
    sources: [
      {
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        maxZoom: 19,
        maxNativeZoom: 19,
      },
      {
        url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
        subdomains: 'abc',
        maxZoom: 19,
        maxNativeZoom: 19,
      },
      {
        url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
        subdomains: 'abc',
        maxZoom: 19,
        maxNativeZoom: 19,
      },
    ],
  },
  satellite: {
    label: 'قمر صناعي',
    sources: [
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        maxZoom: 18,
        maxNativeZoom: 18,
      },
    ],
  },
};

const PROVINCE_CENTER = { lat: 33.42, lng: 6.92, zoom: 10 };

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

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
  colorMode?: MapColorMode;
  onChangeColorMode?: (mode: MapColorMode) => void;
  showColorToggle?: boolean;
  showGpsButton?: boolean;
  showLegend?: boolean;
  enablePopupDetails?: boolean;
  focusZoom?: number;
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
  colorMode,
  onChangeColorMode,
  showColorToggle = false,
  showGpsButton = true,
  showLegend = false,
  enablePopupDetails = true,
  focusZoom,
}: InteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const hubsLayerRef = useRef<L.LayerGroup | null>(null);
  const pickerMarkerRef = useRef<L.Marker | null>(null);
  const gpsMarkerRef = useRef<L.CircleMarker | null>(null);

  const [baseLayer, setBaseLayer] = useState<FreeBaseLayerId>(() => {
    try {
      const saved = localStorage.getItem(BASE_LAYER_STORAGE_KEY);
      return saved === 'satellite' ? 'satellite' : 'osm';
    } catch {
      return 'osm';
    }
  });
  const [internalColorMode, setInternalColorMode] = useState<MapColorMode>('category');
  const [sourceIndex, setSourceIndex] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [tilesLoading, setTilesLoading] = useState(true);
  const [tileError, setTileError] = useState(false);

  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  const [internalLayers, setInternalLayers] = useState<Record<PillarCategory, boolean>>({
    cleanliness: true,
    lighting: true,
    afforestation: true,
  });

  const activeColorMode = colorMode || internalColorMode;
  const handleSetColorMode = (mode: MapColorMode) => {
    if (onChangeColorMode) onChangeColorMode(mode);
    else setInternalColorMode(mode);
  };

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
    setSourceIndex(0);
    setTileError(false);
    setTilesLoading(true);
    try {
      localStorage.setItem(BASE_LAYER_STORAGE_KEY, next);
    } catch {
      // ignore storage error
    }
  };

  const handleRetryTiles = () => {
    setSourceIndex(0);
    setTileError(false);
    setTilesLoading(true);
    setReloadNonce((n) => n + 1);
    mapRef.current?.invalidateSize({ animate: false });
  };

  const showGpsToast = (text: string, kind: 'ok' | 'err') => {
    setGpsMessage({ text, kind });
    window.setTimeout(() => {
      setGpsMessage((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const handleLocateGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showGpsToast('متصفحك لا يدعم خدمة تحديد الموقع الجغرافي (GPS).', 'err');
      return;
    }

    setGpsBusy(true);
    setGpsMessage(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setGpsBusy(false);

        const map = mapRef.current;
        if (map) {
          map.setView([lat, lng], 16, { animate: true });
          if (gpsMarkerRef.current) {
            map.removeLayer(gpsMarkerRef.current);
          }
          gpsMarkerRef.current = L.circleMarker([lat, lng], {
            radius: 9,
            color: '#FFFFFF',
            weight: 3,
            fillColor: '#0284C7',
            fillOpacity: 0.95,
          })
            .bindTooltip('موقعك الحالي (GPS)', { direction: 'top' })
            .addTo(map);
        }

        if (pickerMode && onPickCoords) {
          onPickCoords({ lat, lng });
        }
        showGpsToast(`تم تحديد موقعك بدقة (${lat}, ${lng})`, 'ok');
      },
      (err) => {
        setGpsBusy(false);
        let msg = 'تعذر تحديد موقعك الحالي. يرجى المحاولة مجدداً أو التحديد يدوياً على الخريطة.';
        if (err.code === err.PERMISSION_DENIED) {
          msg = 'تم رفض إذن الوصول إلى الموقع. يرجى تفعيل صلاحية الموقع في إعدادات المتصفح.';
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          msg = 'إشارة تحديد الموقع (GPS) غير متاحة حالياً. حاول في مكان مفتوح أو حدد يدوياً.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'انتهت مهلة تحديد الموقع. تأكد من تفعيل GPS وحاول مرة أخرى.';
        }
        showGpsToast(msg, 'err');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  // Initialize Leaflet map once with ResizeObserver & StrictMode-safe cleanup
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const containerWithId = el as HTMLDivElement & { _leaflet_id?: number };
    if (containerWithId._leaflet_id) {
      delete containerWithId._leaflet_id;
    }

    const initialTarget =
      pickerMode && pickedCoords && isValidCoord(pickedCoords.lat, pickedCoords.lng)
        ? { lat: pickedCoords.lat, lng: pickedCoords.lng, zoom: focusZoom ?? 15 }
        : selectedMunicipality === 'الكل'
          ? PROVINCE_CENTER
          : {
              ...(MUNICIPALITY_COORDS[selectedMunicipality] || MUNICIPALITY_COORDS['الوادي']),
              zoom: focusZoom ?? (MUNICIPALITY_COORDS[selectedMunicipality]?.zoom || 13),
            };

    const map = L.map(el, {
      center: [initialTarget.lat, initialTarget.lng],
      zoom: initialTarget.zoom,
      zoomControl: false,
      attributionControl: false,
      fadeAnimation: true,
      preferCanvas: false,
    });

    L.control.zoom({ position: 'topleft' }).addTo(map);

    const hubsGroup = L.layerGroup().addTo(map);
    CORE_MAP_MUNICIPALITIES.forEach((mun) => {
      const coord = MUNICIPALITY_COORDS[mun];
      const hubIcon = L.divIcon({
        className: 'municipality-hub-label',
        html: `<div style="direction:rtl;white-space:nowrap;font-family:Cairo,Tajawal,sans-serif;font-size:11px;font-weight:800;color:#006233;background:rgba(255,255,255,0.94);border:1.5px solid #006233;padding:2px 8px;border-radius:999px;box-shadow:0 2px 6px rgba(15,23,42,0.18);transform:translate(-50%, 14px);cursor:pointer;">بلدية ${escapeHtml(mun)}</div>`,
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

    const safeInvalidate = () => {
      if (mapRef.current) {
        mapRef.current.invalidateSize({ animate: false });
      }
    };

    const t1 = window.setTimeout(safeInvalidate, 100);
    const t2 = window.setTimeout(safeInvalidate, 350);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        safeInvalidate();
      });
      resizeObserver.observe(el);
    }

    const onWindowResize = () => safeInvalidate();
    window.addEventListener('resize', onWindowResize);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', onWindowResize);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      hubsLayerRef.current = null;
      pickerMarkerRef.current = null;
      gpsMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load OpenStreetMap (with automatic mirror failover) or Satellite tiles
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const cfg = FREE_TILE_CONFIG[baseLayer];
    const safeIdx = Math.min(sourceIndex, cfg.sources.length - 1);
    const src = cfg.sources[safeIdx];

    let loadedCount = 0;
    let errorCount = 0;
    let failoverTriggered = false;

    setTilesLoading(true);
    setTileError(false);

    const newTileLayer = L.tileLayer(src.url, {
      maxZoom: src.maxZoom,
      maxNativeZoom: src.maxNativeZoom ?? src.maxZoom,
      updateWhenIdle: false,
      keepBuffer: 2,
      ...(src.subdomains ? { subdomains: src.subdomains } : {}),
    });

    newTileLayer.on('tileload', () => {
      loadedCount += 1;
      setTilesLoading(false);
      setTileError(false);
    });

    newTileLayer.on('load', () => {
      setTilesLoading(false);
    });

    newTileLayer.on('tileerror', () => {
      errorCount += 1;
      if (!failoverTriggered && loadedCount === 0 && errorCount >= 3) {
        if (safeIdx + 1 < cfg.sources.length) {
          failoverTriggered = true;
          setSourceIndex(safeIdx + 1);
        } else {
          setTilesLoading(false);
          setTileError(true);
        }
      }
    });

    newTileLayer.addTo(map);
    tileLayerRef.current = newTileLayer;

    const loadingTimer = window.setTimeout(() => {
      setTilesLoading(false);
    }, 6000);

    return () => {
      window.clearTimeout(loadingTimer);
      newTileLayer.off();
    };
  }, [baseLayer, sourceIndex, reloadNonce]);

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

    if (pickedCoords && isValidCoord(pickedCoords.lat, pickedCoords.lng)) {
      const icon = L.divIcon({
        className: 'picker-pin',
        html: `<div style="width:28px;height:28px;border-radius:999px;background:#004B27;border:3px solid #006233;box-shadow:0 4px 12px rgba(15,23,42,0.38);display:flex;align-items:center;justify-content:center;">
          <div style="width:7px;height:7px;border-radius:999px;background:#FFFFFF;"></div>
        </div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      pickerMarkerRef.current = L.marker([pickedCoords.lat, pickedCoords.lng], {
        icon,
      }).addTo(map);
    }
  }, [pickerMode, pickedCoords]);

  // Re-center map when municipality filter changes (or single-record tracking view)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || pickerMode) return;

    if (records.length === 1 && focusZoom && isValidCoord(records[0].lat, records[0].lng)) {
      map.setView([records[0].lat, records[0].lng], focusZoom, { animate: true });
      return;
    }

    if (selectedMunicipality === 'الكل') {
      map.setView([PROVINCE_CENTER.lat, PROVINCE_CENTER.lng], PROVINCE_CENTER.zoom, {
        animate: true,
      });
    } else {
      const target = MUNICIPALITY_COORDS[selectedMunicipality] || MUNICIPALITY_COORDS['الوادي'];
      map.setView([target.lat, target.lng], focusZoom ?? target.zoom, { animate: true });
    }
  }, [selectedMunicipality, pickerMode, focusZoom, records]);

  // Re-render record pins with XSS-safe popups and category/status color modes
  useEffect(() => {
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    const visibleRecords = records.filter(
      (r) => layers[r.category] && isValidCoord(r.lat, r.lng)
    );

    visibleRecords.forEach((rec) => {
      const pinColor =
        activeColorMode === 'status'
          ? getStatusHexColor(rec.status)
          : getCategoryColor(rec.category);
      const ringColor =
        activeColorMode === 'category'
          ? rec.status === 'completed'
            ? '#16A34A'
            : rec.priority === 'urgent'
              ? '#004B27'
              : '#FFFFFF'
          : '#FFFFFF';
      const elapsed = getElapsedHours(rec.reportedAt);

      const categoryGlyph =
        rec.category === 'cleanliness'
          ? '<path d="M3 6h18M8 6V4h8v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14Z" stroke="white" stroke-width="2" fill="none" stroke-linecap="round"/>'
          : rec.category === 'lighting'
            ? '<path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Zm-3 19h6" stroke="white" stroke-width="2" fill="none" stroke-linecap="round"/>'
            : '<path d="M12 22V10m0 0-5-5m5 5 5-5M7 10a5 5 0 0 1 10 0" stroke="white" stroke-width="2" fill="none" stroke-linecap="round"/>';

      const iconSize = rec.priority === 'urgent' && rec.status !== 'completed' ? 34 : 29;

      const icon = L.divIcon({
        className: 'rasd-marker-pin',
        html: `<div style="position:relative;width:${iconSize}px;height:${iconSize}px;border-radius:999px;background:${pinColor};border:2.5px solid ${ringColor};box-shadow:0 4px 10px rgba(15,23,42,0.3);display:flex;align-items:center;justify-content:center;cursor:pointer;">
          <svg width="${iconSize * 0.48}" height="${iconSize * 0.48}" viewBox="0 0 24 24">${categoryGlyph}</svg>
        </div>`,
        iconSize: [iconSize, iconSize],
        iconAnchor: [iconSize / 2, iconSize / 2],
      });

      const marker = L.marker([rec.lat, rec.lng], { icon });

      const safeTitle = escapeHtml(rec.title);
      const safeCode = escapeHtml(rec.code);
      const safeMun = escapeHtml(rec.municipality);
      const safeHood = escapeHtml(rec.neighborhood);
      const safeStreet = escapeHtml(rec.street);
      const safeNotes = escapeHtml(rec.notes || 'لا توجد ملاحظات مسجلة.');
      const safeCat = escapeHtml(CATEGORY_LABELS[rec.category]);
      const safeStatus = escapeHtml(STATUS_LABELS[rec.status]);
      const statusHex = getStatusHexColor(rec.status);
      const catHex = getCategoryColor(rec.category);
      const safeImg = sanitizeDisplayUrl(rec.beforeImage);
      const hasPrivateStorageImg = !safeImg && isStorageObjectPath(rec.beforeImage);
      const imgSlotId = `rasd-popup-img-${escapeHtml(rec.id)}`;
      const btnId = `rasd-popup-btn-${escapeHtml(rec.id)}`;

      if (enablePopupDetails && !pickerMode) {
        const popupHtml = `
          <div style="direction:rtl;text-align:right;font-family:Tajawal,sans-serif;width:236px;max-width:72vw;">
            ${
              safeImg
                ? `<div style="margin:-4px -4px 8px -4px;border-radius:8px;overflow:hidden;height:104px;background:#D7E2DC;">
                    <img src="${escapeHtml(safeImg)}" alt="${safeTitle}" style="width:100%;height:100%;object-fit:cover;display:block;" />
                  </div>`
                : hasPrivateStorageImg
                  ? `<div id="${imgSlotId}" style="margin:-4px -4px 8px -4px;border-radius:8px;overflow:hidden;height:104px;background:#D7E2DC;display:flex;align-items:center;justify-content:center;font-size:11px;color:#004B27;">جاري تحميل الصورة...</div>`
                  : ''
            }
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
              <span style="font-family:monospace;font-size:11px;font-weight:800;color:#006233;background:#004B27;padding:1px 6px;border-radius:4px;">${safeCode}</span>
              <span style="font-size:10px;font-weight:700;color:${statusHex};border:1px solid ${statusHex}40;background:${statusHex}18;padding:1px 6px;border-radius:999px;">${safeStatus}</span>
            </div>
            <div style="font-family:Cairo,Tajawal,sans-serif;font-weight:800;font-size:12.5px;line-height:1.35;margin-bottom:4px;">${safeTitle}</div>
            <div style="font-size:11px;opacity:0.85;margin-bottom:4px;">
              <span style="color:${catHex};font-weight:700;">${safeCat}</span> · بلدية ${safeMun} — ${safeHood}
            </div>
            <div style="font-size:10.5px;opacity:0.75;margin-bottom:6px;">${safeStreet}</div>
            <div style="font-size:11px;line-height:1.4;opacity:0.9;border-top:1px solid rgba(148,163,184,0.3);padding-top:5px;margin-bottom:8px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;">
              ${safeNotes}
            </div>
            ${
              onSelectRecord
                ? `<button type="button" id="${btnId}" style="width:100%;padding:6px 10px;border:none;border-radius:7px;background:#004B27;color:#FFFFFF;font-family:Cairo,Tajawal,sans-serif;font-size:11px;font-weight:700;cursor:pointer;">
                    فتح بطاقة التفاصيل والإدارة
                  </button>`
                : ''
            }
          </div>
        `;

        marker.bindPopup(popupHtml, { maxWidth: 260, closeButton: true });
        if (onSelectRecord || hasPrivateStorageImg) {
          marker.on('popupopen', () => {
            if (onSelectRecord) {
              const btn = document.getElementById(btnId);
              if (btn) {
                btn.onclick = () => {
                  marker.closePopup();
                  onSelectRecord(rec);
                };
              }
            }
            if (hasPrivateStorageImg && rec.beforeImage) {
              void getSignedAttachmentUrl(rec.beforeImage, { recordCode: rec.code }).then((signed) => {
                const slotEl = document.getElementById(imgSlotId);
                if (!slotEl) return;
                if (!signed) {
                  slotEl.style.display = 'none';
                  return;
                }
                const imgEl = document.createElement('img');
                imgEl.src = signed;
                imgEl.alt = rec.title;
                imgEl.style.width = '100%';
                imgEl.style.height = '100%';
                imgEl.style.objectFit = 'cover';
                imgEl.style.display = 'block';
                slotEl.textContent = '';
                slotEl.appendChild(imgEl);
              });
            }
          });
        }
      } else {
        marker.on('click', () => {
          if (onSelectRecord && !pickerMode) {
            onSelectRecord(rec);
          }
        });
      }

      marker.bindTooltip(
        `<div style="direction:rtl;text-align:right;font-family:Tajawal,sans-serif;min-width:155px;">
          <div style="font-weight:700;color:#006233;font-size:12px;margin-bottom:2px;">${safeCode} · ${safeTitle}</div>
          <div style="font-size:11px;color:#475569;">بلدية ${safeMun} · ${safeHood} · ${safeStatus}${rec.status !== 'completed' && elapsed >= 48 ? ` · <span style="color:#DC2626;font-weight:700;">متأخر ${elapsed} سا</span>` : ''}</div>
        </div>`,
        { direction: 'top', offset: [0, -14], opacity: 0.98 }
      );

      marker.addTo(markersGroup);
    });
  }, [records, layers, activeColorMode, onSelectRecord, pickerMode, enablePopupDetails]);

  // Handle container height class changes cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = window.setTimeout(() => map.invalidateSize({ animate: false }), 260);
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
      const c = MUNICIPALITY_COORDS[target] || MUNICIPALITY_COORDS['الوادي'];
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

  const legendItems =
    activeColorMode === 'status'
      ? [
          { label: 'جديد', color: '#DC2626' },
          { label: 'قيد المعالجة', color: '#D97706' },
          { label: 'مكتمل', color: '#16A34A' },
        ]
      : [
          { label: 'النظافة', color: '#DC2626' },
          { label: 'الإنارة', color: '#D97706' },
          { label: 'التشجير', color: '#16A34A' },
        ];

  return (
    <div className="space-y-2.5">
      {/* Map Switcher: OpenStreetMap & Satellite + Color Mode Toggle */}
      {(allowProviderSwitch || showColorToggle || (showGpsButton && pickerMode)) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {allowProviderSwitch && (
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
                          ? 'bg-[#006233] text-white shadow-sm'
                          : 'text-slate-600 hover:bg-white/80 hover:text-[#006233]'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 ${
                          active ? 'text-[#006233]' : 'text-slate-500'
                        }`}
                      />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            {showColorToggle && !pickerMode && (
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/80">
                <span className="hidden sm:inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-slate-500">
                  <Palette className="w-3.5 h-3.5" />
                  التلوين
                </span>
                <button
                  type="button"
                  onClick={() => handleSetColorMode('category')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    activeColorMode === 'category'
                      ? 'bg-[#006233] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white/80'
                  }`}
                >
                  حسب النوع
                </button>
                <button
                  type="button"
                  onClick={() => handleSetColorMode('status')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    activeColorMode === 'status'
                      ? 'bg-[#006233] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-white/80'
                  }`}
                >
                  حسب الحالة
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {tilesLoading && !tileError && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#006233]" />
                جاري تحميل الخريطة...
              </span>
            )}

            {showGpsButton && (
              <button
                type="button"
                disabled={gpsBusy}
                onClick={handleLocateGps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-60 transition-colors"
              >
                {gpsBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                )}
                تحديد موقعي الحالي (GPS)
              </button>
            )}
          </div>
        </div>
      )}

      {/* GPS Status Feedback */}
      {gpsMessage && (
        <div
          role="status"
          className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
            gpsMessage.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-[#DC2626]'
          }`}
        >
          {gpsMessage.kind === 'err' ? (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Navigation className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{gpsMessage.text}</span>
        </div>
      )}

      {/* Main Map Frame */}
      <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-[#EAE6DC] dark:bg-[#004B27]">
        <div ref={containerRef} className={`relative w-full z-0 ${heightClass}`} />

        {/* Tile load failure fallback notice */}
        {tileError && (
          <div className="absolute inset-x-3 top-14 z-[450] flex flex-wrap items-center justify-between gap-2 bg-white/95 backdrop-blur-sm border border-amber-300 rounded-xl px-3.5 py-2.5 shadow-lg text-xs text-slate-800">
            <span className="inline-flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
              تعذر تحميل بلاطات {FREE_TILE_CONFIG[baseLayer].label}. تحقق من الاتصال بالإنترنت.
            </span>
            <div className="flex items-center gap-1.5">
              {baseLayer === 'osm' && (
                <button
                  type="button"
                  onClick={() => handleSelectBaseLayer('satellite')}
                  className="px-2.5 py-1 rounded-md bg-[#006233] text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                >
                  التبديل للقمر الصناعي
                </button>
              )}
              <button
                type="button"
                onClick={handleRetryTiles}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#004B27] text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                إعادة المحاولة
              </button>
            </div>
          </div>
        )}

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
                      ? 'bg-[#006233] text-white'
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
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold text-[#006233] hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                  title="عرض كامل ولاية الوادي"
                >
                  <MapPin className="w-3 h-3 text-[#006233]" />
                  كل الولاية
                </button>
                {CORE_MAP_MUNICIPALITIES.map((mun) => (
                  <button
                    key={mun}
                    type="button"
                    onClick={() => jumpToMunicipality(mun)}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-[#006233] whitespace-nowrap cursor-pointer"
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
          <div className="absolute top-3 right-3 z-[400] bg-[#006233]/95 text-white px-3 py-1.5 rounded-lg text-xs font-medium shadow-md">
            انقر على الخريطة لتحديد الموقع بدقة أو استخدم زر GPS
          </div>
        )}

        {/* Legend & open map credit (bottom-left) */}
        {!compact && (showLegend || true) && (
          <div className="hidden sm:flex absolute bottom-3 left-3 z-[400] flex-col items-start gap-1.5">
            {showLegend && !pickerMode && (
              <div className="flex items-center gap-2.5 bg-white/95 backdrop-blur-sm px-2.5 py-1.5 rounded-lg border border-slate-200 shadow-sm text-[11px] font-semibold text-slate-700">
                <span className="text-[10px] text-slate-500">
                  {activeColorMode === 'status' ? 'مفتاح الحالة:' : 'مفتاح النوع:'}
                </span>
                {legendItems.map((it) => (
                  <span key={it.label} className="inline-flex items-center gap-1 whitespace-nowrap">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-white shadow-xs"
                      style={{ backgroundColor: it.color }}
                    />
                    {it.label}
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 bg-white/90 px-2.5 py-1 rounded-md border border-slate-200 text-[11px] text-slate-600 tabular-nums shadow-sm">
              <span>{FREE_TILE_CONFIG[baseLayer].label}</span>
              <span aria-hidden="true" className="text-[#B8CCC0]">
                ·
              </span>
              <span>33.3683° N, 6.8674° E</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
