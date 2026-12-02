import { getDb, newId, now } from '../db/index.js';
import type { Memory, MemoryCategory, MemoryStatus } from '../types.js';

interface MemoryRow {
  id: string;
  user_id: string;
  content: string;
  category: string;
  source: string;
  status: string;
  sensitive: number;
  pinned: number;
  created_at: number;
  updated_at: number;
  last_used_at: number | null;
}

function mapMemory(row: MemoryRow): Memory {
  return {
    id: row.id,
    userId: row.user_id,
    content: row.content,
    category: row.category as MemoryCategory,
    source: (row.source as Memory['source']) || 'user',
    status: row.status as MemoryStatus,
    sensitive: !!row.sensitive,
    pinned: !!row.pinned,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastUsedAt: row.last_used_at,
  };
}

export interface ListMemoriesOptions {
  status?: MemoryStatus | 'all';
  category?: MemoryCategory | 'all';
  q?: string;
  limit?: number;
}

export function listMemories(userId: string, opts: ListMemoriesOptions = {}): Memory[] {
  const where = ['user_id = ?'];
  const values: unknown[] = [userId];
  if (opts.status && opts.status !== 'all') {
    where.push('status = ?');
    values.push(opts.status);
  }
  if (opts.category && opts.category !== 'all') {
    where.push('category = ?');
    values.push(opts.category);
  }
  if (opts.q && opts.q.trim()) {
    where.push('content LIKE ?');
    values.push(`%${opts.q.trim()}%`);
  }
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const rows = getDb()
    .prepare(
      `SELECT * FROM memories WHERE ${where.join(' AND ')}
       ORDER BY pinned DESC, updated_at DESC LIMIT ?`,
    )
    .all(...values, limit) as MemoryRow[];
  return rows.map(mapMemory);
}

export function getMemory(userId: string, id: string): Memory | null {
  const row = getDb()
    .prepare('SELECT * FROM memories WHERE id = ? AND user_id = ?')
    .get(id, userId) as MemoryRow | undefined;
  return row ? mapMemory(row) : null;
}

export function createMemory(
  userId: string,
  input: {
    content: string;
    category?: MemoryCategory;
    source?: Memory['source'];
    status?: MemoryStatus;
    sensitive?: boolean;
    pinned?: boolean;
  },
): Memory {
  const id = newId();
  const ts = now();
  getDb()
    .prepare(
      `INSERT INTO memories (id, user_id, content, category, source, status, sensitive, pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      userId,
      input.content.trim(),
      input.category ?? 'general',
      input.source ?? 'user',
      input.status ?? 'approved',
      input.sensitive ? 1 : 0,
      input.pinned ? 1 : 0,
      ts,
      ts,
    );
  return getMemory(userId, id)!;
}

export function updateMemory(
  userId: string,
  id: string,
  patch: Partial<{
    content: string;
    category: MemoryCategory;
    status: MemoryStatus;
    sensitive: boolean;
    pinned: boolean;
    lastUsedAt: number | null;
  }>,
): Memory | null {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.content !== undefined) {
    sets.push('content = ?');
    values.push(patch.content.trim());
  }
  if (patch.category !== undefined) {
    sets.push('category = ?');
    values.push(patch.category);
  }
  if (patch.status !== undefined) {
    sets.push('status = ?');
    values.push(patch.status);
  }
  if (patch.sensitive !== undefined) {
    sets.push('sensitive = ?');
    values.push(patch.sensitive ? 1 : 0);
  }
  if (patch.pinned !== undefined) {
    sets.push('pinned = ?');
    values.push(patch.pinned ? 1 : 0);
  }
  if (patch.lastUsedAt !== undefined) {
    sets.push('last_used_at = ?');
    values.push(patch.lastUsedAt);
  }
  if (sets.length) {
    sets.push('updated_at = ?');
    values.push(now());
    values.push(id, userId);
    const info = getDb()
      .prepare(`UPDATE memories SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`)
      .run(...values);
    if (!info.changes) return null;
  }
  return getMemory(userId, id);
}

export function deleteMemory(userId: string, id: string): boolean {
  const info = getDb().prepare('DELETE FROM memories WHERE id = ? AND user_id = ?').run(id, userId);
  return info.changes > 0;
}

export function countMemories(userId: string, status: MemoryStatus = 'approved'): number {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS c FROM memories WHERE user_id = ? AND status = ?')
    .get(userId, status) as { c: number };
  return row.c;
}
