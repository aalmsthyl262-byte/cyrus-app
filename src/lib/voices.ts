export interface NeuralVoice { id: string; label: string; dialect: string; gender: 'أنثى' | 'ذكر'; }
export const NEURAL_VOICES: NeuralVoice[] = [
  { id: 'ar-JO-SanaNeural', label: 'سناء', dialect: 'شامي / أردني', gender: 'أنثى' },
  { id: 'ar-JO-TaimNeural', label: 'تيم', dialect: 'شامي / أردني', gender: 'ذكر' },
  { id: 'ar-EG-SalmaNeural', label: 'سلمى', dialect: 'مصري', gender: 'أنثى' },
  { id: 'ar-EG-ShakirNeural', label: 'شاكر', dialect: 'مصري', gender: 'ذكر' },
  { id: 'ar-AE-FatimaNeural', label: 'فاطمة', dialect: 'خليجي / إماراتي', gender: 'أنثى' },
  { id: 'ar-AE-HamdanNeural', label: 'حمدان', dialect: 'خليجي / إماراتي', gender: 'ذكر' },
  { id: 'ar-SA-ZariyahNeural', label: 'زارية', dialect: 'فصحى / سعودي', gender: 'أنثى' },
  { id: 'ar-SA-HamedNeural', label: 'حامد', dialect: 'فصحى / سعودي', gender: 'ذكر' },
];
export const NEURAL_PREFIX = 'neural:';
export function isNeuralVoice(voiceURI?: string): boolean { return !!voiceURI?.startsWith(NEURAL_PREFIX); }
export function neuralVoiceId(voiceURI?: string): string { return isNeuralVoice(voiceURI) ? voiceURI!.slice(NEURAL_PREFIX.length) : 'ar-JO-SanaNeural'; }
