import type { FieldRecord, PillarCategory, PriorityLevel, RecordStatus } from '../types/rasd';

export function getElapsedHours(isoDate: string): number {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60)));
}

export function isDelayed48h(record: FieldRecord): boolean {
  if (record.status === 'completed') return false;
  return getElapsedHours(record.reportedAt) >= 48;
}

export function formatArabicDate(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleDateString('ar-DZ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return isoDate;
  }
}

export function formatArabicDateTime(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleString('ar-DZ', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoDate;
  }
}

export function getDaysSince(dateStr?: string): number | null {
  if (!dateStr) return null;
  const diffMs = Date.now() - new Date(dateStr).getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function getSurvivalRate(record: FieldRecord): number | null {
  if (!record.plantedCount || record.plantedCount <= 0) return null;
  const surviving = record.survivingCount ?? 0;
  return Math.min(100, Math.round((surviving / record.plantedCount) * 100));
}

export function getCategoryColor(category: PillarCategory): string {
  switch (category) {
    case 'cleanliness':
      return '#DC2626';
    case 'lighting':
      return '#D97706';
    case 'afforestation':
      return '#16A34A';
  }
}

export function getStatusColorClass(status: RecordStatus): string {
  switch (status) {
    case 'completed':
      return 'text-[#16A34A]';
    case 'in_progress':
      return 'text-[#D97706]';
    case 'new':
      return 'text-[#DC2626]';
  }
}

export function getPriorityColorClass(priority: PriorityLevel): string {
  switch (priority) {
    case 'urgent':
      return 'text-[#DC2626] font-bold';
    case 'medium':
      return 'text-[#D97706] font-semibold';
    case 'normal':
      return 'text-slate-600 font-medium';
  }
}

export function generateNextCode(records: FieldRecord[], category: PillarCategory, municipality: string): string {
  const prefix =
    category === 'cleanliness' ? 'CLN' : category === 'lighting' ? 'LGT' : 'AFF';
  const munCode =
    municipality === 'الوادي'
      ? 'W39'
      : municipality === 'الرقيبة'
        ? 'RGH'
        : municipality === 'قمار'
          ? 'GMR'
          : municipality === 'جامعة'
            ? 'DJM'
            : 'DBL';
  const count = records.filter((r) => r.category === category).length + 1;
  return `${prefix}-${munCode}-${String(count).padStart(2, '0')}`;
}
