import { ATTACHMENTS_BUCKET, supabase } from '../lib/supabase';
import { dataUrlToUploadBlob } from '../utils/image';
import { SEED_RECORDS } from '../data/seedData';
import {
  MUNICIPALITIES,
  STATUS_LABELS,
  type AuditActionType,
  type AuditLogEntry,
  type CleanlinessType,
  type FieldRecord,
  type LightingAxis,
  type LightingFaultType,
  type ModerationSource,
  type MunicipalityName,
  type PillarCategory,
  type PriorityLevel,
  type RecordStatus,
  type RejectedAttemptRecord,
  type RejectionReasonCode,
} from '../types/rasd';

const RECORDS_TABLE = 'field_records';
const AUDIT_TABLE = 'audit_logs';
const REJECTIONS_TABLE = 'moderation_rejections';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function ensureUuid(raw?: string): string {
  if (raw && UUID_RE.test(raw.trim())) {
    return raw.trim();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC4122 v4 fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function sanitizeCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '-').slice(0, 24);
  return cleaned.length >= 4 ? cleaned : `RSD-${Date.now().toString().slice(-4)}`;
}

function clampStr(val: string | undefined, minLen: number, maxLen: number, fallback: string): string {
  const s = (val ?? '').trim();
  if (s.length < minLen) return fallback.slice(0, maxLen);
  return s.slice(0, maxLen);
}

function clampNum(val: number | undefined, minVal: number, maxVal: number, fallback: number): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return fallback;
  return Math.min(maxVal, Math.max(minVal, val));
}

function toIso(val: unknown, fallback?: string): string {
  if (typeof val === 'string' && val.length >= 10) {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return fallback || new Date().toISOString();
}

export function isStorageObjectPath(val?: string | null): val is string {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  return (
    !trimmed.startsWith('http://') &&
    !trimmed.startsWith('https://') &&
    !trimmed.startsWith('data:') &&
    !trimmed.startsWith('blob:') &&
    !trimmed.startsWith('/')
  );
}

function sanitizeImageRef(val?: string): string | undefined {
  if (!val || typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  // Never store base64 blobs in PostgreSQL text columns
  if (trimmed.startsWith('data:')) return undefined;
  if (
    /^\/src\/assets\/.+/.test(trimmed) ||
    isStorageObjectPath(trimmed)
  ) {
    return trimmed;
  }
  return undefined;
}

// Signed URL in-memory cache (45 min TTL for 60 min signed URLs)
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

export async function getSignedAttachmentUrl(
  pathOrUrl?: string | null,
  options?: { expiresIn?: number; downloadName?: string; recordCode?: string }
): Promise<string | null> {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;

  if (!isStorageObjectPath(trimmed)) {
    return trimmed;
  }

  const downloadName = options?.downloadName;
  if (!downloadName) {
    const cached = signedUrlCache.get(trimmed);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }
  }

  if (!supabase) return null;
  const expiresIn = options?.expiresIn ?? 3600;

  try {
    const { data, error } = await supabase.storage
      .from(ATTACHMENTS_BUCKET)
      .createSignedUrl(
        trimmed,
        expiresIn,
        downloadName ? { download: downloadName } : undefined
      );

    if (!error && data?.signedUrl) {
      if (!downloadName) {
        signedUrlCache.set(trimmed, {
          url: data.signedUrl,
          expiresAt: Date.now() + Math.max(60, expiresIn - 600) * 1000,
        });
      }
      return data.signedUrl;
    }
  } catch {
    // Fallback below if Edge Function is deployed for public citizen tracking
  }

  // Fallback for citizen tracking via deployed Edge Function (uses service_role server-side)
  try {
    const { data: fnData, error: fnErr } = await supabase.functions.invoke('signed-attachment', {
      body: {
        path: trimmed,
        downloadName: downloadName || undefined,
        recordCode: options?.recordCode || undefined,
      },
    });
    if (!fnErr && fnData && typeof (fnData as { signedUrl?: unknown }).signedUrl === 'string') {
      const signed = (fnData as { signedUrl: string }).signedUrl;
      if (!downloadName) {
        signedUrlCache.set(trimmed, {
          url: signed,
          expiresAt: Date.now() + 40 * 60 * 1000,
        });
      }
      return signed;
    }
  } catch {
    // Edge Function not deployed or unavailable
  }

  return null;
}

function normalizeMunicipality(raw: unknown): MunicipalityName {
  if (typeof raw === 'string' && MUNICIPALITIES.includes(raw as MunicipalityName)) {
    return raw as MunicipalityName;
  }
  return 'الوادي';
}

function normalizeCategory(raw: unknown): PillarCategory {
  if (raw === 'cleanliness' || raw === 'lighting' || raw === 'afforestation') return raw;
  return 'cleanliness';
}

function normalizeStatus(raw: unknown): RecordStatus {
  if (
    raw === 'pending_review' ||
    raw === 'new' ||
    raw === 'in_progress' ||
    raw === 'completed'
  ) {
    return raw;
  }
  return 'new';
}

function normalizePriority(raw: unknown): PriorityLevel {
  if (raw === 'urgent' || raw === 'medium' || raw === 'normal') return raw;
  return 'medium';
}

function mapRowToFieldRecord(row: Record<string, unknown>): FieldRecord {
  const reportedAt = toIso(row.reported_at ?? row.reportedAt ?? row.created_at ?? row.createdAt);
  const updatedAt = toIso(row.updated_at ?? row.updatedAt, reportedAt);
  const beforeImage =
    typeof (row.before_image ?? row.beforeImage) === 'string' &&
    String(row.before_image ?? row.beforeImage).trim()
      ? String(row.before_image ?? row.beforeImage).trim()
      : undefined;
  const afterImage =
    typeof (row.after_image ?? row.afterImage) === 'string' &&
    String(row.after_image ?? row.afterImage).trim()
      ? String(row.after_image ?? row.afterImage).trim()
      : undefined;

  const hasBefore =
    typeof (row.has_before_image ?? row.hasBeforeImage) === 'boolean'
      ? Boolean(row.has_before_image ?? row.hasBeforeImage)
      : Boolean(beforeImage);
  const hasAfter =
    typeof (row.has_after_image ?? row.hasAfterImage) === 'boolean'
      ? Boolean(row.has_after_image ?? row.hasAfterImage)
      : Boolean(afterImage);

  return {
    id: String(row.id || ''),
    code: String(row.code || ''),
    category: normalizeCategory(row.category),
    title: String(row.title || ''),
    municipality: normalizeMunicipality(row.municipality),
    neighborhood: String(row.neighborhood || ''),
    street: String(row.street || ''),
    lat: Number(row.lat) || 33.3683,
    lng: Number(row.lng) || 6.8674,
    status: normalizeStatus(row.status),
    priority: normalizePriority(row.priority),
    assignedTeam: String(row.assigned_team ?? row.assignedTeam ?? 'وحدة التدخل الميداني'),
    reportedAt,
    updatedAt,
    notes: String(row.notes || ''),
    visibility: 'wilaya',
    ownerId:
      typeof (row.owner_id ?? row.ownerId) === 'string'
        ? String(row.owner_id ?? row.ownerId)
        : undefined,
    beforeImage,
    afterImage,
    hasBeforeImage: hasBefore || undefined,
    hasAfterImage: hasAfter || undefined,
    cleanlinessType: (row.cleanliness_type ?? row.cleanlinessType) as CleanlinessType | undefined,
    lightingFaultType: (row.lighting_fault_type ?? row.lightingFaultType) as
      | LightingFaultType
      | undefined,
    lightingAxis: (row.lighting_axis ?? row.lightingAxis) as LightingAxis | undefined,
    affectedPolesCount:
      typeof (row.affected_poles_count ?? row.affectedPolesCount) === 'number'
        ? Number(row.affected_poles_count ?? row.affectedPolesCount)
        : undefined,
    treeSpecies:
      typeof (row.tree_species ?? row.treeSpecies) === 'string'
        ? String(row.tree_species ?? row.treeSpecies)
        : undefined,
    plantedCount:
      typeof (row.planted_count ?? row.plantedCount) === 'number'
        ? Number(row.planted_count ?? row.plantedCount)
        : undefined,
    survivingCount:
      typeof (row.surviving_count ?? row.survivingCount) === 'number'
        ? Number(row.surviving_count ?? row.survivingCount)
        : undefined,
    lastIrrigationDate:
      typeof (row.last_irrigation_date ?? row.lastIrrigationDate) === 'string'
        ? String(row.last_irrigation_date ?? row.lastIrrigationDate)
        : undefined,
    needsMaintenance:
      typeof (row.needs_maintenance ?? row.needsMaintenance) === 'boolean'
        ? Boolean(row.needs_maintenance ?? row.needsMaintenance)
        : undefined,
    maintenanceReason:
      typeof (row.maintenance_reason ?? row.maintenanceReason) === 'string'
        ? String(row.maintenance_reason ?? row.maintenanceReason)
        : undefined,
  };
}

function buildRecordInsertPayload(
  record: FieldRecord,
  recordId: string,
  ownerId: string | null,
  beforeStoragePath?: string
) {
  const nowIso = new Date().toISOString();
  const payload: Record<string, unknown> = {
    id: recordId,
    code: sanitizeCode(record.code),
    category: record.category,
    title: clampStr(record.title, 3, 180, 'رصد ميداني'),
    municipality: record.municipality,
    neighborhood: clampStr(record.neighborhood, 2, 80, 'وسط المدينة'),
    street: clampStr(record.street, 2, 200, `${record.neighborhood} — بلدية ${record.municipality}`),
    lat: clampNum(record.lat, 20, 38, 33.3683),
    lng: clampNum(record.lng, -2, 12, 6.8674),
    status: record.status,
    priority: record.priority,
    assigned_team: clampStr(record.assignedTeam, 2, 140, 'وحدة التدخل الميداني'),
    reported_at: clampStr(record.reportedAt, 10, 40, nowIso),
    updated_at: nowIso,
    notes: (record.notes ?? '').trim().slice(0, 1000),
    visibility: 'wilaya',
    has_before_image: Boolean(beforeStoragePath || record.hasBeforeImage),
    has_after_image: Boolean(record.hasAfterImage),
  };

  if (ownerId && UUID_RE.test(ownerId)) {
    payload.owner_id = ownerId;
  }

  const safeBefore = beforeStoragePath || sanitizeImageRef(record.beforeImage);
  const safeAfter = sanitizeImageRef(record.afterImage);
  if (safeBefore) {
    payload.before_image = safeBefore;
    payload.has_before_image = true;
  }
  if (safeAfter) {
    payload.after_image = safeAfter;
    payload.has_after_image = true;
  }

  if (record.category === 'cleanliness' && record.cleanlinessType) {
    payload.cleanliness_type = record.cleanlinessType;
  }
  if (record.category === 'lighting') {
    if (record.lightingFaultType) payload.lighting_fault_type = record.lightingFaultType;
    if (record.lightingAxis) payload.lighting_axis = record.lightingAxis;
    if (typeof record.affectedPolesCount === 'number') {
      payload.affected_poles_count = clampNum(Math.round(record.affectedPolesCount), 0, 5000, 1);
    }
  }
  if (record.category === 'afforestation') {
    if (record.treeSpecies) payload.tree_species = record.treeSpecies.trim().slice(0, 120);
    const planted = clampNum(Math.round(record.plantedCount ?? 0), 0, 100000, 0);
    const surviving = Math.min(
      planted,
      clampNum(Math.round(record.survivingCount ?? 0), 0, 100000, 0)
    );
    payload.planted_count = planted;
    payload.surviving_count = surviving;
    if (record.lastIrrigationDate) {
      payload.last_irrigation_date = record.lastIrrigationDate.trim().slice(0, 20);
    }
    if (typeof record.needsMaintenance === 'boolean') {
      payload.needs_maintenance = record.needsMaintenance;
    }
    if (record.maintenanceReason) {
      payload.maintenance_reason = record.maintenanceReason.trim().slice(0, 240);
    }
  }

  return payload;
}

/**
 * Ensures we have an authenticated Supabase user ID (real staff user OR anonymous citizen session)
 * so Storage paths always obey `USER_ID/REPORT_ID/filename` and RLS owner rules.
 */
async function resolveActorUid(explicitUid?: string): Promise<string | null> {
  if (explicitUid && UUID_RE.test(explicitUid)) return explicitUid;
  if (!supabase) return null;

  try {
    const { data } = await supabase.auth.getUser();
    if (data.user?.id) return data.user.id;

    const { data: anonData, error: anonErr } = await supabase.auth.signInAnonymously();
    if (!anonErr && anonData.user?.id) {
      return anonData.user.id;
    }
  } catch {
    // Anonymous auth may be disabled; caller can fall back to Edge Function
  }
  return null;
}

async function uploadAttachmentBlob(
  userId: string,
  reportId: string,
  slot: 'before' | 'after',
  dataUrl: string
): Promise<string> {
  if (!supabase) {
    throw new Error('عميل Supabase غير مهيأ.');
  }
  const { blob, contentType, ext } = dataUrlToUploadBlob(dataUrl);
  const safeUser = userId.replace(/[^a-zA-Z0-9-]/g, '');
  const safeReport = reportId.replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `${slot}-${Date.now()}.${ext}`;
  const storagePath = `${safeUser}/${safeReport}/${filename}`;

  const { error } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .upload(storagePath, blob, {
      contentType,
      upsert: false,
      cacheControl: '3600',
    });

  if (error) {
    throw new Error(`تعذر رفع الصورة إلى مساحة التخزين الخاصة: ${error.message}`);
  }
  return storagePath;
}

async function tryWriteFallbackAuditLog(
  actorUid: string | null,
  actorName: string,
  action: AuditActionType,
  recordId: string,
  recordCode: string,
  summary: string
): Promise<void> {
  if (!supabase || !actorUid) return;
  try {
    // If database-level triggers handle audit_logs (recommended & enforced by our SQL migration),
    // client INSERTs are either unnecessary or denied by RLS; swallow any denial safely.
    await supabase.from(AUDIT_TABLE).insert({
      id: ensureUuid(),
      actor_uid: actorUid,
      actor_name: clampStr(actorName, 1, 100, 'مستخدم المنظومة'),
      action,
      record_id: UUID_RE.test(recordId) ? recordId : null,
      record_code: clampStr(recordCode, 1, 24, 'RSD'),
      summary: clampStr(summary, 2, 280, 'عملية ميدانية مسجلة'),
      visibility: 'wilaya',
    });
  } catch {
    // Managed by DB triggers
  }
}

export async function fetchFieldRecords(): Promise<FieldRecord[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('public_field_records')
    .select('*')
    .order('reported_at', { ascending: false })
    .limit(250);

  if (error) {
    throw new Error(error.message);
  }
  return (data || []).map((row) => mapRowToFieldRecord(row as Record<string, unknown>));
}

export function subscribeFieldRecords(
  onData: (records: FieldRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!supabase) {
    return () => {};
  }

  let active = true;

  const load = async () => {
    try {
      const items = await fetchFieldRecords();
      if (active) onData(items);
    } catch (err) {
      if (active) onError(err instanceof Error ? err : new Error('تعذر جلب البلاغات.'));
    }
  };

  void load();

  const channel = supabase
    .channel(`field_records_live_${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: RECORDS_TABLE },
      () => {
        void load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    void supabase?.removeChannel(channel);
  };
}

export function subscribeAuditLogs(
  onData: (logs: AuditLogEntry[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!supabase) return () => {};

  let active = true;

  const load = async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from(AUDIT_TABLE)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(150);

    if (error) {
      if (active) onError(new Error(error.message));
      return;
    }

    if (!active) return;
    const mapped: AuditLogEntry[] = (data || []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id || ''),
        actorUid: String(r.actor_uid ?? r.actorUid ?? ''),
        actorName: String(r.actor_name ?? r.actorName ?? 'مستخدم المنظومة'),
        action: String(r.action || 'status_update') as AuditActionType,
        recordId: String(r.record_id ?? r.recordId ?? ''),
        recordCode: String(r.record_code ?? r.recordCode ?? ''),
        summary: String(r.summary || ''),
        visibility: 'wilaya',
        createdAt: toIso(r.created_at ?? r.createdAt),
      };
    });
    onData(mapped);
  };

  void load();

  const channel = supabase
    .channel(`audit_logs_live_${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: AUDIT_TABLE },
      () => {
        void load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    void supabase?.removeChannel(channel);
  };
}

export async function createFieldRecordInCloud(
  record: FieldRecord,
  actorUid: string,
  actorName: string,
  beforeDataUrl?: string
): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase غير مهيأ.');
  }

  const recordId = ensureUuid(record.id);
  let beforeStoragePath: string | undefined;

  if (beforeDataUrl && beforeDataUrl.startsWith('data:image/')) {
    beforeStoragePath = await uploadAttachmentBlob(actorUid, recordId, 'before', beforeDataUrl);
  }

  const payload = buildRecordInsertPayload(record, recordId, actorUid, beforeStoragePath);
  const { error } = await supabase.from(RECORDS_TABLE).insert(payload);

  if (error) {
    throw new Error(`تعذر حفظ البلاغ في قاعدة البيانات: ${error.message}`);
  }

  await tryWriteFallbackAuditLog(
    actorUid,
    actorName,
    'create',
    recordId,
    record.code,
    `تسجيل بلاغ جديد (${record.municipality} - ${record.neighborhood}): ${record.title}`
  );

  return recordId;
}

/**
 * Public citizen submission:
 * 1) Uses Supabase Anonymous Auth session (if enabled) + direct insert/storage upload (`USER_ID/REPORT_ID/filename`),
 * 2) Falls back seamlessly to deployed `citizen-portal` Edge Function if anonymous auth is disabled on Supabase.
 */
export async function createCitizenReportInCloud(
  record: FieldRecord,
  beforeDataUrl?: string
): Promise<{ id: string; beforePath?: string }> {
  if (!supabase) {
    throw new Error('Supabase غير مهيأ.');
  }

  const recordId = ensureUuid(record.id);
  const citizenStatus: RecordStatus =
    record.status === 'pending_review' ? 'pending_review' : 'new';

  const actorUid = await resolveActorUid();
  let directInsertError = '';

  if (actorUid) {
    let beforeStoragePath: string | undefined;
    if (beforeDataUrl && beforeDataUrl.startsWith('data:image/')) {
      try {
        beforeStoragePath = await uploadAttachmentBlob(actorUid, recordId, 'before', beforeDataUrl);
      } catch (uploadErr) {
        console.warn('Direct storage upload failed, continuing carefully:', uploadErr);
      }
    }

    const citizenRecord: FieldRecord = {
      ...record,
      id: recordId,
      status: citizenStatus,
      afterImage: undefined,
      hasAfterImage: false,
      hasBeforeImage: Boolean(beforeStoragePath),
    };

    const payload = buildRecordInsertPayload(citizenRecord, recordId, actorUid, beforeStoragePath);
    delete payload.after_image;
    payload.has_after_image = false;

    const { error } = await supabase.from(RECORDS_TABLE).insert(payload);
    if (!error) {
      return { id: recordId, beforePath: beforeStoragePath };
    }
    directInsertError = error.message;
  }

  // Fallback to Edge Function for public submissions when anonymous client session is disabled
  const { data: fnData, error: fnErr } = await supabase.functions.invoke('citizen-portal', {
    body: {
      record: {
        ...record,
        id: recordId,
        status: citizenStatus,
      },
      beforeImageDataUrl:
        beforeDataUrl && beforeDataUrl.startsWith('data:image/') ? beforeDataUrl : undefined,
    },
  });

  if (fnErr) {
    const edgeMessage = fnErr.message || 'رفضت خدمة استقبال البلاغ الطلب.';
    throw new Error(
      `فشل الحفظ عبر خدمة استقبال البلاغ: ${edgeMessage}${directInsertError ? `؛ وفشل الإدراج المباشر أيضاً: ${directInsertError}` : ''}`
    );
  }

  const resObj = (fnData || {}) as { ok?: boolean; id?: string; beforePath?: string; error?: string };
  if (resObj.ok !== true || typeof resObj.id !== 'string' || !UUID_RE.test(resObj.id)) {
    const responseMessage = typeof resObj.error === 'string' ? resObj.error : 'لم تُرجع الخدمة تأكيداً صالحاً أو معرّف بلاغ.';
    throw new Error(
      `لم يتم تأكيد حفظ البلاغ: ${responseMessage}${directInsertError ? `؛ وفشل الإدراج المباشر أيضاً: ${directInsertError}` : ''}`
    );
  }
  return { id: resObj.id, beforePath: resObj.beforePath };
}

export async function getFieldRecordByCodeFromCloud(
  code: string
): Promise<FieldRecord | null> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode || !supabase) return null;

  try {
    const { data, error } = await supabase
      .from('public_field_records')
      .select('*')
      .eq('code', cleanCode)
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;
    return mapRowToFieldRecord(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function getFieldMediaFromCloud(
  recordOrId: FieldRecord | string,
  slot: 'before' | 'after'
): Promise<string | null> {
  if (!supabase) return null;

  let pathOrUrl: string | undefined;
  let recordCode: string | undefined;

  if (typeof recordOrId !== 'string') {
    recordCode = recordOrId.code;
    pathOrUrl = slot === 'before' ? recordOrId.beforeImage : recordOrId.afterImage;
  }

  if (!pathOrUrl) {
    const id = typeof recordOrId === 'string' ? recordOrId : recordOrId.id;
    const col = slot === 'before' ? 'before_image' : 'after_image';
    const { data } = await supabase
      .from('public_field_records')
      .select(`code, ${col}`)
      .eq('id', id)
      .maybeSingle();

    if (data) {
      const row = data as Record<string, unknown>;
      recordCode = typeof row.code === 'string' ? row.code : recordCode;
      const val = row[col];
      if (typeof val === 'string' && val.trim()) {
        pathOrUrl = val.trim();
      }
    }
  }

  if (!pathOrUrl) return null;
  return getSignedAttachmentUrl(pathOrUrl, { recordCode });
}

export async function saveFieldMediaInCloud(
  recordId: string,
  slot: 'before' | 'after',
  dataUrl: string,
  actorUid?: string
): Promise<{ storagePath: string; signedUrl: string | null }> {
  if (!supabase) {
    throw new Error('Supabase غير مهيأ.');
  }

  const uid = await resolveActorUid(actorUid);
  if (!uid) {
    throw new Error('يرجى تسجيل الدخول لرفع الصور إلى مساحة التخزين الخاصة.');
  }

  const storagePath = await uploadAttachmentBlob(uid, recordId, slot, dataUrl);
  const updatePayload: Record<string, unknown> =
    slot === 'before'
      ? {
          before_image: storagePath,
          has_before_image: true,
          updated_at: new Date().toISOString(),
        }
      : {
          after_image: storagePath,
          has_after_image: true,
          updated_at: new Date().toISOString(),
        };

  const { error } = await supabase
    .from(RECORDS_TABLE)
    .update(updatePayload)
    .eq('id', recordId);

  if (error) {
    throw new Error(`تم رفع الصورة لكن تعذر ربطها بالبلاغ: ${error.message}`);
  }

  const signedUrl = await getSignedAttachmentUrl(storagePath);
  return { storagePath, signedUrl };
}

export async function updateFieldRecordStatusInCloud(
  record: FieldRecord,
  newStatus: RecordStatus,
  actorUid: string,
  actorName: string
): Promise<void> {
  if (!supabase) throw new Error('Supabase غير مهيأ.');

  const { error } = await supabase
    .from(RECORDS_TABLE)
    .update({
      status: newStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('id', record.id);

  if (error) {
    throw new Error(error.message);
  }

  await tryWriteFallbackAuditLog(
    actorUid,
    actorName,
    'status_update',
    record.id,
    record.code,
    `تغيير حالة السجل من "${STATUS_LABELS[record.status]}" إلى "${STATUS_LABELS[newStatus]}"`
  );
}

export async function updateFieldRecordDetailsInCloud(
  record: FieldRecord,
  updates: { status?: RecordStatus; notes?: string; assignedTeam?: string },
  isAdmin: boolean,
  actorUid: string,
  actorName: string
): Promise<void> {
  if (!supabase) throw new Error('Supabase غير مهيأ.');

  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  const changesSummary: string[] = [];

  if (updates.status && updates.status !== record.status) {
    payload.status = updates.status;
    changesSummary.push(
      `تغيير الحالة من "${STATUS_LABELS[record.status]}" إلى "${STATUS_LABELS[updates.status]}"`
    );
  }
  if (typeof updates.notes === 'string') {
    const nextNotes = updates.notes.trim().slice(0, 1000);
    if (nextNotes !== (record.notes || '').trim()) {
      payload.notes = nextNotes;
      changesSummary.push('تحديث الملاحظة / التوجيه الإداري');
    }
  }
  // Only admins are permitted to mutate assigned_team (enforced by RLS too)
  if (isAdmin && typeof updates.assignedTeam === 'string') {
    const nextTeam = clampStr(updates.assignedTeam, 2, 140, record.assignedTeam);
    if (nextTeam !== record.assignedTeam) {
      payload.assigned_team = nextTeam;
      changesSummary.push(`تعديل الفرقة المكلفة إلى "${nextTeam}"`);
    }
  }

  if (changesSummary.length === 0) return;

  const { error } = await supabase
    .from(RECORDS_TABLE)
    .update(payload)
    .eq('id', record.id);

  if (error) {
    throw new Error(error.message);
  }

  await tryWriteFallbackAuditLog(
    actorUid,
    actorName,
    'status_update',
    record.id,
    record.code,
    changesSummary.join(' · ')
  );
}

export async function deleteFieldRecordInCloud(
  record: FieldRecord,
  isAdmin: boolean,
  actorUid: string,
  actorName: string
): Promise<void> {
  if (!supabase) throw new Error('Supabase غير مهيأ.');
  if (!isAdmin) {
    throw new Error('حذف البلاغات متاح للمسؤول العام (admin) فقط.');
  }

  // Clean up attached private files in rased-attachments best-effort
  const pathsToRemove = [record.beforeImage, record.afterImage].filter(isStorageObjectPath);
  if (pathsToRemove.length > 0) {
    await supabase.storage.from(ATTACHMENTS_BUCKET).remove(pathsToRemove).catch(() => {});
  }

  const { error } = await supabase
    .from(RECORDS_TABLE)
    .delete()
    .eq('id', record.id);

  if (error) {
    throw new Error(error.message);
  }

  await tryWriteFallbackAuditLog(
    actorUid,
    actorName,
    'delete',
    record.id,
    record.code,
    `حذف السجل الميداني (${record.municipality}): ${record.title}`
  );
}

export async function clearAllFieldRecordsInCloud(
  records: FieldRecord[],
  isAdmin: boolean,
  actorUid: string,
  actorName: string
): Promise<number> {
  if (!supabase) throw new Error('Supabase غير مهيأ.');
  if (!isAdmin) {
    throw new Error('تفريغ قاعدة البيانات متاح للمسؤول العام (admin) فقط.');
  }
  if (records.length === 0) return 0;

  const storagePaths = records
    .flatMap((r) => [r.beforeImage, r.afterImage])
    .filter(isStorageObjectPath);
  if (storagePaths.length > 0) {
    await supabase.storage.from(ATTACHMENTS_BUCKET).remove(storagePaths).catch(() => {});
  }

  const ids = records.map((r) => r.id).filter(Boolean);
  const { error } = await supabase
    .from(RECORDS_TABLE)
    .delete()
    .in('id', ids);

  if (error) {
    throw new Error(error.message);
  }

  await tryWriteFallbackAuditLog(
    actorUid,
    actorName,
    'delete',
    'all_records',
    'CLEAR-ALL',
    `تفريغ قاعدة البيانات (${records.length} سجلاً) لبدء العمل الفعلي`
  );

  return records.length;
}

export async function seedInitialRecordsToSupabase(
  actorUid: string,
  actorName: string
): Promise<number> {
  if (!supabase) throw new Error('Supabase غير مهيأ.');
  const curated = SEED_RECORDS.slice(0, 10);
  const rows = curated.map((rec) => buildRecordInsertPayload(rec, ensureUuid(rec.id), actorUid));
  const { error } = await supabase.from(RECORDS_TABLE).insert(rows);
  if (error) {
    throw new Error(error.message);
  }

  await tryWriteFallbackAuditLog(
    actorUid,
    actorName,
    'seed',
    'initial_seed',
    'SEED-10',
    `استيراد ${curated.length} سجلات ميدانية نموذجية لولاية الوادي لبدء التشغيل`
  );

  return curated.length;
}

export async function logRejectedAttemptInCloud(
  attempt: RejectedAttemptRecord
): Promise<void> {
  if (!supabase) return;

  const { error } = await supabase.from(REJECTIONS_TABLE).insert({
    id: ensureUuid(attempt.id),
    reason_code: attempt.reasonCode,
    reason_label: clampStr(attempt.reasonLabel, 2, 180, 'محاولة مرفوضة بموجب شروط القبول'),
    category: attempt.category,
    municipality: attempt.municipality,
    neighborhood: clampStr(attempt.neighborhood, 2, 80, 'وسط المدينة'),
    source: attempt.source,
    had_image: Boolean(attempt.hadImage),
    visibility: 'wilaya',
  });

  if (error) {
    // Non-blocking fallback when anonymous moderation_rejections insert is routed via Edge Function
    await supabase.functions
      .invoke('citizen-portal', {
        body: { rejectionAttempt: attempt },
      })
      .catch(() => {});
  }
}

export function subscribeRejectedAttempts(
  onData: (items: RejectedAttemptRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!supabase) return () => {};

  let active = true;

  const load = async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from(REJECTIONS_TABLE)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(150);

    if (error) {
      if (active) onError(new Error(error.message));
      return;
    }

    if (!active) return;
    const items: RejectedAttemptRecord[] = (data || []).map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: String(r.id || ''),
        reasonCode: String(r.reason_code ?? r.reasonCode ?? 'off_topic_content') as RejectionReasonCode,
        reasonLabel: String(r.reason_label ?? r.reasonLabel ?? ''),
        category: normalizeCategory(r.category),
        municipality: normalizeMunicipality(r.municipality),
        neighborhood: String(r.neighborhood || ''),
        source: ((r.source === 'admin' ? 'admin' : 'citizen') as ModerationSource),
        hadImage: Boolean(r.had_image ?? r.hadImage),
        visibility: 'wilaya',
        createdAt: toIso(r.created_at ?? r.createdAt),
      };
    });
    onData(items);
  };

  void load();

  const channel = supabase
    .channel(`moderation_rejections_live_${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: REJECTIONS_TABLE },
      () => {
        void load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    void supabase?.removeChannel(channel);
  };
}
