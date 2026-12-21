import { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Trash2,
  Lightbulb,
  Trees,
  Map as MapIcon,
  ClipboardList,
  Search,
  Plus,
  Printer,
  Database,
  Maximize2,
  Minimize2,
  Menu,
  X,
  RotateCcw,
  CheckCircle2,
  LogIn,
  LogOut,
  Cloud,
  CloudOff,
  AlertCircle,
  Loader2,
  Sun,
  Moon,
  FileSpreadsheet,
  Megaphone,
  Upload,
  RefreshCw,
} from 'lucide-react';
import {
  MUNICIPALITIES,
  STATUS_LABELS,
  type AppPortalRoute,
  type AuditActionType,
  type AuditLogEntry,
  type FieldRecord,
  type GlobalFilters,
  type MunicipalityName,
  type NavigationSection,
  type PillarCategory,
  type RecordStatus,
  type RejectedAttemptRecord,
} from './types/rasd';
import {
  clearAllLocalRecords,
  clearLocalRejectedAttempts,
  loadRecords,
  loadRejectedAttempts,
  mergeImportedRecords,
  resetRecordsToSeed,
  saveRecords,
  saveRejectedAttempts,
} from './utils/storage';
import { getElapsedHours } from './utils/formatters';
import { useAuth } from './contexts/AuthContext';
import {
  clearAllFieldRecordsInCloud,
  createCitizenReportInCloud,
  createFieldRecordInCloud,
  deleteFieldRecordInCloud,
  logRejectedAttemptInCloud,
  saveFieldMediaInCloud,
  subscribeAuditLogs,
  subscribeFieldRecords,
  subscribeRejectedAttempts,
  updateFieldRecordDetailsInCloud,
  updateFieldRecordStatusInCloud,
} from './services/firestoreService';
import { OverviewView } from './components/OverviewView';
import { CleanlinessView } from './components/CleanlinessView';
import { LightingView } from './components/LightingView';
import { AfforestationView } from './components/AfforestationView';
import { FullMapView } from './components/FullMapView';
import { AuditLogView } from './components/AuditLogView';
import { AdminReportsView } from './components/AdminReportsView';
import { AdminLoginView } from './components/AdminLoginView';
import { CitizenPortal } from './components/CitizenPortal';
import { RecordDetailDrawer } from './components/RecordDetailDrawer';
import { AddRecordModal } from './components/AddRecordModal';
import { DataReportsModal } from './components/DataReportsModal';
import { PrintableExecutiveReport } from './components/PrintableExecutiveReport';
import { ElOuedEmblem } from './components/ElOuedEmblem';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useTheme } from './hooks/useTheme';

const LOCAL_PHOTO_OVERRIDES_KEY = 'rasd_eloued_local_photos_v2';
const LOCAL_ADMIN_AUTH_KEY = 'rasd_local_admin_auth_v1';

function parsePortalRoute(): { route: AppPortalRoute; code: string } {
  if (typeof window === 'undefined') return { route: 'report', code: '' };

  // Check hash first (#/admin, #/track?code=...) for backwards compatibility
  const rawHash = window.location.hash.replace(/^#/, '');
  if (rawHash) {
    const [hashPath, hashQuery = ''] = rawHash.split('?');
    const normHash = hashPath.replace(/^\/+|\/+$/g, '').toLowerCase();
    const hashParams = new URLSearchParams(hashQuery);
    const hashCode = hashParams.get('code')?.trim().toUpperCase() || '';
    if (normHash === 'admin') return { route: 'admin', code: '' };
    if (normHash === 'track') return { route: 'track', code: hashCode };
    if (normHash === 'report') return { route: 'report', code: '' };
  }

  // Direct pathname routing (/admin, /track, /report)
  const normPath = window.location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  const searchParams = new URLSearchParams(window.location.search);
  const pathCode = searchParams.get('code')?.trim().toUpperCase() || '';

  if (normPath === 'admin' || normPath.startsWith('admin/')) {
    return { route: 'admin', code: '' };
  }
  if (normPath === 'track' || normPath.startsWith('track/')) {
    return { route: 'track', code: pathCode };
  }
  return { route: 'report', code: '' };
}

function loadLocalAdminAuth(): boolean {
  try {
    return sessionStorage.getItem(LOCAL_ADMIN_AUTH_KEY) === 'true';
  } catch {
    return false;
  }
}

const NAV_ITEMS: Array<{
  id: NavigationSection;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'لوحة القيادة التنفيذية', shortLabel: 'الرئيسية', icon: LayoutDashboard },
  { id: 'cleanliness', label: 'النظافة ورفع النفايات', shortLabel: 'النظافة', icon: Trash2 },
  { id: 'lighting', label: 'الإنارة العمومية', shortLabel: 'الإنارة', icon: Lightbulb },
  { id: 'afforestation', label: 'التشجير والمساحات الخضراء', shortLabel: 'التشجير', icon: Trees },
  { id: 'map', label: 'الخريطة الميدانية الشاملة', shortLabel: 'الخريطة', icon: MapIcon },
  { id: 'reports', label: 'إدارة البلاغات والتقارير', shortLabel: 'التقارير', icon: FileSpreadsheet },
  { id: 'audit', label: 'سجل التدقيق والمتابعة', shortLabel: 'التدقيق', icon: ClipboardList },
];

type PhotoOverrideMap = Record<string, { beforeImage?: string; afterImage?: string }>;

function loadPhotoOverrides(): PhotoOverrideMap {
  try {
    const raw = localStorage.getItem(LOCAL_PHOTO_OVERRIDES_KEY);
    return raw ? (JSON.parse(raw) as PhotoOverrideMap) : {};
  } catch {
    return {};
  }
}

function savePhotoOverrides(map: PhotoOverrideMap): void {
  try {
    localStorage.setItem(LOCAL_PHOTO_OVERRIDES_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const {
    user,
    profile,
    authReady,
    isAdmin,
    isVerified,
    cloudReachable,
    authBusy,
    authError,
    signInWithGoogle,
    signOutUser,
    clearAuthError,
  } = useAuth();

  // Local state (used seamlessly when signed out / offline preview)
  const [localRecords, setLocalRecords] = useState<FieldRecord[]>(() => loadRecords());
  const [localAuditLogs, setLocalAuditLogs] = useState<AuditLogEntry[]>([]);
  const [localRejectedAttempts, setLocalRejectedAttempts] = useState<RejectedAttemptRecord[]>(() =>
    loadRejectedAttempts()
  );
  const [photoOverrides, setPhotoOverrides] = useState<PhotoOverrideMap>(() => loadPhotoOverrides());

  // Cloud Firestore state (active when authenticated + verified)
  const [cloudRecords, setCloudRecords] = useState<FieldRecord[] | null>(null);
  const [cloudAuditLogs, setCloudAuditLogs] = useState<AuditLogEntry[]>([]);
  const [cloudRejectedAttempts, setCloudRejectedAttempts] = useState<RejectedAttemptRecord[]>([]);
  const [cloudError, setCloudError] = useState<string | null>(null);

  // Portal routing (/report, /track, /admin + #/ hash support) & local preview admin session
  const [routeState, setRouteState] = useState<{ route: AppPortalRoute; code: string }>(() =>
    parsePortalRoute()
  );
  const [localAdminAuth, setLocalAdminAuth] = useState<boolean>(() => loadLocalAdminAuth());

  const [activeSection, setActiveSection] = useState<NavigationSection>('overview');
  const [presentationMode, setPresentationMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigatePortal = (nextRoute: AppPortalRoute, code?: string) => {
    const cleanCode = code?.trim().toUpperCase() || '';
    const targetUrl =
      nextRoute === 'admin'
        ? '/admin'
        : nextRoute === 'track'
          ? cleanCode
            ? `/track?code=${encodeURIComponent(cleanCode)}`
            : '/track'
          : '/';
    if (
      window.location.pathname + window.location.search !== targetUrl ||
      window.location.hash
    ) {
      window.history.pushState(null, '', targetUrl);
    }
    setRouteState({ route: nextRoute, code: cleanCode });
  };

  useEffect(() => {
    const syncRoute = () => {
      setRouteState(parsePortalRoute());
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const handleLocalAdminLogin = () => {
    try {
      sessionStorage.setItem(LOCAL_ADMIN_AUTH_KEY, 'true');
    } catch {
      // ignore storage failure
    }
    setLocalAdminAuth(true);
    setRouteState({ route: 'admin', code: '' });
  };

  const handleAdminSignOut = async () => {
    try {
      sessionStorage.removeItem(LOCAL_ADMIN_AUTH_KEY);
    } catch {
      // ignore
    }
    setLocalAdminAuth(false);
    if (user) {
      await signOutUser();
    }
    navigatePortal('report');
  };

  // Global Filters (Default: جميع بلديات الولاية so every incoming report is visible immediately)
  const [filters, setFilters] = useState<GlobalFilters>({
    search: '',
    municipality: 'الكل',
    neighborhood: 'الكل',
    axis: 'الكل',
    status: 'الكل',
  });

  // Modals & Drawers
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addModalCategory, setAddModalCategory] = useState<PillarCategory>('cleanliness');
  const [isDataModalOpen, setIsDataModalOpen] = useState(false);
  const [syncingLocal, setSyncingLocal] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  const [snapshotConnected, setSnapshotConnected] = useState(false);
  const cloudReadActive = Boolean(cloudReachable || snapshotConnected);
  const cloudMode = Boolean(authReady && user && isVerified && cloudReadActive);
  const actorName = profile?.displayName || user?.displayName || 'مستخدم المنظومة';

  // Persist local preview records & rejected attempts
  useEffect(() => {
    saveRecords(localRecords);
  }, [localRecords]);

  useEffect(() => {
    saveRejectedAttempts(localRejectedAttempts);
  }, [localRejectedAttempts]);

  useEffect(() => {
    savePhotoOverrides(photoOverrides);
  }, [photoOverrides]);

  // Always attach live Firestore subscription (SDK handles offline cache & reconnect automatically)
  useEffect(() => {
    setCloudError(null);
    const unsubRecords = subscribeFieldRecords(
      (items) => {
        setCloudRecords(items);
        setSnapshotConnected(true);
        setCloudError(null);
      },
      () => {
        setCloudError('تعذر مزامنة السجلات السحابية. تأكد من صلاحيات الحساب أو اتصال الشبكة.');
      }
    );

    return () => {
      unsubRecords();
    };
  }, []);

  // Audit logs & rejected attempts subscriptions strictly gated on verified staff/admin
  useEffect(() => {
    if (!cloudMode) {
      setCloudAuditLogs([]);
      setCloudRejectedAttempts([]);
      return;
    }

    const unsubLogs = subscribeAuditLogs(
      (items) => setCloudAuditLogs(items),
      () => {
        // Non-blocking audit listener warning
      }
    );

    const unsubRejections = isAdmin
      ? subscribeRejectedAttempts(
          (items) => setCloudRejectedAttempts(items),
          () => {
            // Non-blocking rejection log warning
          }
        )
      : () => {};

    return () => {
      unsubLogs();
      unsubRejections();
    };
  }, [cloudMode, isAdmin]);

  // Keyboard Escape handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedRecordId) setSelectedRecordId(null);
        else if (isAddModalOpen) setIsAddModalOpen(false);
        else if (isDataModalOpen) setIsDataModalOpen(false);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
        else if (presentationMode) setPresentationMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRecordId, isAddModalOpen, isDataModalOpen, mobileMenuOpen, presentationMode]);

  const showToast = (text: string, kind: 'ok' | 'err' = 'ok') => {
    setToastMsg({ text, kind });
    window.setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3400);
  };

  // Merge cloud + local records (prefer cloud when same id exists) so local reports never disappear
  const localOnlyRecords = useMemo(() => {
    if (!cloudRecords || cloudRecords.length === 0) return localRecords;
    const cloudIds = new Set(cloudRecords.map((r) => r.id));
    return localRecords.filter((r) => !cloudIds.has(r.id));
  }, [cloudRecords, localRecords]);

  const records = useMemo(() => {
    const byId = new Map<string, FieldRecord>();
    for (const r of localRecords) {
      byId.set(r.id, r);
    }
    if (cloudRecords) {
      for (const r of cloudRecords) {
        byId.set(r.id, r);
      }
    }
    const merged = Array.from(byId.values()).sort(
      (a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime()
    );
    return merged.map((rec) => {
      const ov = photoOverrides[rec.id];
      if (!ov) return rec;
      return {
        ...rec,
        ...(ov.beforeImage ? { beforeImage: ov.beforeImage } : {}),
        ...(ov.afterImage ? { afterImage: ov.afterImage } : {}),
      };
    });
  }, [cloudRecords, localRecords, photoOverrides]);

  const auditLogs = useMemo(() => {
    return cloudMode ? cloudAuditLogs : localAuditLogs;
  }, [cloudMode, cloudAuditLogs, localAuditLogs]);

  const rejectedAttempts = useMemo(() => {
    if (cloudMode && isAdmin) {
      const byId = new Map<string, RejectedAttemptRecord>();
      for (const a of localRejectedAttempts) byId.set(a.id, a);
      for (const a of cloudRejectedAttempts) byId.set(a.id, a);
      return Array.from(byId.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    return localRejectedAttempts;
  }, [cloudMode, isAdmin, cloudRejectedAttempts, localRejectedAttempts]);

  const pendingReviewCount = useMemo(
    () => records.filter((r) => r.status === 'pending_review').length,
    [records]
  );

  const cloudIsEmpty =
    cloudReadActive && cloudRecords !== null && cloudRecords.length === 0 && localOnlyRecords.length === 0;

  const handleSyncLocalToCloud = async () => {
    if (localOnlyRecords.length === 0 || syncingLocal) return;
    setSyncingLocal(true);
    let uploaded = 0;
    const uploadedIds = new Set<string>();
    try {
      for (const rec of localOnlyRecords) {
        const beforeDataUrl =
          photoOverrides[rec.id]?.beforeImage ||
          (rec.beforeImage && rec.beforeImage.startsWith('data:') ? rec.beforeImage : undefined);
        try {
          if (cloudMode && user) {
            await createFieldRecordInCloud(rec, user.uid, actorName, beforeDataUrl);
          } else {
            await createCitizenReportInCloud(rec, beforeDataUrl);
          }
          uploaded += 1;
          uploadedIds.add(rec.id);
        } catch (err) {
          console.warn('فشل رفع السجل المحلي:', rec.code, err);
        }
      }
      if (uploadedIds.size > 0) {
        setLocalRecords((prev) => prev.filter((r) => !uploadedIds.has(r.id)));
        showToast(`تم رفع ${uploaded} بلاغ إلى قاعدة البيانات المركزية`);
      } else {
        showToast('تعذر رفع البلاغات المحلية حالياً. تحقق من اتصال الإنترنت.', 'err');
      }
    } finally {
      setSyncingLocal(false);
    }
  };

  // Unique neighborhoods list derived from active municipality scope
  const availableNeighborhoods = useMemo(() => {
    const scoped =
      filters.municipality === 'الكل'
        ? records
        : records.filter((r) => r.municipality === filters.municipality);
    return Array.from(new Set(scoped.map((r) => r.neighborhood))).sort();
  }, [records, filters.municipality]);

  // Filtered records
  const filteredRecords = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return records.filter((r) => {
      if (filters.municipality !== 'الكل' && r.municipality !== filters.municipality) {
        return false;
      }
      if (filters.neighborhood !== 'الكل' && r.neighborhood !== filters.neighborhood) {
        return false;
      }
      if (filters.status !== 'الكل' && r.status !== filters.status) {
        return false;
      }
      if (filters.axis !== 'الكل' && r.category === 'lighting' && r.lightingAxis !== filters.axis) {
        return false;
      }
      if (q) {
        const haystack = [
          r.code,
          r.title,
          r.municipality,
          r.neighborhood,
          r.street,
          r.assignedTeam,
          r.notes,
          r.cleanlinessType || '',
          r.lightingFaultType || '',
          r.treeSpecies || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [records, filters]);

  const officialFilteredRecords = useMemo(
    () => filteredRecords.filter((r) => r.status !== 'pending_review'),
    [filteredRecords]
  );

  const selectedRecord = useMemo(
    () => records.find((r) => r.id === selectedRecordId) || null,
    [records, selectedRecordId]
  );

  // Executive stats for print report (excludes pending_review until verified by supervisor)
  const printStats = useMemo(() => {
    const total = officialFilteredRecords.length;
    const lighting = officialFilteredRecords.filter((r) => r.category === 'lighting');
    const lightingCompleted = lighting.filter((r) => r.status === 'completed').length;
    const lightingCoverage =
      lighting.length === 0
        ? 0
        : Math.min(99, Math.round(78 + (lightingCompleted / lighting.length) * 20));
    const openBlackspots = officialFilteredRecords.filter(
      (r) => r.category === 'cleanliness' && r.status !== 'completed'
    ).length;
    const aff = officialFilteredRecords.filter((r) => r.category === 'afforestation');
    const totalPlanted = aff.reduce((acc, r) => acc + (r.plantedCount ?? 0), 0);
    const totalSurviving = aff.reduce((acc, r) => acc + (r.survivingCount ?? 0), 0);
    const survivalRate =
      totalPlanted > 0 ? Math.round((totalSurviving / totalPlanted) * 100) : 0;
    const delayed48 = officialFilteredRecords.filter(
      (r) => r.status !== 'completed' && getElapsedHours(r.reportedAt) >= 48
    ).length;
    const completed = officialFilteredRecords.filter((r) => r.status === 'completed').length;
    return {
      total,
      lightingCoverage,
      openBlackspots,
      totalPlanted,
      survivalRate,
      delayed48,
      completed,
    };
  }, [officialFilteredRecords]);

  const printPriorities = useMemo(() => {
    return officialFilteredRecords
      .filter((r) => r.status !== 'completed')
      .sort((a, b) => {
        const score = (r: FieldRecord) =>
          (r.priority === 'urgent' ? 1000 : r.priority === 'medium' ? 500 : 100) +
          getElapsedHours(r.reportedAt);
        return score(b) - score(a);
      })
      .slice(0, 3);
  }, [officialFilteredRecords]);

  const appendLocalAudit = (
    action: AuditActionType,
    recordId: string,
    recordCode: string,
    summary: string
  ) => {
    const entry: AuditLogEntry = {
      id: `local_log_${Date.now()}`,
      actorUid: 'local_session',
      actorName: 'جلسة معاينة محلية',
      action,
      recordId,
      recordCode,
      summary,
      visibility: 'wilaya',
      createdAt: new Date().toISOString(),
    };
    setLocalAuditLogs((prev) => [entry, ...prev].slice(0, 100));
  };

  // CRUD Handlers
  const handleAddRecord = async (newRecord: FieldRecord): Promise<{ savedToCloud: boolean }> => {
    const beforeDataUrl =
      newRecord.beforeImage && newRecord.beforeImage.startsWith('data:')
        ? newRecord.beforeImage
        : undefined;

    if (beforeDataUrl) {
      setPhotoOverrides((prev) => ({
        ...prev,
        [newRecord.id]: { ...prev[newRecord.id], beforeImage: beforeDataUrl },
      }));
    }

    if (cloudMode && user) {
      try {
        await createFieldRecordInCloud(newRecord, user.uid, actorName, beforeDataUrl);
        if (
          filters.municipality !== 'الكل' &&
          filters.municipality !== newRecord.municipality
        ) {
          setFilters((prev) => ({
            ...prev,
            municipality: newRecord.municipality,
            neighborhood: 'الكل',
          }));
        }
        showToast(`تم حفظ الرصد ${newRecord.code} في قاعدة البيانات السحابية`);
        return { savedToCloud: true };
      } catch {
        showToast('تعذر حفظ البلاغ في قاعدة البيانات. تحقق من الصلاحيات.', 'err');
        return { savedToCloud: false };
      }
    }

    // Citizen public submission directly to Firestore without Google Sign-In
    if (cloudReadActive) {
      try {
        await createCitizenReportInCloud(newRecord, beforeDataUrl);
        if (
          filters.municipality !== 'الكل' &&
          filters.municipality !== newRecord.municipality
        ) {
          setFilters((prev) => ({
            ...prev,
            municipality: newRecord.municipality,
            neighborhood: 'الكل',
          }));
        }
        showToast(
          newRecord.status === 'pending_review'
            ? `تم حفظ البلاغ ${newRecord.code} بحالة "بانتظار المراجعة الأولية"`
            : `تم إرسال البلاغ ${newRecord.code} وحفظه في قاعدة البيانات المركزية`
        );
        return { savedToCloud: true };
      } catch {
        // Graceful fallback to local storage so citizen report is never lost
        setLocalRecords((prev) => [newRecord, ...prev]);
        showToast('تعذر الإرسال السحابي حالياً، تم حفظ البلاغ محلياً على جهازك.', 'err');
        return { savedToCloud: false };
      }
    }

    setLocalRecords((prev) => [newRecord, ...prev]);
    appendLocalAudit(
      'create',
      newRecord.id,
      newRecord.code,
      `تسجيل بلاغ جديد (${newRecord.municipality} - ${newRecord.neighborhood}): ${newRecord.title}`
    );
    if (
      filters.municipality !== 'الكل' &&
      filters.municipality !== newRecord.municipality
    ) {
      setFilters((prev) => ({
        ...prev,
        municipality: newRecord.municipality,
        neighborhood: 'الكل',
      }));
    }
    showToast(
      newRecord.status === 'pending_review'
        ? `تم تسجيل البلاغ ${newRecord.code} محلياً بانتظار المراجعة الأولية`
        : `تم تسجيل الرصد ${newRecord.code} محلياً`
    );
    return { savedToCloud: false };
  };

  const handleLogRejection = async (attempt: RejectedAttemptRecord) => {
    setLocalRejectedAttempts((prev) => [attempt, ...prev].slice(0, 200));
    if (cloudReadActive) {
      try {
        await logRejectedAttemptInCloud(attempt);
      } catch {
        // Non-blocking cloud telemetry fallback to local log
      }
    }
  };

  const handleClearLocalRejections = () => {
    clearLocalRejectedAttempts();
    setLocalRejectedAttempts([]);
    showToast('تم مسح سجل المحاولات المرفوضة المحلي');
  };

  const isRecordInCloud = (id: string) =>
    Boolean(cloudRecords?.some((r) => r.id === id));

  const requireGoogleSyncToast = () => {
    showToast(
      'لحفظ التغييرات ومزامنتها مع المواطن في قاعدة البيانات، سجّل الدخول بحساب Google من الشريط العلوي.',
      'err'
    );
  };

  const handleUpdateStatus = async (id: string, newStatus: RecordStatus) => {
    const target = records.find((r) => r.id === id);
    if (!target) return;

    if (cloudMode && user) {
      if (!isAdmin && target.status === 'completed') {
        showToast('السجل المكتمل مؤرشَف ولا يمكن تعديله إلا من طرف مشرف الولاية.', 'err');
        return;
      }
      try {
        await updateFieldRecordStatusInCloud(target, newStatus, user.uid, actorName);
        showToast(`تم تحديث حالة ${target.code} إلى "${STATUS_LABELS[newStatus]}" ومزامنتها للمواطن`);
      } catch {
        showToast('تعذر تحديث الحالة في قاعدة البيانات.', 'err');
      }
      return;
    }

    if (isRecordInCloud(id)) {
      requireGoogleSyncToast();
      return;
    }

    setLocalRecords((prev) =>
      prev.map((r) =>
        r.id === id
          ? { ...r, status: newStatus, updatedAt: new Date().toISOString() }
          : r
      )
    );
    appendLocalAudit(
      'status_update',
      target.id,
      target.code,
      `تغيير حالة السجل من "${STATUS_LABELS[target.status]}" إلى "${STATUS_LABELS[newStatus]}"`
    );
    showToast('تم تحديث حالة السجل محلياً');
  };

  const handleUpdateDetails = async (
    id: string,
    updates: { status?: RecordStatus; notes?: string; assignedTeam?: string }
  ) => {
    const target = records.find((r) => r.id === id);
    if (!target) return;

    if (cloudMode && user) {
      if (!isAdmin && target.status === 'completed') {
        showToast('السجل المكتمل مؤرشَف ولا يمكن تعديله إلا من طرف مشرف الولاية.', 'err');
        return;
      }
      try {
        await updateFieldRecordDetailsInCloud(
          target,
          updates,
          isAdmin,
          user.uid,
          actorName
        );
        showToast(`تم حفظ التوجيهات وتحديث السجل ${target.code} ومزامنته للمواطن`);
      } catch {
        showToast('تعذر حفظ التعديلات في قاعدة البيانات. تحقق من الصلاحيات.', 'err');
      }
      return;
    }

    if (isRecordInCloud(id)) {
      requireGoogleSyncToast();
      return;
    }

    const now = new Date().toISOString();
    setLocalRecords((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              ...(updates.status ? { status: updates.status } : {}),
              ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
              ...(updates.assignedTeam !== undefined && updates.assignedTeam.trim()
                ? { assignedTeam: updates.assignedTeam.trim() }
                : {}),
              updatedAt: now,
            }
          : r
      )
    );
    const changes: string[] = [];
    if (updates.status && updates.status !== target.status) {
      changes.push(`الحالة ← "${STATUS_LABELS[updates.status]}"`);
    }
    if (updates.assignedTeam !== undefined && updates.assignedTeam !== target.assignedTeam) {
      changes.push(`الفرقة ← "${updates.assignedTeam}"`);
    }
    if (updates.notes !== undefined && updates.notes !== target.notes) {
      changes.push('تحديث الملاحظة الإدارية/التوجيه');
    }
    if (changes.length > 0) {
      appendLocalAudit(
        'status_update',
        target.id,
        target.code,
        `تعديل تفاصيل السجل: ${changes.join(' · ')}`
      );
    }
    showToast('تم حفظ التعديلات والملاحظات محلياً');
  };

  const handleUpdateImage = async (
    id: string,
    which: 'before' | 'after',
    dataUrl: string
  ): Promise<boolean> => {
    const target = records.find((r) => r.id === id);

    if (cloudMode && user) {
      if (target && !isAdmin && target.status === 'completed') {
        showToast('السجل المكتمل مؤرشَف ولا يمكن تعديل صوره إلا من طرف مشرف الولاية.', 'err');
        return false;
      }
      setPhotoOverrides((prev) => ({
        ...prev,
        [id]: {
          ...prev[id],
          ...(which === 'before' ? { beforeImage: dataUrl } : { afterImage: dataUrl }),
        },
      }));
      try {
        await saveFieldMediaInCloud(id, which, dataUrl);
        showToast(
          which === 'after'
            ? 'تم حفظ صورة ما بعد العملية في قاعدة البيانات — تظهر الآن للمواطن عند التتبع'
            : 'تم حفظ صورة ما قبل التدخل في قاعدة البيانات السحابية'
        );
        return true;
      } catch {
        showToast('تعذر رفع الصورة لقاعدة البيانات. تحقق من الصلاحيات أو حجم الصورة.', 'err');
        return false;
      }
    }

    if (isRecordInCloud(id)) {
      requireGoogleSyncToast();
      return false;
    }

    setPhotoOverrides((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        ...(which === 'before' ? { beforeImage: dataUrl } : { afterImage: dataUrl }),
      },
    }));
    setLocalRecords((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              ...(which === 'before' ? { beforeImage: dataUrl } : { afterImage: dataUrl }),
              updatedAt: new Date().toISOString(),
            }
          : r
      )
    );
    showToast('تم إرفاق الصورة الميدانية وحفظها محلياً');
    return true;
  };

  const handleDeleteRecord = async (id: string) => {
    const target = records.find((r) => r.id === id);
    if (!target) return;

    if (cloudMode && user) {
      try {
        await deleteFieldRecordInCloud(target, user.uid, actorName);
        setSelectedRecordId(null);
        showToast(`تم حذف السجل ${target.code} وتوثيق العملية`);
      } catch {
        showToast('تعذر حذف السجل. الحذف متاح للمشرف أو لمنشئ البلاغ قبل إغلاقه.', 'err');
      }
      return;
    }

    if (isRecordInCloud(id)) {
      requireGoogleSyncToast();
      return;
    }

    setLocalRecords((prev) => prev.filter((r) => r.id !== id));
    appendLocalAudit(
      'delete',
      target.id,
      target.code,
      `حذف السجل الميداني (${target.municipality}): ${target.title}`
    );
    setSelectedRecordId(null);
    showToast('تم حذف السجل الميداني');
  };

  const handleApprovePending = (id: string) => {
    void handleUpdateStatus(id, 'new');
  };

  const handleRejectPending = async (rec: FieldRecord) => {
    await handleLogRejection({
      id: `rej_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reasonCode: 'admin_manual_reject',
      reasonLabel: 'مرفوض بعد المراجعة اليدوية للمشرف',
      category: rec.category,
      municipality: rec.municipality,
      neighborhood: rec.neighborhood,
      source: 'admin',
      hadImage: Boolean(rec.beforeImage || rec.hasBeforeImage),
      visibility: 'wilaya',
      createdAt: new Date().toISOString(),
    });
    await handleDeleteRecord(rec.id);
  };

  const handleClearAllData = async () => {
    if (cloudMode && user) {
      if (!isAdmin) {
        showToast('تفريغ قاعدة البيانات السحابية متاح لمشرف الولاية فقط.', 'err');
        return;
      }
      try {
        const count = await clearAllFieldRecordsInCloud(cloudRecords || [], user.uid, actorName);
        setPhotoOverrides({});
        setSelectedRecordId(null);
        showToast(`تم تفريغ ${count} سجلاً من قاعدة البيانات السحابية`);
      } catch {
        showToast('تعذر تفريغ قاعدة البيانات السحابية. تحقق من الصلاحيات.', 'err');
      }
      return;
    }

    clearAllLocalRecords();
    setLocalRecords([]);
    setLocalAuditLogs([]);
    setPhotoOverrides({});
    setSelectedRecordId(null);
    setFilters({
      search: '',
      municipality: 'الكل',
      neighborhood: 'الكل',
      axis: 'الكل',
      status: 'الكل',
    });
    showToast('تم تفريغ جميع البيانات المحلية. الموقع جاهز للعمل من الصفر');
  };

  const handleImportRecords = (
    imported: FieldRecord[],
    mode: 'merge' | 'replace' = 'replace'
  ) => {
    if (mode === 'merge') {
      const result = mergeImportedRecords(localRecords, imported);
      setLocalRecords(result.merged);
      appendLocalAudit(
        'create',
        'batch-import',
        'JSON-MERGE',
        `دمج بيانات JSON: إضافة ${result.added} وتحديث ${result.updated} سجلاً`
      );
      showToast(`تم دمج الملف: إضافة ${result.added} وتحديث ${result.updated} سجلاً`);
      return;
    }
    setLocalRecords(imported);
    showToast(`تم استبدال البيانات بـ ${imported.length} سجلاً محلياً بنجاح`);
  };

  const handleResetDemo = () => {
    const fresh = resetRecordsToSeed();
    setLocalRecords(fresh);
    setPhotoOverrides({});
    setFilters({
      search: '',
      municipality: 'الكل',
      neighborhood: 'الكل',
      axis: 'الكل',
      status: 'الكل',
    });
    showToast('تمت استعادة البيانات النموذجية الأساسية');
  };

  const openAddModalFor = (cat: PillarCategory) => {
    setAddModalCategory(cat);
    setIsAddModalOpen(true);
  };

  const hasActiveExtraFilters =
    filters.search.trim() !== '' ||
    filters.neighborhood !== 'الكل' ||
    filters.status !== 'الكل' ||
    filters.axis !== 'الكل' ||
    filters.municipality !== 'الكل';

  const currentSectionLabel =
    NAV_ITEMS.find((i) => i.id === activeSection)?.label || 'لوحة القيادة التنفيذية';

  // Sidebar Content
  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#004B27] text-white">
      {/* Official El Oued Heritage Brand Block */}
      <div className="px-5 py-5 border-b border-[#006233]/20">
        <div className="flex items-center gap-3">
          <ElOuedEmblem className="w-11 h-11 shrink-0" variant="dark" />
          <div className="min-w-0">
            <div className="font-display text-lg font-extrabold tracking-tight text-white leading-none">
              رصد الوادي
            </div>
            <div className="text-[11px] text-emerald-200 font-semibold mt-1 truncate">
              مدينة الألف قبة وقبة
            </div>
          </div>
        </div>
        <div className="eloued-gold-rule my-3" />
        <div className="text-[11px] text-slate-300 leading-relaxed">
          المنظومة الولائية الرسمية لمتابعة النظافة والإنارة والتشجير
        </div>
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="الأقسام الرئيسية">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-[#006233] text-white'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1 text-right">{item.label}</span>
              {item.id === 'reports' && pendingReviewCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-[#00391D] text-[10px] font-extrabold tabular-nums">
                  {pendingReviewCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Bottom Tools & Cloud Status */}
      <div className="px-3 py-4 border-t border-white/10 space-y-2">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            navigatePortal('report');
          }}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/25 text-white text-xs font-bold transition-colors cursor-pointer"
        >
          <Megaphone className="w-4 h-4 text-emerald-200 shrink-0" />
          <span>بوابة التبليغ والتتبع (المواطن)</span>
        </button>

        <PWAInstallButton />

        <button
          type="button"
          onClick={() => {
            setIsDataModalOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
        >
          <Database className="w-4 h-4 text-emerald-200 shrink-0" />
          <span>البيانات والتقارير (JSON / CSV)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            window.print();
          }}
          className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4 text-slate-300 shrink-0" />
          <span>طباعة التقرير التنفيذي</span>
        </button>

        {/* Sync Status Card */}
        <div className="mt-2 px-3 py-2.5 rounded-lg bg-white/5 border border-white/10 text-[11px] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-100">
              {cloudMode ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                  مزامنة سحابية نشطة
                </>
              ) : cloudReadActive ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-emerald-300" />
                  عرض مباشر من القاعدة
                </>
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5 text-amber-300" />
                  وضع المعاينة المحلي
                </>
              )}
            </span>
          </div>
          <div className="text-[10px] text-slate-400 truncate">
            {cloudMode
              ? `${actorName} · ${isAdmin ? 'مشرف الولاية' : 'عون ميداني'}`
              : cloudReadActive
                ? 'سجّل دخول Google لتفعيل الحفظ والتوثيق'
                : `نطاق المتابعة: ${filters.municipality === 'الكل' ? 'الولاية' : `بلدية ${filters.municipality}`}`}
          </div>
        </div>
      </div>
    </div>
  );

  // Portal Routing Gate: Citizen Portal (#/report or #/track)
  if (routeState.route === 'report' || routeState.route === 'track') {
    return (
      <>
        <CitizenPortal
          mode={routeState.route}
          records={records}
          onSwitchMode={(m) => navigatePortal(m)}
          onSubmitReport={handleAddRecord}
          onLogRejection={handleLogRejection}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          initialTrackCode={routeState.code}
          cloudMode={cloudMode}
          cloudReadActive={cloudReadActive}
        />
        {toastMsg && (
          <div
            role="status"
            className={`fixed bottom-20 md:bottom-5 left-5 z-[1200] no-print flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-xl border text-xs font-semibold ${
              toastMsg.kind === 'err'
                ? 'bg-[#7F1D1D] text-white border-red-400/50'
                : 'bg-[#004B27] text-white border-[#006233]/50'
            }`}
          >
            {toastMsg.kind === 'err' ? (
              <AlertCircle className="w-4 h-4 text-red-300 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            )}
            <span>{toastMsg.text}</span>
          </div>
        )}
      </>
    );
  }

  // Admin Login Gate (#/admin when neither signed in via Firebase nor local preview admin)
  if (!cloudMode && !localAdminAuth) {
    return (
      <AdminLoginView
        onLocalLogin={handleLocalAdminLogin}
        onGoogleLogin={async () => {
          await signInWithGoogle();
        }}
        onBackToPortal={() => navigatePortal('report')}
        authBusy={authBusy}
        authError={authError}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F7F5] text-[#004B27]">
      {/* Main Interactive Shell (hidden when printing) */}
      <div className="no-print eloued-bg-surface flex min-h-screen">
        {/* Desktop Sidebar */}
        {!presentationMode && (
          <aside className="hidden lg:block w-[270px] shrink-0 sticky top-0 h-screen">
            {renderSidebarContent()}
          </aside>
        )}

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-[1050] lg:hidden flex">
            <div
              className="absolute inset-0 bg-[#06130C]/70"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-[276px] max-w-[85vw] h-full shadow-2xl z-10">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="absolute top-3 left-3 p-1.5 rounded-lg text-slate-300 hover:bg-white/10 z-20 cursor-pointer"
                aria-label="إغلاق القائمة"
              >
                <X className="w-5 h-5" />
              </button>
              {renderSidebarContent()}
            </aside>
          </div>
        )}

        {/* Main Workspace Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Executive Top Bar with Algerian Tricolor Accent */}
          <div className="sticky top-0 z-30">
            <div className="algeria-tricolor-rule w-full" />
            <header className="bg-[#004B27] text-white border-b border-white/10 px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {!presentationMode && (
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="lg:hidden p-2 rounded-lg text-slate-200 hover:bg-white/10 shrink-0 cursor-pointer"
                  aria-label="فتح القائمة الجانبية"
                >
                  <Menu className="w-5 h-5" />
                </button>
              )}
              {presentationMode && (
                <ElOuedEmblem className="w-9 h-9 shrink-0 hidden sm:block" variant="dark" />
              )}
              <div className="min-w-0">
                <h1 className="font-display text-sm sm:text-base lg:text-lg font-extrabold text-white truncate whitespace-nowrap">
                  {presentationMode ? 'رصد الوادي — وضع العرض التنفيذي' : currentSectionLabel}
                </h1>
              </div>
            </div>

            {/* Action Controls Zone */}
            <div className="flex items-center gap-2 shrink-0">
              {presentationMode && (
                <div className="hidden xl:flex items-center gap-1 ml-2 bg-white/10 p-1 rounded-lg">
                  {NAV_ITEMS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      className={`px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        activeSection === item.id
                          ? 'bg-[#006233] text-white'
                          : 'text-slate-200 hover:text-white'
                      }`}
                    >
                      {item.shortLabel}
                    </button>
                  ))}
                </div>
              )}

              {/* Auth Control */}
              {!presentationMode && authReady && (
                user || localAdminAuth ? (
                  <button
                    type="button"
                    onClick={() => void handleAdminSignOut()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer"
                    title={
                      user
                        ? `مسجل الدخول: ${user.email || actorName} — خروج`
                        : 'تسجيل الخروج من وضع الإدارة المحلي'
                    }
                  >
                    <LogOut className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                    <span className="hidden md:inline max-w-[110px] truncate">
                      {user ? actorName : 'خروج'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void signInWithGoogle()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/30 bg-white/15 hover:bg-white/25 text-white text-xs font-bold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {authBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <LogIn className="w-3.5 h-3.5 text-emerald-200 shrink-0" />
                    )}
                    <span className="hidden sm:inline">دخول سحابي</span>
                  </button>
                )
              )}

              {/* Theme Switcher (Light / Dark) */}
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer"
                title={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
                aria-label={isDark ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              >
                {isDark ? (
                  <>
                    <Sun className="w-4 h-4 text-[#FFFFFF] shrink-0" />
                    <span className="hidden md:inline">نهاري</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-4 h-4 text-emerald-200 shrink-0" />
                    <span className="hidden md:inline">ليلي</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setPresentationMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  presentationMode
                    ? 'bg-[#006233] text-white hover:bg-[#004B27]'
                    : 'bg-white/10 text-white hover:bg-white/20'
                }`}
                title="تفعيل أو إنهاء وضع العرض التنفيذي للشاشات الكبرى"
              >
                {presentationMode ? (
                  <>
                    <Minimize2 className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">إنهاء العرض</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">وضع العرض التنفيذي</span>
                  </>
                )}
              </button>

              {!presentationMode && (
                <button
                  type="button"
                  onClick={() =>
                    openAddModalFor(
                      activeSection === 'lighting'
                        ? 'lighting'
                        : activeSection === 'afforestation'
                          ? 'afforestation'
                          : 'cleanliness'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-emerald-50 text-[#004B27] text-xs font-extrabold whitespace-nowrap transition-colors cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">إضافة بلاغ</span>
                </button>
              )}
            </div>
          </header>
          </div>

          {/* Offline Notice */}
          <OfflineIndicator />

          {/* Auth / Cloud Notices */}
          {authError && (
            <div className="bg-red-50 border-b border-red-200 px-4 sm:px-6 py-2 text-xs text-[#DC2626] flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {authError}
              </span>
              <button
                type="button"
                onClick={clearAuthError}
                className="text-red-700 hover:underline font-bold cursor-pointer shrink-0"
              >
                إغلاق
              </button>
            </div>
          )}

          {cloudError && (
            <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2 text-xs text-amber-900 flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 text-[#D97706] shrink-0" />
              <span>{cloudError}</span>
            </div>
          )}

          {/* Local Preview Admin Banner when viewing live Firestore records */}
          {!cloudMode && localAdminAuth && cloudReadActive && !presentationMode && (
            <div className="bg-[#EDF2EF] border-b-2 border-[#006233] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#004B27]">
              <span className="font-semibold">
                <strong className="text-[#006233]">وضع قراءة فقط:</strong>{' '}
                تظهر البلاغات الواردة من المواطنين مباشرة، لكن لتعديل الحالة وإضافة التوجيهات أو صور ما بعد العملية ومزامنتها للمواطن، سجّل الدخول بحساب Google.
              </span>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#004B27] hover:bg-[#00391D] text-[#FFFFFF] text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0"
              >
                {authBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-200" />
                ) : (
                  <LogIn className="w-3.5 h-3.5 text-emerald-200" />
                )}
                دخول سحابي (Google) لتفعيل المزامنة
              </button>
            </div>
          )}

          {/* Local-only Reports Sync Banner */}
          {localOnlyRecords.length > 0 && cloudReadActive && !presentationMode && (
            <div className="bg-amber-50 border-b border-amber-300 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <span>
                توجد <strong className="tabular-nums">{localOnlyRecords.length}</strong> بلاغات محفوظة محلياً على هذا الجهاز ولم تُرفع بعد إلى قاعدة البيانات المركزية.
              </span>
              <button
                type="button"
                disabled={syncingLocal}
                onClick={() => void handleSyncLocalToCloud()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#004B27] hover:bg-[#00391D] text-[#FFFFFF] text-xs font-bold cursor-pointer disabled:opacity-60 shrink-0"
              >
                {syncingLocal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-200" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-emerald-200" />
                )}
                {syncingLocal ? 'جاري الرفع...' : 'رفع البلاغات لقاعدة البيانات'}
              </button>
            </div>
          )}

          {/* Clean Empty Cloud DB Notice */}
          {cloudIsEmpty && !presentationMode && (
            <div className="bg-[#EDF2EF] border-b border-[#D7E2DC] px-4 sm:px-6 py-2.5 text-xs text-[#004B27]">
              <strong className="font-display">قاعدة البيانات السحابية متصلة وفارغة وجاهزة للعمل.</strong>{' '}
              يمكنك بدء استقبال بلاغات المواطنين أو إضافة أول رصد ميداني مباشرة.
            </div>
          )}

          {/* Global Filter Bar (hidden on Audit & Reports sections which manage their own filters) */}
          {activeSection !== 'audit' && activeSection !== 'reports' && (
            <div className="bg-white border-b border-[#D7E2DC] px-4 sm:px-6 py-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={filters.search}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, search: e.target.value }))
                    }
                    placeholder="بحث برمز النقطة، الحي، الشارع، أو الجهة المكلفة..."
                    className="w-full pr-9 pl-3 py-1.5 rounded-lg border border-slate-300 bg-[#EDF2EF] focus:bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#006233]/40 focus:border-[#006233]"
                  />
                </div>

                <select
                  value={filters.municipality}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      municipality: e.target.value as 'الكل' | MunicipalityName,
                      neighborhood: 'الكل',
                    }))
                  }
                  aria-label="تصفية حسب البلدية"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#004B27] focus:outline-none focus:ring-2 focus:ring-[#006233]/40 cursor-pointer"
                >
                  <option value="الكل">جميع بلديات الولاية</option>
                  {MUNICIPALITIES.map((mun) => (
                    <option key={mun} value={mun}>
                      بلدية {mun}
                    </option>
                  ))}
                </select>

                <select
                  value={filters.neighborhood}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, neighborhood: e.target.value }))
                  }
                  aria-label="تصفية حسب الحي"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#006233]/40 cursor-pointer"
                >
                  <option value="الكل">كل الأحياء</option>
                  {availableNeighborhoods.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>

                <select
                  value={filters.status}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: e.target.value as 'الكل' | RecordStatus,
                    }))
                  }
                  aria-label="تصفية حسب الحالة"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#006233]/40 cursor-pointer"
                >
                  <option value="الكل">كل الحالات</option>
                  <option value="new">جديد</option>
                  <option value="in_progress">قيد المعالجة</option>
                  <option value="completed">مكتمل</option>
                </select>

                {hasActiveExtraFilters && (
                  <button
                    type="button"
                    onClick={() =>
                      setFilters({
                        search: '',
                        municipality: 'الكل',
                        neighborhood: 'الكل',
                        axis: 'الكل',
                        status: 'الكل',
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-[#DC2626] hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    إعادة تعيين
                  </button>
                )}

                <div className="mr-auto flex items-center gap-3 text-xs text-slate-500 tabular-nums">
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-[#EDF2EF] text-slate-700 font-semibold cursor-pointer"
                    title="تحديث البيانات المباشرة"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#006233]" />
                    <span className="hidden sm:inline">تحديث</span>
                  </button>
                  <div className="hidden xl:flex items-center gap-1.5">
                    <span>السجلات الرسمية:</span>
                    <strong className="text-[#004B27]">{officialFilteredRecords.length}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Active Page Viewport */}
          <main className={`flex-1 ${presentationMode ? 'p-5 sm:p-6' : 'p-4 sm:p-6'} max-w-[1600px] w-full mx-auto`}>
            {activeSection === 'overview' && (
              <OverviewView
                records={officialFilteredRecords}
                selectedMunicipality={filters.municipality}
                presentationMode={presentationMode}
                isDark={isDark}
                onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
                onOpenFullMap={() => setActiveSection('map')}
              />
            )}

            {activeSection === 'cleanliness' && (
              <CleanlinessView
                records={officialFilteredRecords}
                onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
                onUpdateStatus={(id, s) => void handleUpdateStatus(id, s)}
                onOpenAddModal={() => openAddModalFor('cleanliness')}
              />
            )}

            {activeSection === 'lighting' && (
              <LightingView
                records={officialFilteredRecords}
                onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
                onUpdateStatus={(id, s) => void handleUpdateStatus(id, s)}
                onOpenAddModal={() => openAddModalFor('lighting')}
              />
            )}

            {activeSection === 'afforestation' && (
              <AfforestationView
                records={officialFilteredRecords}
                onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
                onUpdateStatus={(id, s) => void handleUpdateStatus(id, s)}
                onOpenAddModal={() => openAddModalFor('afforestation')}
              />
            )}

            {activeSection === 'map' && (
              <FullMapView
                records={officialFilteredRecords}
                selectedMunicipality={filters.municipality}
                onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
                onOpenAddModal={() => openAddModalFor('cleanliness')}
                presentationMode={presentationMode}
              />
            )}

            {activeSection === 'reports' && (
              <AdminReportsView
                records={records}
                rejectedAttempts={rejectedAttempts}
                onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
                onUpdateStatus={(id, s) => void handleUpdateStatus(id, s)}
                onUpdateDetails={(id, updates) => void handleUpdateDetails(id, updates)}
                onUpdateImage={handleUpdateImage}
                onImportRecords={handleImportRecords}
                onApprovePending={handleApprovePending}
                onRejectPending={(rec) => void handleRejectPending(rec)}
                onClearLocalRejections={handleClearLocalRejections}
                onPrintReport={() => window.print()}
                cloudMode={cloudMode}
                cloudReadActive={cloudReadActive}
                isAdmin={isAdmin}
                currentUserId={user?.uid || null}
              />
            )}

            {activeSection === 'audit' && (
              <AuditLogView
                logs={auditLogs}
                cloudMode={cloudMode}
                isAdmin={isAdmin}
              />
            )}
          </main>
        </div>
      </div>

      {/* Record Side Drawer */}
      <RecordDetailDrawer
        record={selectedRecord}
        onClose={() => setSelectedRecordId(null)}
        onUpdateStatus={(id, s) => void handleUpdateStatus(id, s)}
        onUpdateDetails={(id, updates) => void handleUpdateDetails(id, updates)}
        onUpdateImage={handleUpdateImage}
        onDelete={(id) => void handleDeleteRecord(id)}
        onRejectPending={(rec) => void handleRejectPending(rec)}
        cloudMode={cloudMode}
        cloudReadActive={cloudReadActive}
        isAdmin={isAdmin}
        currentUserId={user?.uid || null}
      />

      {/* Add New Field Record Modal */}
      {isAddModalOpen && (
        <AddRecordModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onAdd={(rec) => void handleAddRecord(rec)}
          onLogRejection={handleLogRejection}
          existingRecords={records}
          defaultCategory={addModalCategory}
          defaultMunicipality={filters.municipality}
          cloudMode={cloudMode}
        />
      )}

      {/* Data & Reports Modal */}
      <DataReportsModal
        isOpen={isDataModalOpen}
        onClose={() => setIsDataModalOpen(false)}
        records={records}
        onImportRecords={(recs) => handleImportRecords(recs, 'replace')}
        onClearAll={handleClearAllData}
        onResetDemo={handleResetDemo}
        onPrintReport={() => window.print()}
        cloudMode={cloudMode}
        isAdmin={isAdmin}
      />

      {/* Printable A4 Executive Report */}
      <PrintableExecutiveReport
        records={officialFilteredRecords}
        selectedMunicipality={filters.municipality}
        stats={printStats}
        priorities={printPriorities}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className={`fixed bottom-5 left-5 z-[1200] no-print flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-xl border text-xs font-semibold ${
            toastMsg.kind === 'err'
              ? 'bg-[#7F1D1D] text-white border-red-400/50'
              : 'bg-[#004B27] text-white border-[#006233]/50'
          }`}
        >
          {toastMsg.kind === 'err' ? (
            <AlertCircle className="w-4 h-4 text-red-300 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          )}
          <span>{toastMsg.text}</span>
        </div>
      )}
    </div>
  );
}
