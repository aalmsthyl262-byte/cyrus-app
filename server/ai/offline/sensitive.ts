import type { MemoryCategory } from '../../types.js';
import { fold, rx, WORD_END as E, WORD_START as B } from './arabic.js';

/**
 * Conservative detector for information that must never be stored without an
 * explicit confirmation from the user. It is intentionally broad: a false
 * positive only means "ask first".
 */
const RULES: Array<{ re: RegExp; reason: string }> = [
  // Health
  {
    re: rx(
      `${B}(?:دوا|دواء|ادويه|مرض|مريض|مرضى|طبيب|دكتور|سكري|ضغط|اكتئاب|قلق|نفسي|عمليه|جراحه|تحليل|فحص|حمل|حامل|علاج|منوم|ادمان|كحول|تدخين|سجاير|قلب|سرطان|ربو|حساسيه|وزني|وزن|رجيم|فيتامين)${E}`,
    ),
    reason: 'health',
  },
  // Religion
  {
    re: rx(
      `${B}(?:دين|اسلام|مسيحي|مسلم|صلاه|صلى|صلي|بصلي|نصلي|صوم|صيام|بصوم|صايم|صائم|رمضان|حجاب|كنيس|انجيل|قران|تورات|ملحد|شيعي|سني)${E}`,
    ),
    reason: 'religion',
  },
  // Politics
  {
    re: rx(
      `${B}(?:سياسه|سياسي|حزب|انتخاب|انتخابات|نتنياهو|عباس|حماس|فتح|جهاد|احتلال|استيطان|يسار|يمين|مرشح|تصويت)${E}`,
    ),
    reason: 'politics',
  },
  // Money
  {
    re: rx(
      `${B}(?:راتب|راتبي|معاش|معاشي|قرض|قرضي|بنك|بنكي|حسابي|بطاقه|بطاقتي|فيزا|ضريبه|محفظه|بيتكوين|دولار|دينار|شيكل|مدين|ديون|ديوني|سلفه|سلف)${E}`,
    ),
    reason: 'finance',
  },
  // Identity & contact details
  {
    re: rx(`${B}(?:هويه|رقم الهويه|جواز سفر|باسبور|رقم الهاتف|رقمي|عنواني|العنوان|شارع|بناية|شقة|كلمه المرور|باسورد|رقم سري|pin)${E}`),
    reason: 'identity',
  },
  // Long digit runs look like phone numbers / ID numbers.
  { re: /(?<!\d)\d{7,}(?!\d)/, reason: 'identity' },
  // Intimate / conflict topics
  { re: rx(`${B}(?:مطلق|طليق|خيانه|خانني|عنف|ضرب|اغتصاب|تحرش)${E}`), reason: 'private' },
];

export interface Sensitivity {
  sensitive: boolean;
  reason?: string;
}

export function detectSensitive(text: string): Sensitivity {
  const folded = fold(text);
  for (const rule of RULES) {
    if (rule.re.test(folded)) return { sensitive: true, reason: rule.reason };
  }
  return { sensitive: false };
}

const CATEGORY_RULES: Array<{ re: RegExp; category: MemoryCategory }> = [
  { re: rx(`${B}(?:بحب|احب|بكره|اكره|ما بحب|مش بحب|بفضل|زاكي|طعمتي|لوني|لونه|هوايه|هوايات|موسيقى|غنا|رياضه|كره القدم|سباحه|قري|كتاب|كتب|افلام|مسلسلات)${E}`), category: 'preferences' },
  { re: rx(`${B}(?:بشتغل|اشتغل|شغل|وظيفه|مهندس|مهندسه|دكتور|دكتوره|محامي|محاميه|معلم|معلمه|طالب|طالبه|بدرس|ادرس|جامعه|كليه|مدرسه|شركه|مكتب|مدير|موظف)${E}`), category: 'work' },
  { re: rx(`${B}(?:ساكن|ساكنه|بيت|شقة|مدينه|قريه|بلده|رام الله|غزه|نابلس|القدس|الخليل|جنين|طولكرم|قلقيليه|بيت لحم|اريحا|حيفا|الناصره|يافا|عكا|بئر السبع|الداخل|الضفه|امريكا|كندا|المانيا|بريطانيا)${E}`), category: 'personal' },
  { re: rx(`${B}(?:امي|ام|ابوي|اب|اخي|اختي|اخت|اخ|اخوه|اخوات|اخواني|اخواتي|مرتي|زوجي|زوجتي|اولادي|ولدي|بنتي|ابني|ابنتي|صاحبي|صاحبتي|صديقي|صديقتي|عائلتي|اهلي|جدتي|جدي|خالي|خالتي|عمي|عمتي|خطيبتي|خطيبي)${E}`), category: 'relationships' },
  { re: rx(`${B}(?:هدفي|خطتي|بفكر|بدي|طموح|احلم|حلم|اتعلم|اشتري|اسافر|مشروع)${E}`), category: 'goals' },
  { re: rx(`${B}(?:دوا|دواء|مرض|طبيب|سكري|ضغط|ريجيم|وزن|نوم|نومه|صحة|صحي|تمارين)${E}`), category: 'health' },
];

export function categorizeMemory(text: string): MemoryCategory {
  const folded = fold(text);
  for (const rule of CATEGORY_RULES) {
    if (rule.re.test(folded)) return rule.category;
  }
  return 'general';
}
