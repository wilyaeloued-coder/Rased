import type { FieldRecord, RejectedAttemptRecord } from '../types/rasd';
import { SEED_RECORDS } from '../data/seedData';

const LEGACY_STORAGE_KEY = 'rasd_eloued_records_v1';
const STORAGE_KEY = 'rasd_eloued_records_v2';
const REJECTIONS_STORAGE_KEY = 'rasd_eloued_moderation_rejections_v1';

export function loadRejectedAttempts(): RejectedAttemptRecord[] {
  try {
    const raw = localStorage.getItem(REJECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RejectedAttemptRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveRejectedAttempts(items: RejectedAttemptRecord[]): void {
  try {
    localStorage.setItem(REJECTIONS_STORAGE_KEY, JSON.stringify(items.slice(0, 150)));
  } catch {
    // ignore storage quota failure
  }
}

export function clearLocalRejectedAttempts(): void {
  try {
    localStorage.removeItem(REJECTIONS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadRecords(): FieldRecord[] {
  try {
    // Clear legacy demo cache once so the platform opens completely empty for real work
    if (localStorage.getItem(LEGACY_STORAGE_KEY) !== null) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([]));
      return [];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed as FieldRecord[];
    }
    return [];
  } catch {
    return [];
  }
}

export function saveRecords(records: FieldRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (err) {
    console.warn('تعذر حفظ البيانات في التخزين المحلي:', err);
  }
}

export function clearAllLocalRecords(): void {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    localStorage.removeItem('rasd_eloued_local_photos_v1');
    localStorage.removeItem('rasd_eloued_local_photos_v2');
    localStorage.setItem(STORAGE_KEY, JSON.stringify([]));
  } catch {
    // ignore storage quota failure
  }
}

export function resetRecordsToSeed(): FieldRecord[] {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_RECORDS));
  } catch {
    // ignore storage quota failure
  }
  return SEED_RECORDS;
}

export function exportRecordsAsJSON(records: FieldRecord[]): void {
  const payload = {
    application: 'رصد الوادي — المنظومة الولائية لمتابعة النظافة والإنارة والتشجير',
    exportedAt: new Date().toISOString(),
    totalRecords: records.length,
    records,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, `rasd-eloued-backup-${new Date().toISOString().slice(0, 10)}.json`);
}

export function exportRecordsAsCSV(records: FieldRecord[]): void {
  const headers = [
    'الرمز',
    'المحور',
    'العنوان',
    'البلدية',
    'الحي',
    'الشارع/الموقع',
    'النوع الفرعي',
    'الأولوية',
    'الحالة',
    'الجهة المكلفة',
    'تاريخ الرصد',
    'خط العرض',
    'خط الطول',
    'الأشجار المغروسة',
    'الأشجار الناجية',
    'نسبة النجاة %',
    'آخر سقي',
    'ملاحظات',
  ];

  const categoryAr: Record<string, string> = {
    cleanliness: 'النظافة',
    lighting: 'الإنارة العمومية',
    afforestation: 'التشجير',
  };
  const statusAr: Record<string, string> = {
    new: 'جديد',
    in_progress: 'قيد المعالجة',
    completed: 'مكتمل',
  };
  const priorityAr: Record<string, string> = {
    urgent: 'عاجل',
    medium: 'متوسط',
    normal: 'عادي',
  };

  const escapeCsv = (val: unknown): string => {
    const str = val === undefined || val === null ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = records.map((r) => {
    const survivalPct =
      r.plantedCount && r.plantedCount > 0 && r.survivingCount !== undefined
        ? Math.round((r.survivingCount / r.plantedCount) * 100)
        : '';
    const subType =
      r.cleanlinessType || r.lightingFaultType || r.treeSpecies || '';
    return [
      r.code,
      categoryAr[r.category] || r.category,
      r.title,
      r.municipality,
      r.neighborhood,
      r.street,
      subType,
      priorityAr[r.priority] || r.priority,
      statusAr[r.status] || r.status,
      r.assignedTeam,
      new Date(r.reportedAt).toLocaleDateString('ar-DZ'),
      r.lat.toFixed(5),
      r.lng.toFixed(5),
      r.plantedCount ?? '',
      r.survivingCount ?? '',
      survivalPct,
      r.lastIrrigationDate ?? '',
      r.notes,
    ]
      .map(escapeCsv)
      .join(',');
  });

  // UTF-8 BOM for proper Arabic rendering in Microsoft Excel
  const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, `rasd-eloued-report-${new Date().toISOString().slice(0, 10)}.csv`);
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function validateImportedRecords(data: unknown): FieldRecord[] | null {
  const rawList = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && 'records' in data && Array.isArray((data as { records: unknown }).records)
      ? (data as { records: unknown[] }).records
      : null;

  if (!rawList || rawList.length === 0) return null;

  const validCategories = new Set(['cleanliness', 'lighting', 'afforestation']);
  const validStatuses = new Set(['pending_review', 'new', 'in_progress', 'completed']);

  const sanitized: FieldRecord[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (
      typeof rec.id === 'string' &&
      typeof rec.title === 'string' &&
      typeof rec.category === 'string' &&
      validCategories.has(rec.category) &&
      typeof rec.status === 'string' &&
      validStatuses.has(rec.status) &&
      typeof rec.lat === 'number' &&
      typeof rec.lng === 'number'
    ) {
      sanitized.push(rec as unknown as FieldRecord);
    }
  }
  return sanitized.length > 0 ? sanitized : null;
}

export function mergeImportedRecords(
  existing: FieldRecord[],
  incoming: FieldRecord[]
): { merged: FieldRecord[]; added: number; updated: number } {
  const byId = new Map<string, FieldRecord>();
  const codeToId = new Map<string, string>();

  for (const rec of existing) {
    byId.set(rec.id, rec);
    codeToId.set(rec.code.toUpperCase(), rec.id);
  }

  let added = 0;
  let updated = 0;

  for (const rec of incoming) {
    const upperCode = rec.code.toUpperCase();
    const matchedId = byId.has(rec.id) ? rec.id : codeToId.get(upperCode);

    if (matchedId) {
      const prev = byId.get(matchedId)!;
      byId.set(matchedId, { ...prev, ...rec, id: matchedId });
      updated += 1;
    } else {
      byId.set(rec.id, rec);
      codeToId.set(upperCode, rec.id);
      added += 1;
    }
  }

  const merged = Array.from(byId.values()).sort(
    (a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime()
  );
  return { merged, added, updated };
}
