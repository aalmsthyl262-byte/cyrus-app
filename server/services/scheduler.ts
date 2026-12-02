import { nextOccurrence } from '../lib/time.js';
import { listDueUnnotified, updateReminder } from '../repos/reminders.js';
import { findUserById } from '../repos/users.js';
import { emitToUser } from './events.js';

const CHECK_INTERVAL_MS = 10_000;

let timer: NodeJS.Timeout | null = null;

/**
 * Marks reminders as due once their time has come and pushes a `reminder.due`
 * event to every connected client of that user. Repeating reminders roll
 * forward to their next occurrence.
 */
export function checkDueReminders(atMs = Date.now()): number {
  const due = listDueUnnotified(atMs);
  let announced = 0;
  for (const reminder of due) {
    const user = findUserById(reminder.userId);
    if (!user) continue;
    const isRepeating = reminder.repeat !== 'none';
    const nextDueAt = isRepeating ? nextOccurrence(reminder.dueAt, reminder.repeat, user.timezone, atMs) : null;
    const updated = updateReminder(reminder.userId, reminder.id, {
      notifiedAt: atMs,
      seenAt: null,
      ...(nextDueAt ? { dueAt: nextDueAt } : {}),
    });
    if (!updated) continue;
    emitToUser(reminder.userId, 'reminder.due', {
      reminder: { ...updated, dueAt: reminder.dueAt },
      nextDueAt,
    });
    announced += 1;
  }
  return announced;
}

export function startScheduler(): void {
  if (timer) return;
  timer = setInterval(() => {
    try {
      checkDueReminders();
    } catch (err) {
      console.error('[scheduler] failed to check reminders:', err);
    }
  }, CHECK_INTERVAL_MS);
  timer.unref?.();
}

export function stopScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
