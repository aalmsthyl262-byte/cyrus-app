import { describe, expect, it } from 'vitest';
import { evaluateExpression } from '../../server/ai/offline/engine.js';
import {
  extractAssistantRename,
  extractExplicitMemory,
  extractInferredMemory,
  extractUserName,
} from '../../server/ai/offline/memoryParser.js';
import { categorizeMemory, detectSensitive } from '../../server/ai/offline/sensitive.js';

describe('evaluateExpression', () => {
  it('evaluates arithmetic safely', () => {
    expect(evaluateExpression('3 * 5')).toBe(15);
    expect(evaluateExpression('12 + 7')).toBe(19);
    expect(evaluateExpression('(2 + 3) * 4')).toBe(20);
    expect(evaluateExpression('10 / 4')).toBe(2.5);
    expect(evaluateExpression('2 ^ 10')).toBe(1024);
    expect(evaluateExpression('7 % 3')).toBe(1);
    expect(evaluateExpression('-4 + 10')).toBe(6);
  });

  it('rejects malformed input', () => {
    expect(evaluateExpression('3 *')).toBeNull();
    expect(evaluateExpression('10 / 0')).toBeNull();
    expect(evaluateExpression('alert(1)')).toBeNull();
    expect(evaluateExpression('5')).toBeNull();
    expect(evaluateExpression('')).toBeNull();
  });
});

describe('memory extraction', () => {
  it('extracts explicit memory commands', () => {
    expect(extractExplicitMemory('تذكر إني بحب القهوة السادة')).toBe('بحب القهوة السادة');
    expect(extractExplicitMemory('يا CYRUS احفظ: عندي أخت اسمها رنا')).toBe('عندي أخت اسمها رنا');
    expect(extractExplicitMemory('خلي ببالك إنو موعدي يوم الخميس')).toBe('موعدي يوم الخميس');
    expect(extractExplicitMemory('مرحبا كيفك')).toBeNull();
  });

  it('extracts names', () => {
    expect(extractUserName('اسمي سامي')).toBe('سامي');
    expect(extractUserName('معك ليلى')).toBe('ليلى');
    expect(extractUserName('أنا تعبان')).toBeNull();
    expect(extractAssistantRename('غير اسمك ل زيد')).toBe('زيد');
    expect(extractAssistantRename('اسمك من هلأ سارة')).toBe('سارة');
    expect(extractAssistantRename('شو اسمك')).toBeNull();
  });

  it('proposes only clear personal facts', () => {
    expect(extractInferredMemory('أنا بحب القهوة')?.content).toBe('بحب القهوة');
    expect(extractInferredMemory('أنا ساكن في رام الله')?.category).toBe('personal');
    expect(extractInferredMemory('بشتغل مهندس برمجيات')?.category).toBe('work');
    expect(extractInferredMemory('عمري ٣٠ سنة')?.content).toContain('٣٠');
    // Not facts about the user.
    expect(extractInferredMemory('شو بتحب تشرب؟')).toBeNull();
    expect(extractInferredMemory('أنا بحبك')).toBeNull();
    expect(extractInferredMemory('ذكرني بكرا أروح عالدكتور')).toBeNull();
  });
});

describe('sensitivity', () => {
  it('flags sensitive topics and long digit runs', () => {
    expect(detectSensitive('عندي سكري').sensitive).toBe(true);
    expect(detectSensitive('بصلي كل يوم').sensitive).toBe(true);
    expect(detectSensitive('راتبي ٥٠٠٠').sensitive).toBe(true);
    expect(detectSensitive('رقمي 0599123456').sensitive).toBe(true);
    expect(detectSensitive('بحب القهوة السادة').sensitive).toBe(false);
    expect(detectSensitive('ساكن في رام الله').sensitive).toBe(false);
  });

  it('categorises memories', () => {
    expect(categorizeMemory('بحب القهوة السادة')).toBe('preferences');
    expect(categorizeMemory('بشتغل مهندس')).toBe('work');
    expect(categorizeMemory('ساكن في رام الله')).toBe('personal');
    expect(categorizeMemory('عندي أخت اسمها رنا')).toBe('relationships');
    expect(categorizeMemory('شي عشوائي')).toBe('general');
  });
});
