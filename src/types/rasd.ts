export type PillarCategory = 'cleanliness' | 'lighting' | 'afforestation';

export type RecordStatus = 'pending_review' | 'new' | 'in_progress' | 'completed';

export type PriorityLevel = 'urgent' | 'medium' | 'normal';

export type ModerationSource = 'citizen' | 'admin';

export type RejectionReasonCode =
  | 'missing_category'
  | 'missing_location_pin'
  | 'out_of_wilaya_bounds'
  | 'missing_street'
  | 'invalid_neighborhood'
  | 'empty_or_test_text'
  | 'gibberish_repeated_text'
  | 'profanity_or_abuse'
  | 'off_topic_content'
  | 'missing_domain_relevance'
  | 'category_mismatch'
  | 'invalid_image_format'
  | 'image_too_large_or_small'
  | 'image_screenshot_or_meme'
  | 'image_selfie_or_face'
  | 'image_ad_or_logo'
  | 'image_nsfw_or_violent'
  | 'image_off_topic'
  | 'admin_manual_reject';

export interface RejectedAttemptRecord {
  id: string;
  reasonCode: RejectionReasonCode;
  reasonLabel: string;
  category: PillarCategory;
  municipality: MunicipalityName;
  neighborhood: string;
  source: ModerationSource;
  hadImage: boolean;
  visibility: 'wilaya';
  createdAt: string; // ISO string
}

export type MunicipalityName =
  | 'الوادي'
  | 'الرباح'
  | 'وادي العلندة'
  | 'البياضة'
  | 'النخلة'
  | 'قمار'
  | 'كوينين'
  | 'الرقيبة'
  | 'الحمراية'
  | 'تاغزوت'
  | 'الدبيلة'
  | 'حساني عبد الكريم'
  | 'حاسي خليفة'
  | 'طالب العربي'
  | 'دوار الماء'
  | 'سيدي عون'
  | 'الطريفاوي'
  | 'المقرن'
  | 'بني قشة'
  | 'ورماس'
  | 'العقلة'
  | 'أميه ونسة';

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

// البلديات الـ 22 الرسمية لولاية الوادي
export const MUNICIPALITIES: MunicipalityName[] = [
  'الوادي',
  'الرباح',
  'وادي العلندة',
  'البياضة',
  'النخلة',
  'قمار',
  'كوينين',
  'الرقيبة',
  'الحمراية',
  'تاغزوت',
  'الدبيلة',
  'حساني عبد الكريم',
  'حاسي خليفة',
  'طالب العربي',
  'دوار الماء',
  'سيدي عون',
  'الطريفاوي',
  'المقرن',
  'بني قشة',
  'ورماس',
  'العقلة',
  'أميه ونسة',
];

export const CORE_MAP_MUNICIPALITIES: MunicipalityName[] = [
  'الوادي',
  'الرقيبة',
  'قمار',
  'الدبيلة',
  'البياضة',
  'الرباح',
  'حاسي خليفة',
  'أميه ونسة',
];

export const MUNICIPALITY_COORDS: Record<MunicipalityName, { lat: number; lng: number; zoom: number }> = {
  'الوادي': { lat: 33.3683, lng: 6.8674, zoom: 13 },
  'الرباح': { lat: 33.2809, lng: 6.9107, zoom: 13 },
  'وادي العلندة': { lat: 33.2383, lng: 6.7547, zoom: 13 },
  'البياضة': { lat: 33.3277, lng: 6.8888, zoom: 13 },
  'النخلة': { lat: 33.2845, lng: 6.9935, zoom: 13 },
  'قمار': { lat: 33.4926, lng: 6.7745, zoom: 13 },
  'كوينين': { lat: 33.4043, lng: 6.8262, zoom: 13 },
  'الرقيبة': { lat: 33.5403, lng: 6.6639, zoom: 13 },
  'الحمراية': { lat: 33.6702, lng: 5.9234, zoom: 12 },
  'تاغزوت': { lat: 33.4736, lng: 6.9205, zoom: 13 },
  'الدبيلة': { lat: 33.5162, lng: 6.9531, zoom: 13 },
  'حساني عبد الكريم': { lat: 33.4682, lng: 6.9854, zoom: 13 },
  'حاسي خليفة': { lat: 33.5622, lng: 6.9903, zoom: 13 },
  'طالب العربي': { lat: 33.7276, lng: 7.5173, zoom: 12 },
  'دوار الماء': { lat: 33.2627, lng: 7.3759, zoom: 12 },
  'سيدي عون': { lat: 33.5821, lng: 6.9012, zoom: 13 },
  'الطريفاوي': { lat: 33.4197, lng: 6.9357, zoom: 13 },
  'المقرن': { lat: 33.3984, lng: 7.0392, zoom: 13 },
  'بني قشة': { lat: 33.1524, lng: 7.1523, zoom: 12 },
  'ورماس': { lat: 33.4321, lng: 6.7823, zoom: 13 },
  'العقلة': { lat: 33.3642, lng: 7.1245, zoom: 13 },
  'أميه ونسة': { lat: 33.3105, lng: 7.1892, zoom: 12 },
};

export const MUNICIPALITY_NEIGHBORHOODS: Record<MunicipalityName, string[]> = {
  'الوادي': [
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
    'حي الأعشاش',
    'حي المصاعب',
    'حي النزلة',
    'حي 18 فيفري',
    'حي 17 أكتوبر',
    'حي الشهداء',
    'حي أولاد أحمد',
    'حي باب الوادي',
  ],
  'الرباح': [
    'وسط الرباح',
    'حي سيدي لمام',
    'محيط الزاوية القادرية',
    'الأحياء الشرقية',
    'الأحياء الجنوبية',
  ],
  'وادي العلندة': [
    'وادي العلندة الجنوبي',
    'وادي العلندة الشمالي',
    'حي 17 أكتوبر',
    'حي 05 جويلية',
    'حي أول نوفمبر',
    'حي النصر',
    'حي شقامط',
    'حي أمية الغزالة',
    'حي الدباديب',
    'حي الخبنة الصفراء',
  ],
  'البياضة': [
    'وسط البياضة',
    'حي الاستقلال',
    'حي لبامة',
    'الأحياء الغربية',
  ],
  'النخلة': [
    'النخلة المركز',
    'حي الخبنة',
    'حي النخلة الغربية',
    'حي النصر',
    'حي البدر',
    'حي لبايتة',
    'حي السعادين',
  ],
  'قمار': [
    'وسط قمار',
    'المدينة العتيقة',
    'حي النصر قمار',
    'حي أولاد عبد القادر',
    'حي أولاد بوعافية',
    'حي أولاد حميد',
    'حي أولاد مرغني',
    'حي أولاد رابح',
    'حي العواينية',
    'قرية الدميثة',
  ],
  'كوينين': [
    'كوينين المركز',
    'حي الكوثر',
    'حي ونوغة',
    'الهنشير الشرقي',
    'الهنشير الغربي',
  ],
  'الرقيبة': [
    'وسط الرقيبة',
    'حي البليدة',
    'منطقة العرص',
    'الحي العتيق',
    'الأحياء الشمالية',
    'الأحياء الجنوبية',
  ],
  'الحمراية': [
    'الحمراية المركز',
    'الأحياء الشمالية',
    'الأحياء الجنوبية',
  ],
  'تاغزوت': [
    'تاغزوت المركز',
    'الحي العتيق',
    'الأحياء الجديدة',
  ],
  'الدبيلة': [
    'وسط الدبيلة',
    'الدبيلة الشرقية',
    'الجديدة',
    'حي أكفادو',
    'حي أول نوفمبر 1954',
    'حي الاستقلال الدبيلة',
  ],
  'حساني عبد الكريم': [
    'حساني عبد الكريم المركز',
    'حي الدكار',
    'الحي الغربي',
    'الحي الشرقي',
  ],
  'حاسي خليفة': [
    'حاسي خليفة المركز',
    'حي النصر',
    'حي أولاد احميد',
    'حي الشهداء',
    'حي الهماسية',
    'حي المرزاقة',
    'النزلة الشرقية',
  ],
  'طالب العربي': [
    'طالب العربي المركز',
    'حي بوراس',
    'قارة الطير',
    'غزر جوالي',
    'محيط المعبر الحدودي',
  ],
  'دوار الماء': [
    'دوار الماء المركز',
    'بئر الجديد',
    'بئر الرمان',
  ],
  'سيدي عون': [
    'سيدي عون المركز',
    'قرية البجديدة',
  ],
  'الطريفاوي': [
    'الطريفاوي المركز',
    'قرية ليزيرق',
    'قرية الخبنة',
    'قرية الصحين',
  ],
  'المقرن': [
    'المقرن المركز',
    'حي قطاي',
    'حي بليلة',
  ],
  'بني قشة': [
    'بني قشة المركز',
    'حي بن يونس',
    'الأبيار الجدد',
    'بير السوامش',
    'بوحبلين',
    'الشكشاك',
    'شط الخلة',
    'الجرارة',
    'العماري',
    'البابوش',
    'الحوش',
    'فم الغرسة',
  ],
  'ورماس': [
    'ورماس المركز',
    'الحي العتيق',
  ],
  'العقلة': [
    'العقلة المركز',
    'قرية العقيلة (عقلة أعميش)',
  ],
  'أميه ونسة': [
    'أميه ونسة المركز',
    'بابوخة',
    'بلغيت',
    'بنت المكوشر',
    'بوقفة',
    'جرادة',
    'ذراع الأحمر',
    'الكتف',
  ],
};

export function getNeighborhoodsForMunicipality(municipality: MunicipalityName): string[] {
  return MUNICIPALITY_NEIGHBORHOODS[municipality] || MUNICIPALITY_NEIGHBORHOODS['الوادي'];
}

export const EL_OUED_NEIGHBORHOODS = MUNICIPALITY_NEIGHBORHOODS['الوادي'];

export const STATUS_LABELS: Record<RecordStatus, string> = {
  pending_review: 'بانتظار المراجعة الأولية',
  new: 'جديد',
  in_progress: 'قيد المعالجة',
  completed: 'مكتمل',
};

export const REJECTION_REASON_TITLES: Record<RejectionReasonCode, string> = {
  missing_category: 'عدم تحديد نوع البلاغ',
  missing_location_pin: 'عدم تأكيد الموقع على الخريطة أو عبر GPS',
  out_of_wilaya_bounds: 'إحداثيات خارج النطاق الجغرافي لولاية الوادي',
  missing_street: 'نقص في اسم الشارع أو المعلم القريب',
  invalid_neighborhood: 'حي غير مطابق للبلدية المختارة',
  empty_or_test_text: 'نص تجريبي أو فارغ أو تحية فقط',
  gibberish_repeated_text: 'نص عشوائي أو أحرف مكررة غير مفهومة',
  profanity_or_abuse: 'ألفاظ غير لائقة / إساءة / تحريض (محجوب)',
  off_topic_content: 'محتوى خارج الموضوع (سياسة، إعلانات، دردشة)',
  missing_domain_relevance: 'وصف غير مرتبط بالنظافة أو الإنارة أو التشجير',
  category_mismatch: 'عدم تطابق الوصف مع نوع البلاغ المختار',
  invalid_image_format: 'صيغة صورة غير مدعومة',
  image_too_large_or_small: 'حجم أو أبعاد الصورة غير مطابقة',
  image_screenshot_or_meme: 'لقطة شاشة أو ميم أو صورة مركبة',
  image_selfie_or_face: 'صورة شخصية أو سيلفي أو وجوه',
  image_ad_or_logo: 'شعار أو إعلان تجاري أو منتج',
  image_nsfw_or_violent: 'محتوى مصوّر غير لائق أو عنيف',
  image_off_topic: 'صورة غير متعلقة بالميدان البيئي',
  admin_manual_reject: 'رفض يدوي بعد المراجعة الأولية',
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
