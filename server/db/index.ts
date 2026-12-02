import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { SCHEMA_SQL } from './schema.js';

export type Db = Database.Database;

export function openDatabase(dbPath: string): Db {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const database = new Database(dbPath);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.pragma('busy_timeout = 5000');
  database.exec(SCHEMA_SQL);
  return database;
}

let instance: Db | null = null;

export function getDb(): Db {
  if (!instance) instance = openDatabase(config.dbPath);
  return instance;
}

export const now = (): number => Date.now();

export function newId(): string {
  return crypto.randomUUID();
}
