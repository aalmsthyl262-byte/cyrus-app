import request from 'supertest';
import { createApp } from '../../server/app.js';

export const app = createApp();

export function agent() {
  return request.agent(app);
}

let counter = 0;

export async function registerUser(
  ag: ReturnType<typeof agent>,
  overrides: Partial<{ name: string; email: string; password: string; timezone: string }> = {},
) {
  counter += 1;
  const res = await ag.post('/api/auth/register').send({
    name: 'ليلى خالد',
    email: `user${counter}-${process.pid}@test.local`,
    password: 'password123',
    timezone: 'Asia/Gaza',
    ...overrides,
  });
  return res;
}

export const ANDROID_CAPS = {
  platform: 'android' as const,
  flashlight: true,
  alarm: true,
  openApp: true,
  notifications: true,
  microphone: true,
};

export const WEB_CAPS = {
  platform: 'web' as const,
  flashlight: false,
  alarm: false,
  openApp: false,
  notifications: true,
  microphone: true,
};
