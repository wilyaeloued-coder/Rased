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
  | 'map';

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
