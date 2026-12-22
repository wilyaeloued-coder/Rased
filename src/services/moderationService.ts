import { supabase } from '../lib/supabase';
import type {
  MunicipalityName,
  PillarCategory,
  RecordStatus,
  RejectedAttemptRecord,
  RejectionReasonCode,
  ModerationSource,
} from '../types/rasd';
import { REJECTION_REASON_TITLES } from '../types/rasd';
import {
  validateImageFileRules,
  validateReportSubmission,
  type ValidationInput,
} from '../utils/moderation';

export interface ImageVisionOutcome {
  decision: 'approved' | 'rejected' | 'fallback_manual_review';
  aiVerified: boolean;
  reasonCode?: RejectionReasonCode;
  message?: string;
}

export interface FullSubmissionModerationResult {
  allowed: boolean;
  assignedStatus: RecordStatus;
  requiresManualReviewNotice: boolean;
  manualReviewReason?: string;
  rejection?: {
    reasonCode: RejectionReasonCode;
    message: string;
  };
}

/**
 * Calls server-side Gemini Vision moderation (/api/moderate-image) when available,
 * and falls back to the Supabase `moderate-image` Edge Function (e.g. on static GitHub Pages).
 * If neither is available, returns `fallback_manual_review` so the report enters as `pending_review`.
 */
export async function verifyFieldImageWithVision(
  imageDataUrl: string,
  category: PillarCategory,
  title: string
): Promise<ImageVisionOutcome> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  const interpretVisionPayload = (data: {
    aiAvailable?: boolean;
    decision?: 'approved' | 'rejected';
    reasonCode?: RejectionReasonCode;
    reasonAr?: string;
  }): ImageVisionOutcome | null => {
    if (!data.aiAvailable) return null;
    if (data.decision === 'rejected') {
      return {
        decision: 'rejected',
        aiVerified: true,
        reasonCode: data.reasonCode || 'image_off_topic',
        message:
          data.reasonAr ||
          'يُقبل فقط البلاغ الرسمي الخاص بالنفايات أو الإنارة أو التشجير مع صورة مطابقة للموقع.',
      };
    }
    return {
      decision: 'approved',
      aiVerified: true,
    };
  };

  try {
    const res = await fetch('/api/moderate-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl, category, title }),
      signal: controller.signal,
    });

    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = (await res.json()) as {
        aiAvailable?: boolean;
        decision?: 'approved' | 'rejected';
        reasonCode?: RejectionReasonCode;
        reasonAr?: string;
      };
      const outcome = interpretVisionPayload(data);
      if (outcome) return outcome;
    }
  } catch {
    // Try Supabase Edge Function below
  } finally {
    window.clearTimeout(timer);
  }

  if (supabase) {
    try {
      const { data: fnData, error: fnErr } = await supabase.functions.invoke('moderate-image', {
        body: { imageDataUrl, category, title },
      });
      if (!fnErr && fnData && typeof fnData === 'object') {
        const outcome = interpretVisionPayload(
          fnData as {
            aiAvailable?: boolean;
            decision?: 'approved' | 'rejected';
            reasonCode?: RejectionReasonCode;
            reasonAr?: string;
          }
        );
        if (outcome) return outcome;
      }
    } catch {
      // Edge Function unavailable -> manual review fallback
    }
  }

  return {
    decision: 'fallback_manual_review',
    aiVerified: false,
    message: 'خدمة الفحص الآلي للصور غير مفعّلة حالياً؛ سيُحال البلاغ للمراجعة الأولية من المشرف.',
  };
}

/**
 * Full moderation gate executed before saving or sending any report.
 * - Rejects invalid location, test/gibberish, profanity, off-topic text, or non-field image.
 * - Logs sanitized rejection attempts (NEVER storing profane/raw words).
 * - If image cannot be verified automatically (no Vision AI or no image attached on citizen portal),
 *   assigns `status = 'pending_review'` so it never counts as official until supervisor approval.
 */
export async function moderateAndVerifySubmission(params: {
  input: ValidationInput;
  imageDataUrl?: string;
  source: ModerationSource;
  skipVisionCheck?: boolean;
  onRecordRejected?: (attempt: RejectedAttemptRecord) => Promise<void> | void;
}): Promise<FullSubmissionModerationResult> {
  const { input, imageDataUrl, source, skipVisionCheck = false, onRecordRejected } = params;

  const logSanitizedRejection = async (
    reasonCode: RejectionReasonCode,
    customLabel?: string
  ) => {
    if (!onRecordRejected) return;
    const category: PillarCategory =
      input.category && ['cleanliness', 'lighting', 'afforestation'].includes(input.category)
        ? input.category
        : 'cleanliness';
    const attempt: RejectedAttemptRecord = {
      id: `rej_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reasonCode,
      // Strictly never store raw user text or profanity; store safe generic reason label only
      reasonLabel:
        reasonCode === 'profanity_or_abuse'
          ? REJECTION_REASON_TITLES.profanity_or_abuse
          : (customLabel || REJECTION_REASON_TITLES[reasonCode]).slice(0, 180),
      category,
      municipality: input.municipality as MunicipalityName,
      neighborhood: input.neighborhood || 'غير محدد',
      source,
      hadImage: Boolean(imageDataUrl),
      visibility: 'wilaya',
      createdAt: new Date().toISOString(),
    };
    try {
      await onRecordRejected(attempt);
    } catch {
      // Non-blocking audit logging
    }
  };

  // Step 1: Strict Text + Location + Domain Validation
  const textCheck = validateReportSubmission(input);
  if (!textCheck.valid) {
    const code = textCheck.reasonCode || 'missing_domain_relevance';
    const msg =
      textCheck.message ||
      'يُقبل فقط البلاغ الرسمي الخاص بالنفايات أو الإنارة أو التشجير مع موقع واضح.';
    await logSanitizedRejection(code, REJECTION_REASON_TITLES[code]);
    return {
      allowed: false,
      assignedStatus: 'pending_review',
      requiresManualReviewNotice: false,
      rejection: { reasonCode: code, message: msg },
    };
  }

  const category = input.category as PillarCategory;

  // Admin modal with verified staff can create official operational records directly
  if (source === 'admin' && skipVisionCheck) {
    return {
      allowed: true,
      assignedStatus: 'new',
      requiresManualReviewNotice: false,
    };
  }

  // Step 2: Image Vision Verification (if an image was attached)
  if (imageDataUrl) {
    const vision = await verifyFieldImageWithVision(imageDataUrl, category, input.title);
    if (vision.decision === 'rejected') {
      const rCode = vision.reasonCode || 'image_off_topic';
      const rMsg =
        vision.message ||
        'يُقبل فقط البلاغ الرسمي الخاص بالنفايات أو الإنارة أو التشجير مع صورة مطابقة للموقع.';
      await logSanitizedRejection(rCode, REJECTION_REASON_TITLES[rCode]);
      return {
        allowed: false,
        assignedStatus: 'pending_review',
        requiresManualReviewNotice: false,
        rejection: { reasonCode: rCode, message: rMsg },
      };
    }

    if (vision.decision === 'fallback_manual_review') {
      return {
        allowed: true,
        assignedStatus: 'pending_review',
        requiresManualReviewNotice: true,
        manualReviewReason:
          'نظراً لعدم توفر الفحص الآلي للصورة حالياً، تم تسجيل بلاغك بحالة «بانتظار المراجعة الأولية» ولن يُعتمد كرسمي إلا بعد تأكيد المشرف.',
      };
    }

    return {
      allowed: true,
      assignedStatus: 'new',
      requiresManualReviewNotice: false,
    };
  }

  // Citizen submission without an attached photo enters pending_review for supervisor check
  if (source === 'citizen') {
    return {
      allowed: true,
      assignedStatus: 'pending_review',
      requiresManualReviewNotice: true,
      manualReviewReason:
        'تم تسجيل بلاغك بحالة «بانتظار المراجعة الأولية» لعدم إرفاق صورة مفحوصة آلياً، ولن يُعتمد كرسمي إلا بعد تأكيد المشرف.',
    };
  }

  return {
    allowed: true,
    assignedStatus: 'new',
    requiresManualReviewNotice: false,
  };
}

export { validateImageFileRules };
