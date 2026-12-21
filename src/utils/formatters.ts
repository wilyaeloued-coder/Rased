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

export function getStatusHexColor(status: RecordStatus): string {
  switch (status) {
    case 'completed':
      return '#16A34A';
    case 'in_progress':
      return '#D97706';
    case 'pending_review':
      return '#475569';
    case 'new':
      return '#DC2626';
  }
}

export function getStatusColorClass(status: RecordStatus): string {
  switch (status) {
    case 'completed':
      return 'text-[#16A34A]';
    case 'in_progress':
      return 'text-[#D97706]';
    case 'pending_review':
      return 'text-slate-600';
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

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeDisplayUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (
    /^https:\/\//i.test(trimmed) ||
    /^http:\/\//i.test(trimmed) ||
    /^\/src\/assets\//.test(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

export function generateNextCode(
  records: FieldRecord[],
  category: PillarCategory,
  municipality: string
): string {
  const prefix =
    category === 'cleanliness' ? 'CLN' : category === 'lighting' ? 'LGT' : 'AFF';
  const MUN_CODES: Record<string, string> = {
    'الوادي': 'W39',
    'الرباح': 'RBH',
    'وادي العلندة': 'OEA',
    'البياضة': 'BYD',
    'النخلة': 'NKH',
    'قمار': 'GMR',
    'كوينين': 'KWN',
    'الرقيبة': 'RGH',
    'الحمراية': 'HMR',
    'تاغزوت': 'TGZ',
    'الدبيلة': 'DBL',
    'حساني عبد الكريم': 'HAK',
    'حاسي خليفة': 'HKH',
    'طالب العربي': 'TLB',
    'دوار الماء': 'DWM',
    'سيدي عون': 'SDA',
    'الطريفاوي': 'TRF',
    'المقرن': 'MGR',
    'بني قشة': 'BGQ',
    'ورماس': 'WRM',
    'العقلة': 'OGL',
    'أميه ونسة': 'MWN',
  };
  const munCode = MUN_CODES[municipality] || 'W39';

  const codePrefix = `${prefix}-${munCode}-`;
  const existingCodes = new Set(records.map((r) => r.code.toUpperCase()));
  let maxSeq = 0;

  for (const r of records) {
    const upper = r.code.toUpperCase();
    if (upper.startsWith(codePrefix)) {
      const tail = upper.slice(codePrefix.length);
      const parsed = parseInt(tail, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  let candidateSeq = maxSeq + 1;
  let candidate = `${codePrefix}${String(candidateSeq).padStart(2, '0')}`;
  while (existingCodes.has(candidate)) {
    candidateSeq += 1;
    candidate = `${codePrefix}${String(candidateSeq).padStart(2, '0')}`;
  }
  return candidate;
}
