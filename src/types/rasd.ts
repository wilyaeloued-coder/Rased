export type PillarCategory = 'cleanliness' | 'lighting' | 'afforestation';

export type RecordStatus = 'new' | 'in_progress' | 'completed';

export type PriorityLevel = 'urgent' | 'medium' | 'normal';

export type MunicipalityName = 'الوادي' | 'الرقيبة' | 'قمار' | 'جامعة' | 'الدبيلة';

export type CleanlinessType = 'نقطة سوداء' | 'مخلفات بناء' | 'حاوية ممتلئة';

export type LightingFaultType = 'مصباح تالف' | 'كابل مقطوع' | 'خزانة تحكم' | 'تخريب';

export type LightingAxis = 'المحاور الكبرى' | 'الأحياء السكنية' | 'محيط المؤسسات';

export type NavigationSection =
  | 'overview'
  | 'cleanliness'
  | 'lighting'
  | 'afforestation'
  | 'map'
  | 'reports'
  | 'audit';

export type AppPortalRoute = 'report' | 'track' | 'admin';

export type MapColorMode = 'category' | 'status';

export type AuditActionType = 'create' | 'status_update' | 'delete' | 'seed';

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorName: string;
  action: AuditActionType;
  recordId: string;
  recordCode: string;
  summary: string;
  visibility: 'wilaya';
  createdAt: string; // ISO string for UI formatting
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: 'field_officer' | 'admin';
  municipality: MunicipalityName;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FieldRecord {
  id: string;
  code: string;
  category: PillarCategory;
  title: string;
  municipality: MunicipalityName;
  neighborhood: string;
  street: string;
  lat: number;
  lng: number;
  status: RecordStatus;
  priority: PriorityLevel;
  assignedTeam: string;
  reportedAt: string; // ISO string
  updatedAt: string; // ISO string
  notes: string;
  beforeImage?: string;
  afterImage?: string;
  hasBeforeImage?: boolean;
  hasAfterImage?: boolean;

  // Cloud metadata (populated when synced with Firestore)
  visibility?: 'wilaya';
  ownerId?: string;

  // Cleanliness specific
  cleanlinessType?: CleanlinessType;

  // Lighting specific
  lightingFaultType?: LightingFaultType;
  lightingAxis?: LightingAxis;
  affectedPolesCount?: number;

  // Afforestation specific
  treeSpecies?: string;
  plantedCount?: number;
  survivingCount?: number;
  lastIrrigationDate?: string; // ISO date
  needsMaintenance?: boolean;
  maintenanceReason?: string;
}

export interface GlobalFilters {
  search: string;
  municipality: 'الكل' | MunicipalityName;
  neighborhood: string;
  axis: 'الكل' | LightingAxis;
  status: 'الكل' | RecordStatus;
}

export const MUNICIPALITIES: MunicipalityName[] = [
  'الوادي',
  'الرقيبة',
  'قمار',
  'جامعة',
  'الدبيلة',
];

export const MUNICIPALITY_COORDS: Record<MunicipalityName, { lat: number; lng: number; zoom: number }> = {
  'الوادي': { lat: 33.3683, lng: 6.8674, zoom: 13 },
  'الرقيبة': { lat: 33.5403, lng: 6.6639, zoom: 13 },
  'قمار': { lat: 33.4926, lng: 6.7745, zoom: 13 },
  'جامعة': { lat: 33.5268, lng: 5.9964, zoom: 13 },
  'الدبيلة': { lat: 33.5162, lng: 6.9531, zoom: 13 },
};

export const EL_OUED_NEIGHBORHOODS = [
  'وسط المدينة',
  'حي الرمال',
  'حي 19 مارس',
  'حي الشط',
  'طريق تقرت',
  'حي المنظر الجميل',
  'حي تكسبت',
  'حي النور',
  'حي 8 ماي',
  'حي سيدي مستور',
];

export const STATUS_LABELS: Record<RecordStatus, string> = {
  new: 'جديد',
  in_progress: 'قيد المعالجة',
  completed: 'مكتمل',
};

export const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  urgent: 'عاجل',
  medium: 'متوسط',
  normal: 'عادي',
};

export const CATEGORY_LABELS: Record<PillarCategory, string> = {
  cleanliness: 'النظافة',
  lighting: 'الإنارة العمومية',
  afforestation: 'التشجير',
};

export const AUDIT_ACTION_LABELS: Record<AuditActionType, string> = {
  create: 'إضافة بلاغ',
  status_update: 'تحديث حالة',
  delete: 'حذف سجل',
  seed: 'استيراد أولي',
};
