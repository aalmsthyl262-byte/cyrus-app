import { getDb, newId, now } from '../db/index.js';
import type { Conversation, ConversationState, Message, MessageMeta, MessageRole } from '../types.js';

interface ConversationRow {
  id: string;
  user_id: string;
  title: string;
  title_custom: number;
  last_message_preview: string | null;
  message_count: number;
  state: string;
  created_at: number;
  updated_at: number;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: string;
  content: string;
  meta: string;
  created_at: number;
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    titleCustom: !!row.title_custom,
    lastMessagePreview: row.last_message_preview,
    messageCount: row.message_count,
    state: parseJson<ConversationState>(row.state, {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: MessageRow): Message {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    userId: row.user_id,
    role: row.role as MessageRole,
    content: row.content,
    meta: parseJson<MessageMeta>(row.meta, {}),
    createdAt: row.created_at,
  };
}

export function listConversations(
  userId: string,
  opts: { q?: string; limit?: number; offset?: number } = {},
): Conversation[] {
  const where = ['user_id = ?'];
  const values: unknown[] = [userId];
  if (opts.q && opts.q.trim()) {
    where.push('(title LIKE ? OR last_message_preview LIKE ?)');
    const like = `%${opts.q.trim()}%`;
    values.push(like, like);
  }
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const rows = getDb()
    .prepare(
      `SELECT * FROM conversations WHERE ${where.join(' AND ')}
       ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
    )
    .all(...values, limit, offset) as ConversationRow[];
  return rows.map(mapConversation);
}

export function getConversation(userId: string, id: string): Conversation | null {
  const row = getDb()
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(id, userId) as ConversationRow | undefined;
  return row ? mapConversation(row) : null;
}

export function createConversation(userId: string, title = 'محادثة جديدة'): Conversation {
  const id = newId();
  const ts = now();
  getDb()
    .prepare(
      `INSERT INTO conversations (id, user_id, title, title_custom, state, created_at, updated_at)
       VALUES (?, ?, ?, 0, '{}', ?, ?)`,
    )
    .run(id, userId, title, ts, ts);
  return getConversation(userId, id)!;
}

export function updateConversation(
  userId: string,
  id: string,
  patch: Partial<{ title: string; titleCustom: boolean; state: ConversationState }>,
): Conversation | null {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.title !== undefined) {
    sets.push('title = ?');
    values.push(patch.title.trim() || 'محادثة جديدة');
  }
  if (patch.titleCustom !== undefined) {
    sets.push('title_custom = ?');
    values.push(patch.titleCustom ? 1 : 0);
  }
  if (patch.state !== undefined) {
    sets.push('state = ?');
    values.push(JSON.stringify(patch.state));
  }
  if (sets.length) {
    sets.push('updated_at = ?');
    values.push(now());
    values.push(id, userId);
    const info = getDb()
      .prepare(`UPDATE conversations SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`)
      .run(...values);
    if (!info.changes) return null;
  }
  return getConversation(userId, id);
}

export function deleteConversation(userId: string, id: string): boolean {
  const info = getDb().prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(id, userId);
  return info.changes > 0;
}

export function deleteAllConversations(userId: string): number {
  const info = getDb().prepare('DELETE FROM conversations WHERE user_id = ?').run(userId);
  return info.changes;
}

export function listMessages(
  userId: string,
  conversationId: string,
  opts: { limit?: number; before?: number } = {},
): Message[] {
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 1000);
  const where = ['conversation_id = ?', 'user_id = ?'];
  const values: unknown[] = [conversationId, userId];
  if (opts.before !== undefined) {
    where.push('created_at < ?');
    values.push(opts.before);
  }
  const rows = getDb()
    .prepare(`SELECT * FROM messages WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`)
    .all(...values, limit) as MessageRow[];
  return rows.reverse().map(mapMessage);
}

export function addMessage(
  userId: string,
  conversationId: string,
  input: { role: MessageRole; content: string; meta?: MessageMeta; createdAt?: number },
): Message {
  const id = newId();
  const ts = input.createdAt ?? now();
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO messages (id, conversation_id, user_id, role, content, meta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, conversationId, userId, input.role, input.content, JSON.stringify(input.meta ?? {}), ts);
    db.prepare(
      `UPDATE conversations
       SET message_count = message_count + 1,
           last_message_preview = ?,
           updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(input.content.slice(0, 160), ts, conversationId, userId);
  });
  tx();
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as MessageRow;
  return mapMessage(row);
}

export function countMessages(userId: string): number {
  const row = getDb().prepare('SELECT COUNT(*) AS c FROM messages WHERE user_id = ?').get(userId) as {
    c: number;
  };
  return row.c;
}
