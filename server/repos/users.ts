import { getDb, newId, now } from '../db/index.js';
import type { User, UserRow } from '../types.js';

interface UserDbRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  timezone: string;
  created_at: number;
  updated_at: number;
}

function mapUser(row: UserDbRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    timezone: row.timezone,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function findUserByEmail(email: string): UserRow | null {
  const row = getDb()
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as UserDbRow | undefined;
  if (!row) return null;
  return { ...mapUser(row), passwordHash: row.password_hash };
}

export function findUserById(id: string): User | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as UserDbRow | undefined;
  return row ? mapUser(row) : null;
}

export function createUser(input: {
  email: string;
  name: string;
  passwordHash: string;
  timezone: string;
}): User {
  const id = newId();
  const ts = now();
  getDb()
    .prepare(
      `INSERT INTO users (id, email, password_hash, name, timezone, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, input.email.trim().toLowerCase(), input.passwordHash, input.name.trim(), input.timezone, ts, ts);
  return findUserById(id)!;
}

export function updateUser(
  id: string,
  patch: Partial<{ name: string; timezone: string; passwordHash: string }>,
): User | null {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.name !== undefined) {
    sets.push('name = ?');
    values.push(patch.name.trim());
  }
  if (patch.timezone !== undefined) {
    sets.push('timezone = ?');
    values.push(patch.timezone);
  }
  if (patch.passwordHash !== undefined) {
    sets.push('password_hash = ?');
    values.push(patch.passwordHash);
  }
  if (sets.length) {
    sets.push('updated_at = ?');
    values.push(now());
    values.push(id);
    getDb()
      .prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`)
      .run(...values);
  }
  return findUserById(id);
}

export function countUsers(): number {
  const row = getDb().prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number };
  return row.c;
}
