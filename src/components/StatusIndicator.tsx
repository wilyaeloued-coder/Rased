import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertOctagon,
  AlertTriangle,
  Flame,
  Gauge,
  Minus,
  ImageOff,
  Trash2,
  Lightbulb,
  Trees,
  Droplets,
  Wind,
  Timer,
  ShieldAlert,
} from 'lucide-react';
import type { PillarCategory, PriorityLevel, RecordStatus } from '../types/rasd';
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from '../types/rasd';
import { getSignedAttachmentUrl, isStorageObjectPath } from '../services/supabaseService';

/**
 * Refined status badge with custom icon container, soft semantic surface,
 * and smooth state transition animations.
 */
export function StatusText({ status }: { status: RecordStatus }) {
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/90 text-[11px] font-bold text-[#15803D] whitespace-nowrap transition-all duration-200">
        <span className="w-4 h-4 rounded-full bg-[#16A34A] text-white flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-2.5 h-2.5" strokeWidth={2.75} />
        </span>
        {STATUS_LABELS.completed}
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200/90 text-[11px] font-bold text-[#B45309] whitespace-nowrap transition-all duration-200">
        <span className="w-4 h-4 rounded-full bg-[#D97706] text-white flex items-center justify-center shrink-0">
          <Clock className="w-2.5 h-2.5" strokeWidth={2.75} />
        </span>
        {STATUS_LABELS.in_progress}
      </span>
    );
  }
  if (status === 'pending_review') {
    return (
      <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-full bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700 whitespace-nowrap transition-all duration-200">
        <span className="w-4 h-4 rounded-full bg-slate-600 text-white flex items-center justify-center shrink-0">
          <ShieldAlert className="w-2.5 h-2.5" strokeWidth={2.5} />
        </span>
        {STATUS_LABELS.pending_review}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 rounded-full bg-red-50 border border-red-200/90 text-[11px] font-bold text-[#B91C1C] whitespace-nowrap transition-all duration-200">
      <span className="w-4 h-4 rounded-full bg-[#DC2626] text-white flex items-center justify-center shrink-0">
        <AlertOctagon className="w-2.5 h-2.5" strokeWidth={2.75} />
      </span>
      {STATUS_LABELS.new}
    </span>
  );
}

/**
 * Priority indicator with custom semantic icon and crisp typography.
 */
export function PriorityText({ priority }: { priority: PriorityLevel }) {
  if (priority === 'urgent') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50/90 border border-red-200/70 text-[11px] font-bold text-[#DC2626] whitespace-nowrap transition-colors duration-200">
        <Flame className="w-3 h-3 shrink-0" strokeWidth={2.25} />
        {PRIORITY_LABELS.urgent}
      </span>
    );
  }
  if (priority === 'medium') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50/90 border border-amber-200/70 text-[11px] font-semibold text-[#B45309] whitespace-nowrap transition-colors duration-200">
        <Gauge className="w-3 h-3 shrink-0" strokeWidth={2.25} />
        {PRIORITY_LABELS.medium}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-[11px] font-medium text-slate-600 whitespace-nowrap transition-colors duration-200">
      <Minus className="w-3 h-3 shrink-0" strokeWidth={2.25} />
      {PRIORITY_LABELS.normal}
    </span>
  );
}

/**
 * Category label paired with a tinted icon medallion.
 */
export function CategoryIconLabel({ category }: { category: PillarCategory }) {
  if (category === 'cleanliness') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B91C1C] whitespace-nowrap">
        <span className="w-5 h-5 rounded-md bg-red-50 border border-red-200/80 text-[#DC2626] flex items-center justify-center shrink-0">
          <Trash2 className="w-3 h-3" strokeWidth={2.25} />
        </span>
        {CATEGORY_LABELS.cleanliness}
      </span>
    );
  }
  if (category === 'lighting') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B45309] whitespace-nowrap">
        <span className="w-5 h-5 rounded-md bg-amber-50 border border-amber-200/80 text-[#D97706] flex items-center justify-center shrink-0">
          <Lightbulb className="w-3 h-3" strokeWidth={2.25} />
        </span>
        {CATEGORY_LABELS.lighting}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#15803D] whitespace-nowrap">
      <span className="w-5 h-5 rounded-md bg-emerald-50 border border-emerald-200/80 text-[#16A34A] flex items-center justify-center shrink-0">
        <Trees className="w-3 h-3" strokeWidth={2.25} />
      </span>
      {CATEGORY_LABELS.afforestation}
    </span>
  );
}

/**
 * SLA elapsed timer indicator with smooth 48-hour threshold bar.
 */
export function SlaText({
  hours,
  status,
  showMeter = false,
}: {
  hours: number;
  status: RecordStatus;
  showMeter?: boolean;
}) {
  if (status === 'pending_review') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
        <ShieldAlert className="w-3 h-3 shrink-0" />
        بانتظار التأكيد الأولي
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] tabular-nums whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        أُغلق ضمن المتابعة
      </span>
    );
  }

  const ratio = Math.min(100, Math.round((hours / 48) * 100));
  const overdue = hours >= 48;
  const nearLimit = hours >= 32 && hours < 48;

  const badgeTone = overdue
    ? 'bg-red-50 border-red-200/90 text-[#DC2626]'
    : nearLimit
      ? 'bg-amber-50 border-amber-200/90 text-[#B45309]'
      : 'bg-slate-50 border-slate-200/90 text-slate-600';

  const barTone = overdue
    ? 'bg-[#DC2626]'
    : nearLimit
      ? 'bg-[#D97706]'
      : 'bg-emerald-500';

  return (
    <div className="inline-flex flex-col gap-1 items-start">
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold tabular-nums whitespace-nowrap transition-colors duration-200 ${badgeTone}`}
      >
        {overdue ? (
          <AlertTriangle className="w-3 h-3 shrink-0" strokeWidth={2.35} />
        ) : (
          <Timer className="w-3 h-3 shrink-0 opacity-80" strokeWidth={2.25} />
        )}
        {overdue ? `متأخر ${hours} ساعة` : `منذ ${hours} ساعة`}
      </span>
      {showMeter && (
        <div className="w-24 h-1 rounded-full bg-slate-200/80 overflow-hidden" aria-hidden="true">
          <div
            className={`h-full rounded-full transition-all duration-500 ${barTone}`}
            style={{ width: `${ratio}%` }}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Custom maintenance/irrigation alert badge for afforestation records.
 */
export function MaintenanceAlertBadge({
  reason,
  compact = false,
}: {
  reason?: string;
  compact?: boolean;
}) {
  const isSand = reason?.includes('رمال');
  const Icon = isSand ? Wind : Droplets;
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#D97706] text-white text-[11px] font-bold shadow-sm whitespace-nowrap">
      <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={2.25} />
      {compact ? 'سقي / صيانة' : 'تنبيه سقي / صيانة'}
    </span>
  );
}

/**
 * Compact 3-step lifecycle progress bar (جديد -> قيد المعالجة -> مكتمل).
 */
export function StatusProgressSteps({ status }: { status: RecordStatus }) {
  if (status === 'pending_review') {
    return (
      <div
        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700"
        aria-label="بانتظار المراجعة الأولية"
      >
        <ShieldAlert className="w-3.5 h-3.5 text-slate-600 shrink-0" />
        <span>بانتظار المراجعة الأولية من المشرف قبل الاعتماد الرسمي</span>
      </div>
    );
  }
  const currentIdx = status === 'new' ? 0 : status === 'in_progress' ? 1 : 2;
  const steps: Array<{ label: string; color: string }> = [
    { label: 'جديد', color: '#DC2626' },
    { label: 'قيد المعالجة', color: '#D97706' },
    { label: 'مكتمل', color: '#16A34A' },
  ];

  return (
    <div className="w-full" aria-label="مسار تقدم الحالة">
      <div className="flex items-center gap-1.5">
        {steps.map((step, idx) => {
          const active = idx <= currentIdx;
          const isCurrent = idx === currentIdx;
          return (
            <div key={step.label} className="flex-1 flex flex-col gap-1">
              <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500 ease-out"
                  style={{
                    width: active ? '100%' : '0%',
                    backgroundColor: active ? steps[currentIdx].color : '#D7E2DC',
                  }}
                />
              </div>
              <span
                className={`text-[10px] font-semibold transition-colors ${
                  isCurrent ? 'text-slate-900 font-bold' : 'text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackTitle = 'صورة ميدانية',
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string | undefined>(() =>
    src && !isStorageObjectPath(src) ? src : undefined
  );

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc(undefined);
      return;
    }
    if (!isStorageObjectPath(src)) {
      setResolvedSrc(src);
      return;
    }
    let cancelled = false;
    void getSignedAttachmentUrl(src).then((signed) => {
      if (!cancelled) {
        if (signed) setResolvedSrc(signed);
        else setFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 text-slate-400 border border-slate-200 ${className}`}
      >
        <ImageOff className="w-6 h-6 mb-1.5 opacity-60" />
        <span className="text-[11px] font-medium text-slate-500">
          {fallbackTitle}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
