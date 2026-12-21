import {
  CATEGORY_LABELS,
  getNeighborhoodsForMunicipality,
  MUNICIPALITIES,
  type MunicipalityName,
  type PillarCategory,
  type RejectionReasonCode,
} from '../types/rasd';

export interface ValidationInput {
  category: PillarCategory | '' | null;
  municipality: MunicipalityName;
  neighborhood: string;
  street: string;
  title: string;
  notes?: string;
  lat: number;
  lng: number;
  locationConfirmed: boolean;
}

export interface TextValidationResult {
  valid: boolean;
  reasonCode?: RejectionReasonCode;
  message?: string;
  hint?: string;
}

export interface ImageRuleCheckResult {
  valid: boolean;
  reasonCode?: RejectionReasonCode;
  message?: string;
  width?: number;
  height?: number;
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;

const MIN_IMAGE_BYTES = 4 * 1024; // 4 KB
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MIN_IMAGE_DIMENSION = 160;

// Exact common smartphone/desktop screenshot resolutions (portrait & landscape)
const COMMON_SCREENSHOT_DIMENSIONS = new Set([
  '720x1280',
  '720x1520',
  '720x1560',
  '720x1600',
  '720x1612',
  '720x1640',
  '750x1334',
  '828x1792',
  '1080x1920',
  '1080x2160',
  '1080x2280',
  '1080x2340',
  '1080x2400',
  '1080x2408',
  '1080x2460',
  '1125x2436',
  '1170x2532',
  '1179x2556',
  '1200x2670',
  '1220x2712',
  '1242x2208',
  '1242x2688',
  '1284x2778',
  '1290x2796',
  '1440x2560',
  '1440x2960',
  '1440x3040',
  '1440x3088',
  '1440x3120',
  '1440x3168',
  '1440x3200',
  '1280x720',
  '1366x768',
  '1440x900',
  '1536x864',
  '1600x900',
  '1920x1080',
  '2560x1440',
]);

// El Oued Province & immediate border safety bounding box
const EL_OUED_BOUNDS = {
  minLat: 31.0,
  maxLat: 35.2,
  minLng: 4.2,
  maxLng: 9.2,
};

/**
 * Normalize Arabic, French, and Algerian Darija text for resilient filtering
 * while leaving user display inputs completely untouched.
 */
export function normalizeModerationText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFKC')
    // Remove Arabic diacritics & tatweel
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200B-\u200F\uFEFF]/g, '')
    // Normalize Arabic letters
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    // Normalize French accents
    .replace(/[àâä]/g, 'a')
    .replace(/[éèêë]/g, 'e')
    .replace(/[îï]/g, 'i')
    .replace(/[ôö]/g, 'o')
    .replace(/[ùûü]/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDeobfuscatedLatinAndDarija(raw: string): string {
  const norm = normalizeModerationText(raw);
  return norm
    // Arabizi & common leetspeak
    .replace(/3/g, 'ع')
    .replace(/7/g, 'ح')
    .replace(/5/g, 'خ')
    .replace(/9/g, 'ق')
    .replace(/2/g, 'ا')
    .replace(/6/g, 'ط')
    .replace(/8/g, 'غ')
    .replace(/\$/g, 's')
    .replace(/@/g, 'a')
    .replace(/!/g, 'i')
    .replace(/1/g, 'i')
    .replace(/0/g, 'o')
    // Collapse repeated letters inside obfuscated words (e.g., كككلب -> كلب)
    .replace(/(.)\1{2,}/gu, '$1');
}

function extractMeaningfulWords(text: string): string[] {
  const matches = normalizeModerationText(text).match(/[a-z\u0621-\u064A]{2,}/gu);
  return matches || [];
}

// Test, greeting-only, or placeholder inputs
const TEST_AND_GREETING_EXACT = new Set([
  'تجربه',
  'تجريب',
  'تجريبي',
  'بلاغ تجريبي',
  'اختبار',
  'تست',
  'تيست',
  'فحص',
  'معاينه',
  'مرحبا',
  'اهلا',
  'هلا',
  'السلام عليكم',
  'سلام عليكم',
  'سلام',
  'صباح الخير',
  'مساء الخير',
  'شكرا',
  'عفوا',
  'لا شيء',
  'لايوجد',
  'بدون',
  'غير معروف',
  'test',
  'testing',
  'test 123',
  'essai',
  'demo',
  'sample',
  'hello',
  'hi',
  'bonjour',
  'bonsoir',
  'salut',
  'coucou',
  'ok',
  'okay',
  'none',
  'null',
  'asdf',
  'qwerty',
  'azerty',
  'zxcv',
  'شسيب',
  'ضصثق',
  'فغعه',
  'ابجد',
]);

const TEST_TOKENS = [
  'تجربه',
  'تجريبي',
  'اختبار',
  'تيست',
  'تست',
  'testing',
  'essai',
  'qwerty',
  'azerty',
  'asdf',
  'شسيب',
  'ضصثق',
];

// Multilingual profanity, slurs, insults, incitement & defamation stems (never logged or echoed)
const PROFANITY_AND_ABUSE_WORDS = [
  // Arabic profanity & insults
  'كلب',
  'حمار',
  'حيوان',
  'بهيمه',
  'تافه',
  'حقير',
  'سافل',
  'منحط',
  'وقح',
  'وسخ',
  'نجس',
  'خبيث',
  'ابن الحرام',
  'ولاد الحرام',
  'ولد الحرام',
  'عاهره',
  'شرموط',
  'قحبه',
  'زانية',
  'منيوك',
  'نيك',
  'انيك',
  'طيز',
  'كس ',
  'زبي',
  'زب ',
  'بزاز',
  'متناك',
  'عرص',
  'ديوث',
  'خنزير',
  'يلعن',
  'لعنه الله',
  'تفو',
  'غبي',
  'احمق',
  'مختل',
  'مجنون',
  // Darija profanity & insults (Latin & Arabic)
  'زمر',
  'مقود',
  'تقميد',
  'رخيس',
  'شيات',
  'عطيها',
  'قود',
  'تقود',
  'روح تقود',
  'طز',
  'طحان',
  'خامج',
  'بغل',
  'معفون',
  'نعل دين',
  'ينعل',
  'nik',
  'nyk',
  'kahba',
  'qahba',
  '9ahba',
  'zamel',
  'tahan',
  'ta7an',
  'zebi',
  'zbi',
  '9awed',
  'kawed',
  'tfo',
  'tfou',
  'khra',
  '5ra',
  'hmar',
  '7mar',
  'kalb',
  // French profanity & insults
  'merde',
  'putain',
  'pute',
  'salope',
  'connard',
  'connasse',
  'encule',
  'batard',
  'fdp',
  'ntm',
  'nique',
  'bordel',
  'cul',
  'bite',
  'couille',
  'con ',
  'cretin',
  'idiot',
  // Defamation & personal attacks / incitement
  'حرامي',
  'سراق',
  'سراقين',
  'مرتشي',
  'مرتشين',
  'فاسدون',
  'عصابه',
  'مافيا',
  'خونه',
  'خاين',
  'اقتل',
  'نقتلو',
  'تقتلو',
  'حرق البلديه',
  'احرقو',
  'تفجير',
  'نكسرو',
  'تكسير',
  'فوضي',
  'تهديد',
  'voleur',
  'corrompu',
];

// Off-topic keywords (politics, commercial ads, buying/selling, chat, sports, general Q&A)
const OFF_TOPIC_PATTERNS: RegExp[] = [
  /(https?:\/\/|www\.|t\.me\/|wa\.me\/|bit\.ly\/)/i,
  /(للبيع|للشراء|للايجار|للكراء|بثمن|بسعر|تخفيض|عرض خاص|توصيل مجاني|سومه|دج للبيع|شقه للبيع|سياره للبيع|هاتف للبيع|ايفون|توظيف|فرصه عمل|ابحث عن عمل)/u,
  /(a vendre|prix|promo|livraison|whatsapp|telegram|facebook|tiktok|instagram|snapchat)/i,
  /(انتخابات|حمله انتخابيه|برلمان|حزب سياسي|معارضه|رئاسيات|تشريعيات|سياسه|politique|election|parti politique|manifestation)/iu,
  /(كيف حالك|كيفاش راك|شكون يعرف|ممكن سؤال|عندي سؤال|استفسار عام|نكته|مباراه|كره القدم|برشلونه|ريال مدريد|المنتخب|وصفه طبخ|شروق الشمس)/u,
  /(05|06|07)\d{8}/, // Algerian mobile ad numbers
];

const CATEGORY_KEYWORDS: Record<PillarCategory, string[]> = {
  cleanliness: [
    'نفاي',
    'قمام',
    'زبال',
    'زبل',
    'وسخ',
    'اوساخ',
    'فضلات',
    'مخلفات',
    'ردم',
    'انقاض',
    'بناء',
    'حاوي',
    'برميل',
    'سله',
    'كيس',
    'اكياس',
    'نقطه سوداء',
    'نقاط سوداء',
    'مفرغ',
    'مصب',
    'حرق',
    'دخان',
    'رائحه',
    'روائح',
    'حشرات',
    'بعوض',
    'قوارض',
    'جرذان',
    'كلاب ضاله',
    'تنظيف',
    'كنس',
    'رفع',
    'شاحنه',
    'بالوع',
    'مجاري',
    'صرف صحي',
    'مياه قذره',
    'طريق',
    'رصيف',
    'حي',
    'سوق',
    'تراكم',
    'رمي',
    'عشوائي',
    'poubelle',
    'dechet',
    'ordure',
    'salete',
    'decharge',
    'nettoyage',
    'gravat',
    'zbel',
    'kacha',
  ],
  lighting: [
    'انار',
    'اضاء',
    'مصباح',
    'مصابيح',
    'لمب',
    'فانوس',
    'عمود',
    'اعمده',
    'بوطو',
    'كابل',
    'كوابل',
    'سلك',
    'اسلاك',
    'خيط',
    'كهرب',
    'عطب',
    'عطل',
    'خزان',
    'لوحه تحكم',
    'قاطع',
    'محول',
    'تيار',
    'ظلام',
    'مظلم',
    'معتم',
    'عتمه',
    'منطفئ',
    'طافي',
    'مطف',
    'لا يشتعل',
    'ما يشعلش',
    'لا يعمل',
    'ما يخدمش',
    'محترق',
    'مكسور',
    'سقوط',
    'تخريب',
    'سرقه',
    'شراره',
    'تماس',
    'صعق',
    'ليد',
    'led',
    'eclairage',
    'lampadaire',
    'lampe',
    'ampoule',
    'poteau',
    'cable',
    'panne',
    'lumiere',
    'noir',
    'obscurite',
  ],
  afforestation: [
    'تشجير',
    'شجر',
    'اشجار',
    'شتل',
    'شتلات',
    'غرس',
    'غراس',
    'نخيل',
    'نخل',
    'فسيل',
    'سقي',
    'ري',
    'ماء',
    'تقطير',
    'انبوب',
    'شبكه سقي',
    'مساحه خضراء',
    'مساحات خضراء',
    'حديق',
    'بستان',
    'منتزه',
    'عشب',
    'اعشاب',
    'نبات',
    'ورود',
    'رمل',
    'رمال',
    'زحف الرمال',
    'جفاف',
    'يبس',
    'يابس',
    'ذبل',
    'ذبول',
    'تقليم',
    'زبر',
    'كسر',
    'ترب',
    'حوض',
    'سياج',
    'سوسه',
    'غابات',
    'اخضر',
    'خضراء',
    'arbre',
    'plantation',
    'reboisement',
    'palmier',
    'arrosage',
    'irrigation',
    'espace vert',
    'jardin',
    'parc',
    'secheresse',
    'elagage',
    'sable',
  ],
};

function matchesAnyKeyword(normalizedText: string, stems: string[]): number {
  let hits = 0;
  for (const stem of stems) {
    if (normalizedText.includes(stem)) {
      hits += 1;
    }
  }
  return hits;
}

function hasProfanityOrAbuse(rawText: string): boolean {
  const norm = normalizeModerationText(rawText);
  const deobf = normalizeDeobfuscatedLatinAndDarija(rawText);
  const collapsed = norm.replace(/[^\p{L}\p{N}]/gu, '');
  const collapsedDeobf = deobf.replace(/[^\p{L}\p{N}]/gu, '');

  for (const term of PROFANITY_AND_ABUSE_WORDS) {
    const cleanTerm = normalizeModerationText(term);
    if (!cleanTerm) continue;
    // Word-boundary-aware check on normalized spaces OR full token inside obfuscated Latin/Arabic
    const padded = ` ${norm} `;
    if (padded.includes(` ${cleanTerm}`) || norm.includes(cleanTerm) && cleanTerm.length >= 4) {
      return true;
    }
    const cleanNoSpace = cleanTerm.replace(/\s+/g, '');
    if (cleanNoSpace.length >= 4 && (collapsed.includes(cleanNoSpace) || collapsedDeobf.includes(cleanNoSpace))) {
      return true;
    }
  }
  return false;
}

function looksLikeGibberishOrRepeated(rawText: string): boolean {
  const norm = normalizeModerationText(rawText);
  if (!norm) return true;

  // 4+ identical characters in a row (e.g., اااااا / hhhhh / 11111)
  const noSpace = norm.replace(/\s+/g, '');
  if (/(.)\1{3,}/u.test(noSpace)) return true;

  // Repeated 2-char syllables (e.g. هههه / خخخخ / ححح / ababab)
  if (/(.{1,2})\1{2,}/u.test(noSpace) && noSpace.length <= 16) return true;

  // Keyboard smash substrings
  const smashPatterns = ['asdf', 'qwer', 'zxcv', 'azerty', 'شسيب', 'ضصثق', 'ثقفغ', 'يبلات', 'نمتك'];
  if (smashPatterns.some((p) => noSpace.includes(p))) return true;

  // Mostly digits or punctuation instead of words
  const letterCount = (norm.match(/[a-z\u0621-\u064A]/gu) || []).length;
  if (letterCount < 6 || letterCount / Math.max(1, noSpace.length) < 0.45) {
    return true;
  }

  return false;
}

/**
 * Validate complete report fields before submission or image vision check.
 * Strictly preserves form inputs on failure and returns a polite Arabic explanation.
 */
export function validateReportSubmission(input: ValidationInput): TextValidationResult {
  // 1. Category required
  if (!input.category || !['cleanliness', 'lighting', 'afforestation'].includes(input.category)) {
    return {
      valid: false,
      reasonCode: 'missing_category',
      message: 'يرجى تحديد نوع البلاغ الرسمي أولاً (نفايات ونظافة، إنارة عمومية، أو تشجير).',
    };
  }

  // 2. Official El Oued Municipality + Neighborhood verification
  if (!MUNICIPALITIES.includes(input.municipality)) {
    return {
      valid: false,
      reasonCode: 'invalid_neighborhood',
      message: 'يرجى اختيار بلدية معتمدة ضمن بلديات ولاية الوادي الـ 22.',
    };
  }

  const validHoods = getNeighborhoodsForMunicipality(input.municipality);
  if (!validHoods.includes(input.neighborhood)) {
    return {
      valid: false,
      reasonCode: 'invalid_neighborhood',
      message: `الحي المحدد غير تابع لقائمة أحياء بلدية ${input.municipality}. يرجى الاختيار من القائمة الرسمية.`,
    };
  }

  // 3. Geographic location confirmation (GPS or explicit map pin / coordinate adjustment)
  if (!input.locationConfirmed) {
    return {
      valid: false,
      reasonCode: 'missing_location_pin',
      message: 'يرجى تحديد موقع الحادثة بدقة عبر النقر على الخريطة أو الضغط على زر تحديد الموقع (GPS) قبل الإرسال.',
    };
  }

  if (
    !Number.isFinite(input.lat) ||
    !Number.isFinite(input.lng) ||
    input.lat < EL_OUED_BOUNDS.minLat ||
    input.lat > EL_OUED_BOUNDS.maxLat ||
    input.lng < EL_OUED_BOUNDS.minLng ||
    input.lng > EL_OUED_BOUNDS.maxLng
  ) {
    return {
      valid: false,
      reasonCode: 'out_of_wilaya_bounds',
      message: 'الإحداثيات المحددة تقع خارج النطاق الجغرافي لولاية الوادي. يرجى ضبط الدبوس داخل حدود الولاية.',
    };
  }

  // 4. Street / nearby landmark required & clean
  const streetTrim = (input.street || '').trim();
  const streetLetters = (normalizeModerationText(streetTrim).match(/[a-z\u0621-\u064A]/gu) || []).length;
  if (streetTrim.length < 3 || streetLetters < 3) {
    return {
      valid: false,
      reasonCode: 'missing_street',
      message: 'يرجى كتابة اسم الشارع أو معلم قريب واضح (مثال: أمام المدرسة الابتدائية أو قرب المسجد).',
    };
  }

  const combinedText = `${input.title} ${input.notes || ''} ${streetTrim}`;

  // 5. Profanity / abuse / incitement / defamation filter (multilingual)
  if (hasProfanityOrAbuse(combinedText)) {
    return {
      valid: false,
      reasonCode: 'profanity_or_abuse',
      message:
        'يُرفض البلاغ لاحتوائه على ألفاظ غير لائقة أو عبارات إساءة أو تحريض. يُقبل فقط البلاغ الرسمي المحترم الخاص بالنظافة أو الإنارة أو التشجير.',
    };
  }

  // 6. Test / greeting-only / empty description
  const normTitle = normalizeModerationText(input.title);
  const normFull = normalizeModerationText(`${input.title} ${input.notes || ''}`);
  if (!normTitle || TEST_AND_GREETING_EXACT.has(normTitle) || TEST_AND_GREETING_EXACT.has(normFull)) {
    return {
      valid: false,
      reasonCode: 'empty_or_test_text',
      message:
        'لا يُقبل الإرسال التجريبي أو التحية فقط. يرجى كتابة بلاغ ميداني حقيقي يصف المشكلة وموقعها بدقة.',
    };
  }
  if (TEST_TOKENS.some((tok) => normTitle === tok || normTitle.startsWith(`${tok} `))) {
    return {
      valid: false,
      reasonCode: 'empty_or_test_text',
      message: 'يُرفض النص التجريبي. يرجى وصف الحالة الميدانية الفعلية فقط.',
    };
  }

  // 7. Off-topic content (politics, ads, sales, chat, links, phone spam)
  if (OFF_TOPIC_PATTERNS.some((re) => re.test(normFull) || re.test(combinedText))) {
    return {
      valid: false,
      reasonCode: 'off_topic_content',
      message:
        'يُقبل فقط البلاغ الرسمي الخاص بالنفايات أو الإنارة العمومية أو التشجير، وتُرفض الإعلانات والروابط والمحتوى السياسي أو الشخصي.',
    };
  }

  // 8. Minimum serious description length & anti-gibberish
  const titleWords = extractMeaningfulWords(input.title);
  const uniqueTitleWords = new Set(titleWords);
  if (normTitle.length < 10 || uniqueTitleWords.size < 2 || looksLikeGibberishOrRepeated(input.title)) {
    return {
      valid: false,
      reasonCode: 'gibberish_repeated_text',
      message:
        'يرجى كتابة وصف ميداني جاد ومفهوم (كلمتين حقيقيتين و10 أحرف على الأقل)، بعيداً عن التكرار أو الرموز العشوائية.',
    };
  }

  if (input.notes && input.notes.trim().length > 0) {
    const notesNorm = normalizeModerationText(input.notes);
    if (notesNorm.length >= 4 && /(.)\1{4,}/u.test(notesNorm.replace(/\s+/g, ''))) {
      return {
        valid: false,
        reasonCode: 'gibberish_repeated_text',
        message: 'حقل الملاحظات يحتوي على أحرف مكررة عشوائياً. يرجى كتابة تفاصيل مفيدة أو تركه فارغاً.',
      };
    }
  }

  // 9. Strict semantic relevance to Cleanliness / Lighting / Afforestation
  const cleanlinessScore = matchesAnyKeyword(normFull, CATEGORY_KEYWORDS.cleanliness);
  const lightingScore = matchesAnyKeyword(normFull, CATEGORY_KEYWORDS.lighting);
  const afforestationScore = matchesAnyKeyword(normFull, CATEGORY_KEYWORDS.afforestation);

  const scores: Record<PillarCategory, number> = {
    cleanliness: cleanlinessScore,
    lighting: lightingScore,
    afforestation: afforestationScore,
  };

  const selectedScore = scores[input.category];
  if (selectedScore === 0) {
    // Check if it clearly matches one of the other two official categories
    const bestOther = (['cleanliness', 'lighting', 'afforestation'] as PillarCategory[])
      .filter((c) => c !== input.category)
      .sort((a, b) => scores[b] - scores[a])[0];

    if (scores[bestOther] > 0) {
      return {
        valid: false,
        reasonCode: 'category_mismatch',
        message: `وصف البلاغ يشير إلى محور «${CATEGORY_LABELS[bestOther]}» بينما النوع المختار حالياً هو «${CATEGORY_LABELS[input.category]}». يرجى اختيار نوع البلاغ المطابق أو تعديل الوصف.`,
      };
    }

    return {
      valid: false,
      reasonCode: 'missing_domain_relevance',
      message:
        'يُقبل فقط البلاغ الرسمي المرتبط مباشرة بمشاكل النفايات والنظافة، أو أعطاب الإنارة العمومية، أو التشجير والمساحات الخضراء. يرجى توضيح المشكلة في الوصف.',
    };
  }

  return { valid: true };
}

/**
 * Deterministic pre-upload image checks (format, size, filename, resolution, blank frame, screenshot heuristic).
 */
export async function validateImageFileRules(file: File): Promise<ImageRuleCheckResult> {
  const mime = (file.type || '').toLowerCase();
  const extOk = ALLOWED_IMAGE_EXT_RE.test(file.name || '');

  if (!ALLOWED_IMAGE_MIME.has(mime) && !(mime === '' && extOk)) {
    return {
      valid: false,
      reasonCode: 'invalid_image_format',
      message: 'صيغة الصورة غير مدعومة. يُسمح فقط بالصور بصيغة JPG أو PNG أو WEBP.',
    };
  }

  if (file.size < MIN_IMAGE_BYTES) {
    return {
      valid: false,
      reasonCode: 'image_too_large_or_small',
      message: 'حجم الصورة صغير جداً أو تالف. يرجى إرفاق صورة ميدانية حقيقية واضحة.',
    };
  }

  if (file.size > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      reasonCode: 'image_too_large_or_small',
      message: 'حجم الصورة يتجاوز الحد المسموح (10 ميغابايت). يرجى اختيار صورة أصغر.',
    };
  }

  const lowerName = (file.name || '').toLowerCase();
  if (
    /(screenshot|screen_shot|screen-shot|capture|snip|لقطة|meme|selfie|avatar|profile|logo|banner|flyer|poster|sticker|ad_)/i.test(
      lowerName
    )
  ) {
    const isScreenshotName = /(screenshot|screen_shot|screen-shot|capture|snip|لقطة|meme|sticker)/i.test(
      lowerName
    );
    return {
      valid: false,
      reasonCode: isScreenshotName ? 'image_screenshot_or_meme' : 'image_ad_or_logo',
      message:
        'تُرفض لقطات الشاشة والشعارات والصور الترويجية والملصقات. يرجى إرفاق صورة ميدانية حقيقية للموقع.',
    };
  }

  // Decode image onto canvas to inspect dimensions, aspect ratio, and color variance
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('تعذر قراءة الصورة.'));
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('ملف الصورة تالف أو غير قابل للعرض.'));
    el.src = rawUrl;
  }).catch(() => null);

  if (!img) {
    return {
      valid: false,
      reasonCode: 'invalid_image_format',
      message: 'ملف الصورة تالف أو غير صالح. يرجى اختيار صورة واضحة بصيغة JPG أو PNG أو WEBP.',
    };
  }

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  if (w < MIN_IMAGE_DIMENSION || h < MIN_IMAGE_DIMENSION) {
    return {
      valid: false,
      reasonCode: 'image_too_large_or_small',
      message: 'أبعاد الصورة صغيرة جداً ولا تكفي للمعاينة الميدانية (الحد الأدنى 160×160 بكسل).',
    };
  }

  // Reject exact screenshot pixel resolutions or extreme tall mobile screen strips
  const dimKey = `${w}x${h}`;
  const aspect = w / h;
  if (COMMON_SCREENSHOT_DIMENSIONS.has(dimKey) || aspect < 0.48 || aspect > 2.35) {
    return {
      valid: false,
      reasonCode: 'image_screenshot_or_meme',
      message:
        'الصورة تبدو كلقطة شاشة (Screenshot) أو شريط عرض غير ميداني. يُرجى التقاط صورة مباشرة للموقع الميداني.',
    };
  }

  // Sample canvas luminance variance to reject solid/blank/covered-camera frames
  try {
    const sampleSize = 32;
    const canvas = document.createElement('canvas');
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
      const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;
      let sum = 0;
      let sumSq = 0;
      const count = sampleSize * sampleSize;
      for (let i = 0; i < data.length; i += 4) {
        const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        sum += luma;
        sumSq += luma * luma;
      }
      const mean = sum / count;
      const variance = Math.max(0, sumSq / count - mean * mean);
      const stdDev = Math.sqrt(variance);
      if (stdDev < 7) {
        return {
          valid: false,
          reasonCode: 'image_too_large_or_small',
          message: 'الصورة داكنة تماماً أو فارغة ولا تُظهر أي معالم ميدانية واضحة.',
        };
      }
    }
  } catch {
    // Non-blocking if canvas pixel read is restricted
  }

  return { valid: true, width: w, height: h };
}
