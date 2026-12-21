import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { SEED_RECORDS } from '../data/seedData';
import type {
  AuditActionType,
  AuditLogEntry,
  FieldRecord,
  PillarCategory,
  RecordStatus,
  RejectedAttemptRecord,
  RejectionReasonCode,
  ModerationSource,
  MunicipalityName,
} from '../types/rasd';
import { STATUS_LABELS } from '../types/rasd';

const RECORDS_COL = 'field_records';
const AUDIT_COL = 'audit_logs';
const REJECTIONS_COL = 'moderation_rejections';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `rec_${Date.now()}`;
}

function sanitizeCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '-').slice(0, 24);
  return cleaned.length >= 4 ? cleaned : `RSD-${Date.now().toString().slice(-4)}`;
}

function sanitizeSafeImageUrl(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (trimmed.length === 0 || trimmed.length > 500) return undefined;
  // Never persist base64 data URLs directly on parent FieldRecord documents (use /media subcollection)
  if (/^\/src\/assets\/.+/.test(trimmed) || /^https:\/\/.+/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

const VALID_CLOUD_MEDIA_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_CLOUD_MEDIA_LEN = 220000;

function isValidCloudMediaDataUrl(dataUrl?: string): dataUrl is string {
  return (
    typeof dataUrl === 'string' &&
    dataUrl.length >= 20 &&
    dataUrl.length <= MAX_CLOUD_MEDIA_LEN &&
    VALID_CLOUD_MEDIA_RE.test(dataUrl)
  );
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

function tsToIso(val: unknown, fallback?: string): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length >= 10) {
    return val;
  }
  return fallback || new Date().toISOString();
}

function mapDocToFieldRecord(id: string, data: DocumentData): FieldRecord {
  const reportedAt = tsToIso(data.reportedAt);
  const updatedAt = tsToIso(data.updatedAt, reportedAt);
  return {
    id,
    code: String(data.code || ''),
    category: data.category,
    title: String(data.title || ''),
    municipality: data.municipality,
    neighborhood: String(data.neighborhood || ''),
    street: String(data.street || ''),
    lat: Number(data.lat) || 33.3683,
    lng: Number(data.lng) || 6.8674,
    status: data.status,
    priority: data.priority,
    assignedTeam: String(data.assignedTeam || ''),
    reportedAt,
    updatedAt,
    notes: String(data.notes || ''),
    visibility: 'wilaya',
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    beforeImage: typeof data.beforeImage === 'string' && data.beforeImage ? data.beforeImage : undefined,
    afterImage: typeof data.afterImage === 'string' && data.afterImage ? data.afterImage : undefined,
    hasBeforeImage: typeof data.hasBeforeImage === 'boolean' ? data.hasBeforeImage : undefined,
    hasAfterImage: typeof data.hasAfterImage === 'boolean' ? data.hasAfterImage : undefined,
    cleanlinessType: data.cleanlinessType,
    lightingFaultType: data.lightingFaultType,
    lightingAxis: data.lightingAxis,
    affectedPolesCount: typeof data.affectedPolesCount === 'number' ? data.affectedPolesCount : undefined,
    treeSpecies: typeof data.treeSpecies === 'string' ? data.treeSpecies : undefined,
    plantedCount: typeof data.plantedCount === 'number' ? data.plantedCount : undefined,
    survivingCount: typeof data.survivingCount === 'number' ? data.survivingCount : undefined,
    lastIrrigationDate: typeof data.lastIrrigationDate === 'string' ? data.lastIrrigationDate : undefined,
    needsMaintenance: typeof data.needsMaintenance === 'boolean' ? data.needsMaintenance : undefined,
    maintenanceReason: typeof data.maintenanceReason === 'string' ? data.maintenanceReason : undefined,
  };
}

function buildRecordPayload(record: FieldRecord, ownerId: string) {
  const base: Record<string, unknown> = {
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
    assignedTeam: clampStr(record.assignedTeam, 2, 140, 'وحدة التدخل الميداني'),
    reportedAt: clampStr(record.reportedAt, 10, 40, new Date().toISOString()),
    notes: (record.notes ?? '').trim().slice(0, 1000),
    visibility: 'wilaya',
    ownerId: sanitizeId(ownerId),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const beforeUrl = sanitizeSafeImageUrl(record.beforeImage);
  const afterUrl = sanitizeSafeImageUrl(record.afterImage);
  if (beforeUrl) base.beforeImage = beforeUrl;
  if (afterUrl) base.afterImage = afterUrl;
  if (record.hasBeforeImage === true) base.hasBeforeImage = true;
  if (record.hasAfterImage === true) base.hasAfterImage = true;

  if (record.category === 'cleanliness' && record.cleanlinessType) {
    base.cleanlinessType = record.cleanlinessType;
  }
  if (record.category === 'lighting') {
    if (record.lightingFaultType) base.lightingFaultType = record.lightingFaultType;
    if (record.lightingAxis) base.lightingAxis = record.lightingAxis;
    if (typeof record.affectedPolesCount === 'number') {
      base.affectedPolesCount = clampNum(Math.round(record.affectedPolesCount), 0, 5000, 1);
    }
  }
  if (record.category === 'afforestation') {
    if (record.treeSpecies) base.treeSpecies = record.treeSpecies.trim().slice(0, 120);
    const planted = clampNum(Math.round(record.plantedCount ?? 0), 0, 100000, 0);
    const surviving = Math.min(planted, clampNum(Math.round(record.survivingCount ?? 0), 0, 100000, 0));
    base.plantedCount = planted;
    base.survivingCount = surviving;
    if (record.lastIrrigationDate) base.lastIrrigationDate = record.lastIrrigationDate.trim().slice(0, 20);
    if (typeof record.needsMaintenance === 'boolean') base.needsMaintenance = record.needsMaintenance;
    if (record.maintenanceReason) base.maintenanceReason = record.maintenanceReason.trim().slice(0, 240);
  }

  return base;
}

function buildAuditPayload(
  actorUid: string,
  actorName: string,
  action: AuditActionType,
  recordId: string,
  recordCode: string,
  summary: string
) {
  return {
    actorUid: sanitizeId(actorUid),
    actorName: clampStr(actorName, 1, 100, 'مستخدم المنظومة'),
    action,
    recordId: sanitizeId(recordId),
    recordCode: clampStr(recordCode, 1, 24, 'RSD'),
    summary: clampStr(summary, 2, 280, 'عملية ميدانية مسجلة'),
    visibility: 'wilaya',
    createdAt: serverTimestamp(),
  };
}

export function subscribeFieldRecords(
  onData: (records: FieldRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  // Always include explicit visibility filter and bounded limit
  const q = query(
    collection(db, RECORDS_COL),
    where('visibility', '==', 'wilaya'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => mapDocToFieldRecord(d.id, d.data()));
      items.sort((a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, RECORDS_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeAuditLogs(
  onData: (logs: AuditLogEntry[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, AUDIT_COL),
    where('visibility', '==', 'wilaya'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: AuditLogEntry[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          actorUid: String(data.actorUid || ''),
          actorName: String(data.actorName || ''),
          action: data.action as AuditActionType,
          recordId: String(data.recordId || ''),
          recordCode: String(data.recordCode || ''),
          summary: String(data.summary || ''),
          visibility: 'wilaya',
          createdAt: tsToIso(data.createdAt),
        };
      });
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, AUDIT_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function createFieldRecordInCloud(
  record: FieldRecord,
  actorUid: string,
  actorName: string,
  beforeDataUrl?: string
): Promise<string> {
  const docId = sanitizeId(
    record.id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const validMedia = isValidCloudMediaDataUrl(beforeDataUrl) ? beforeDataUrl : undefined;
  try {
    const payload = buildRecordPayload(
      { ...record, ...(validMedia ? { hasBeforeImage: true } : {}) },
      actorUid
    );
    const batch = writeBatch(db);
    batch.set(doc(db, RECORDS_COL, docId), payload);
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    batch.set(
      doc(db, AUDIT_COL, logId),
      buildAuditPayload(
        actorUid,
        actorName,
        'create',
        docId,
        record.code,
        `تسجيل بلاغ جديد (${record.municipality} - ${record.neighborhood}): ${record.title}`
      )
    );
    await batch.commit();

    if (validMedia) {
      try {
        await setDoc(doc(db, RECORDS_COL, docId, 'media', 'before'), {
          slot: 'before',
          dataUrl: validMedia,
          updatedAt: serverTimestamp(),
        });
      } catch (mediaErr) {
        console.warn('تم حفظ البلاغ لكن تعذر رفع الصورة المرفقة:', mediaErr);
      }
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${RECORDS_COL}/${docId}`);
  }
}

/**
 * Public citizen submission (no Google login required).
 * Enforces ownerId = 'citizen', status in ['new', 'pending_review'], and never writes afterImage or audit_logs.
 */
export async function createCitizenReportInCloud(
  record: FieldRecord,
  beforeDataUrl?: string
): Promise<string> {
  const docId = sanitizeId(
    record.id || `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  const validMedia = isValidCloudMediaDataUrl(beforeDataUrl) ? beforeDataUrl : undefined;
  const citizenStatus: RecordStatus =
    record.status === 'pending_review' ? 'pending_review' : 'new';
  try {
    const citizenRecord: FieldRecord = {
      ...record,
      status: citizenStatus,
      afterImage: undefined,
      hasAfterImage: undefined,
      hasBeforeImage: validMedia ? true : undefined,
    };
    const payload = buildRecordPayload(citizenRecord, 'citizen');
    delete payload.afterImage;
    delete payload.hasAfterImage;
    if (!validMedia) {
      delete payload.hasBeforeImage;
    }

    await setDoc(doc(db, RECORDS_COL, docId), payload);

    if (validMedia) {
      try {
        await setDoc(doc(db, RECORDS_COL, docId, 'media', 'before'), {
          slot: 'before',
          dataUrl: validMedia,
          updatedAt: serverTimestamp(),
        });
      } catch (mediaErr) {
        console.warn('تم حفظ بلاغ المواطن لكن تعذر رفع الصورة المرفقة:', mediaErr);
      }
    }
    return docId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${RECORDS_COL}/${docId}`);
  }
}

export async function getFieldRecordByCodeFromCloud(
  code: string
): Promise<FieldRecord | null> {
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) return null;
  try {
    const q = query(
      collection(db, RECORDS_COL),
      where('visibility', '==', 'wilaya'),
      where('code', '==', cleanCode),
      limit(1)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const first = snap.docs[0];
    return mapDocToFieldRecord(first.id, first.data());
  } catch {
    return null;
  }
}

export async function getFieldMediaFromCloud(
  recordId: string,
  slot: 'before' | 'after'
): Promise<string | null> {
  const docId = sanitizeId(recordId);
  try {
    const snap = await getDoc(doc(db, RECORDS_COL, docId, 'media', slot));
    if (!snap.exists()) return null;
    const dataUrl = snap.data().dataUrl;
    return typeof dataUrl === 'string' && dataUrl.startsWith('data:image/') ? dataUrl : null;
  } catch {
    return null;
  }
}

export async function saveFieldMediaInCloud(
  recordId: string,
  slot: 'before' | 'after',
  dataUrl: string
): Promise<void> {
  const docId = sanitizeId(recordId);
  if (!isValidCloudMediaDataUrl(dataUrl)) {
    throw new Error('حجم الصورة أو صيغتها غير صالحة للحفظ في قاعدة البيانات.');
  }
  try {
    await setDoc(doc(db, RECORDS_COL, docId, 'media', slot), {
      slot,
      dataUrl,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, RECORDS_COL, docId), {
      ...(slot === 'before' ? { hasBeforeImage: true } : { hasAfterImage: true }),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${RECORDS_COL}/${docId}/media/${slot}`);
  }
}

export async function updateFieldRecordStatusInCloud(
  record: FieldRecord,
  newStatus: RecordStatus,
  actorUid: string,
  actorName: string
): Promise<void> {
  const docId = sanitizeId(record.id);
  try {
    const ref = doc(db, RECORDS_COL, docId);
    await updateDoc(ref, {
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(
      doc(db, AUDIT_COL, logId),
      buildAuditPayload(
        actorUid,
        actorName,
        'status_update',
        docId,
        record.code,
        `تغيير حالة السجل من "${STATUS_LABELS[record.status]}" إلى "${STATUS_LABELS[newStatus]}"`
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${RECORDS_COL}/${docId}`);
  }
}

export async function updateFieldRecordDetailsInCloud(
  record: FieldRecord,
  updates: { status?: RecordStatus; notes?: string; assignedTeam?: string },
  isAdmin: boolean,
  actorUid: string,
  actorName: string
): Promise<void> {
  const docId = sanitizeId(record.id);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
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
  // Only admins are permitted to mutate assignedTeam per firestore.rules
  if (isAdmin && typeof updates.assignedTeam === 'string') {
    const nextTeam = clampStr(updates.assignedTeam, 2, 140, record.assignedTeam);
    if (nextTeam !== record.assignedTeam) {
      payload.assignedTeam = nextTeam;
      changesSummary.push(`تعديل الفرقة المكلفة إلى "${nextTeam}"`);
    }
  }

  if (changesSummary.length === 0) return;

  try {
    const ref = doc(db, RECORDS_COL, docId);
    await updateDoc(ref, payload);
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(
      doc(db, AUDIT_COL, logId),
      buildAuditPayload(
        actorUid,
        actorName,
        'status_update',
        docId,
        record.code,
        changesSummary.join(' · ')
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${RECORDS_COL}/${docId}`);
  }
}

export async function deleteFieldRecordInCloud(
  record: FieldRecord,
  actorUid: string,
  actorName: string
): Promise<void> {
  const docId = sanitizeId(record.id);
  try {
    await deleteDoc(doc(db, RECORDS_COL, docId));
    const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await setDoc(
      doc(db, AUDIT_COL, logId),
      buildAuditPayload(
        actorUid,
        actorName,
        'delete',
        docId,
        record.code,
        `حذف السجل الميداني (${record.municipality}): ${record.title}`
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${RECORDS_COL}/${docId}`);
  }
}

export async function clearAllFieldRecordsInCloud(
  records: FieldRecord[],
  actorUid: string,
  actorName: string
): Promise<number> {
  if (records.length === 0) return 0;
  try {
    // Delete media subcollection docs best-effort first while parent docs still exist for rule checks
    await Promise.all(
      records.flatMap((rec) => {
        const docId = sanitizeId(rec.id);
        const tasks: Promise<void>[] = [];
        if (rec.hasBeforeImage) {
          tasks.push(deleteDoc(doc(db, RECORDS_COL, docId, 'media', 'before')).catch(() => {}));
        }
        if (rec.hasAfterImage) {
          tasks.push(deleteDoc(doc(db, RECORDS_COL, docId, 'media', 'after')).catch(() => {}));
        }
        return tasks;
      })
    );

    const batch = writeBatch(db);
    for (const rec of records) {
      batch.delete(doc(db, RECORDS_COL, sanitizeId(rec.id)));
    }
    const logId = `log_clear_${Date.now()}`;
    batch.set(
      doc(db, AUDIT_COL, logId),
      buildAuditPayload(
        actorUid,
        actorName,
        'delete',
        'all_records',
        'CLEAR-ALL',
        `تفريغ قاعدة البيانات السحابية (${records.length} سجلاً) لبدء العمل الفعلي`
      )
    );
    await batch.commit();
    return records.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, RECORDS_COL);
  }
}

/**
 * Explicit user-triggered seed of <= 10 representative El Oued records
 * (never auto-invoked on empty snapshot).
 */
export async function seedInitialRecordsToFirestore(
  actorUid: string,
  actorName: string
): Promise<number> {
  // Select a balanced 10-record executive set across El Oued & neighboring hubs
  const curated = SEED_RECORDS.slice(0, 10);
  try {
    const batch = writeBatch(db);
    for (const rec of curated) {
      const docId = sanitizeId(rec.id);
      batch.set(doc(db, RECORDS_COL, docId), buildRecordPayload(rec, actorUid));
    }
    const logId = `log_seed_${Date.now()}`;
    batch.set(
      doc(db, AUDIT_COL, logId),
      buildAuditPayload(
        actorUid,
        actorName,
        'seed',
        'initial_seed',
        'SEED-10',
        `استيراد ${curated.length} سجلات ميدانية نموذجية لولاية الوادي لبدء التشغيل`
      )
    );
    await batch.commit();
    return curated.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, RECORDS_COL);
  }
}

export async function logRejectedAttemptInCloud(
  attempt: RejectedAttemptRecord
): Promise<void> {
  const docId = sanitizeId(
    attempt.id || `rej_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  );
  await setDoc(doc(db, REJECTIONS_COL, docId), {
    reasonCode: attempt.reasonCode,
    reasonLabel: clampStr(attempt.reasonLabel, 2, 180, 'محاولة مرفوضة بموجب شروط القبول'),
    category: attempt.category,
    municipality: attempt.municipality,
    neighborhood: clampStr(attempt.neighborhood, 2, 80, 'وسط المدينة'),
    source: attempt.source,
    hadImage: Boolean(attempt.hadImage),
    visibility: 'wilaya',
    createdAt: serverTimestamp(),
  });
}

export function subscribeRejectedAttempts(
  onData: (items: RejectedAttemptRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, REJECTIONS_COL),
    where('visibility', '==', 'wilaya'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: RejectedAttemptRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          reasonCode: data.reasonCode as RejectionReasonCode,
          reasonLabel: String(data.reasonLabel || ''),
          category: data.category as PillarCategory,
          municipality: data.municipality as MunicipalityName,
          neighborhood: String(data.neighborhood || ''),
          source: (data.source === 'admin' ? 'admin' : 'citizen') as ModerationSource,
          hadImage: Boolean(data.hadImage),
          visibility: 'wilaya',
          createdAt: tsToIso(data.createdAt),
        };
      });
      items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, REJECTIONS_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}
