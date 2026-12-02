import { getDb, newId, now } from '../db/index.js';
import type { Reminder, ReminderSource, ReminderStatus, RepeatRule } from '../types.js';

interface ReminderRow {
  id: string;
  user_id: string;
  title: string;
  note: string | null;
  due_at: number;
  repeat: string;
  status: string;
  notified_at: number | null;
  seen_at: number | null;
  source: string;
  conversation_id: string | null;
  created_at: number;
  updated_at: number;
}

function mapReminder(row: ReminderRow): Reminder {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    note: row.note,
    dueAt: row.due_at,
    repeat: (row.repeat as RepeatRule) || 'none',
    status: row.status as ReminderStatus,
    notifiedAt: row.notified_at,
    seenAt: row.seen_at,
    source: (row.source as ReminderSource) || 'ui',
    conversationId: row.conversation_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface ListRemindersOptions {
  status?: ReminderStatus | 'all';
  from?: number;
  to?: number;
  limit?: number;
}

export function listReminders(userId: string, opts: ListRemindersOptions = {}): Reminder[] {
  const where = ['user_id = ?'];
  const values: unknown[] = [userId];
  if (opts.status && opts.status !== 'all') {
    where.push('status = ?');
    values.push(opts.status);
  }
  if (opts.from !== undefined) {
    where.push('due_at >= ?');
    values.push(opts.from);
  }
  if (opts.to !== undefined) {
    where.push('due_at <= ?');
    values.push(opts.to);
  }
  const limit = Math.min(Math.max(opts.limit ?? 300, 1), 1000);
  const rows = getDb()
    .prepare(`SELECT * FROM reminders WHERE ${where.join(' AND ')} ORDER BY due_at ASC LIMIT ?`)
    .all(...values, limit) as ReminderRow[];
  return rows.map(mapReminder);
}

export function getReminder(userId: string, id: string): Reminder | null {
  const row = getDb()
    .prepare('SELECT * FROM reminders WHERE id = ? AND user_id = ?')
    .get(id, userId) as ReminderRow | undefined;
  return row ? mapReminder(row) : null;
}

export function createReminder(
  userId: string,
  input: {
    title: string;
    note?: string | null;
    dueAt: number;
    repeat?: RepeatRule;
    source?: ReminderSource;
    conversationId?: string | null;
  },
): Reminder {
  const id = newId();
  const ts = now();
  getDb()
    .prepare(
      `INSERT INTO reminders (id, user_id, title, note, due_at, repeat, status, source, conversation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
    )
    .run(
      id,
      userId,
      input.title.trim(),
      input.note ?? null,
      input.dueAt,
      input.repeat ?? 'none',
      input.source ?? 'ui',
      input.conversationId ?? null,
      ts,
      ts,
    );
  return getReminder(userId, id)!;
}

export function updateReminder(
  userId: string,
  id: string,
  patch: Partial<{
    title: string;
    note: string | null;
    dueAt: number;
    repeat: RepeatRule;
    status: ReminderStatus;
    notifiedAt: number | null;
    seenAt: number | null;
  }>,
): Reminder | null {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.title !== undefined) {
    sets.push('title = ?');
    values.push(patch.title.trim());
  }
  if (patch.note !== undefined) {
    sets.push('note = ?');
    values.push(patch.note);
  }
  if (patch.dueAt !== undefined) {
    sets.push('due_at = ?');
    values.push(patch.dueAt);
    // A rescheduled reminder becomes eligible for notification again.
    sets.push('notified_at = NULL', 'seen_at = NULL');
  }
  if (patch.repeat !== undefined) {
    sets.push('repeat = ?');
    values.push(patch.repeat);
  }
  if (patch.status !== undefined) {
    sets.push('status = ?');
    values.push(patch.status);
  }
  if (patch.notifiedAt !== undefined) {
    sets.push('notified_at = ?');
    values.push(patch.notifiedAt);
  }
  if (patch.seenAt !== undefined) {
    sets.push('seen_at = ?');
    values.push(patch.seenAt);
  }
  if (sets.length) {
    sets.push('updated_at = ?');
    values.push(now());
    values.push(id, userId);
    const info = getDb()
      .prepare(`UPDATE reminders SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`)
      .run(...values);
    if (!info.changes) return null;
  }
  return getReminder(userId, id);
}

export function deleteReminder(userId: string, id: string): boolean {
  const info = getDb().prepare('DELETE FROM reminders WHERE id = ? AND user_id = ?').run(id, userId);
  return info.changes > 0;
}

/** Pending reminders whose time has come and that were not announced yet. */
export function listDueUnnotified(atMs: number, limit = 100): Reminder[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM reminders
       WHERE status = 'pending' AND notified_at IS NULL AND due_at <= ?
       ORDER BY due_at ASC LIMIT ?`,
    )
    .all(atMs, limit) as ReminderRow[];
  return rows.map(mapReminder);
}

export function listUnseen(userId: string): Reminder[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM reminders
       WHERE user_id = ? AND notified_at IS NOT NULL AND seen_at IS NULL AND status = 'pending'
       ORDER BY due_at ASC`,
    )
    .all(userId) as ReminderRow[];
  return rows.map(mapReminder);
}

export function markSeen(userId: string, ids: string[]): number {
  if (!ids.length) return 0;
  const stmt = getDb().prepare('UPDATE reminders SET seen_at = ? WHERE id = ? AND user_id = ?');
  const ts = now();
  let changes = 0;
  const tx = getDb().transaction((list: string[]) => {
    for (const id of list) changes += stmt.run(ts, id, userId).changes;
  });
  tx(ids);
  return changes;
}

export function countReminders(userId: string, status: ReminderStatus = 'pending'): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS c FROM reminders WHERE user_id = ? AND status = ?')
    .get(userId, status) as { c: number };
  return row.c;
}
