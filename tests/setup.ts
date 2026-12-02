import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll } from 'vitest';

// Every test file runs in its own fork and therefore gets its own data dir.
const dir = path.join(os.tmpdir(), `cyrus-test-${process.pid}`);
fs.mkdirSync(dir, { recursive: true });
process.env.DATA_DIR = dir;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-0123456789';
process.env.APP_SECRET = 'test-app-secret-0123456789';
process.env.PORT = '0';

afterAll(() => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});
