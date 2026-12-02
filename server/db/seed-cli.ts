import { getDb } from './index.js';
import { DEMO_EMAIL, DEMO_PASSWORD, ensureDemoUser } from './seed.js';

const user = await ensureDemoUser();
const db = getDb();
const count = (table: string): number =>
  (db.prepare(`SELECT COUNT(*) AS c FROM ${table} WHERE user_id = ?`).get(user.id) as { c: number }).c;

console.log('Demo account ready:');
console.log(`  e-mail:   ${DEMO_EMAIL}`);
console.log(`  password: ${DEMO_PASSWORD}`);
console.log(`  memories: ${count('memories')}, reminders: ${count('reminders')}, conversations: ${count('conversations')}`);
