import { z } from 'zod';
import { badRequest } from './errors.js';

export function parseBody<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw badRequest(issue?.message || 'البيانات اللي وصلتك مش صالحة', 'validation_error');
  }
  return result.data;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, 'المنطقة الزمنية مش صالحة');

export const idParamSchema = z.string().min(1).max(64);

export const memoryCategories = [
  'general',
  'preferences',
  'personal',
  'work',
  'health',
  'relationships',
  'goals',
  'other',
] as const;

export const repeatRules = ['none', 'daily', 'weekdays', 'weekly', 'monthly'] as const;

export const aiModes = ['auto', 'offline', 'pollinations', 'ollama', 'gemini', 'groq', 'openai'] as const;
export const assistantStyles = ['friendly', 'practical', 'witty', 'formal'] as const;
