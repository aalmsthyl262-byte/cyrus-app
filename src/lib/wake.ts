import { registerPlugin } from '@capacitor/core';
import { isAndroid } from './device';

export interface CyrusWakePlugin {
  start(options?: { keywords?: string[] }): Promise<{ started: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  isRunning(): Promise<{ running: boolean }>;
  consumeWakeEvent(): Promise<{ woken: boolean; keyword?: string }>;
  requestPermissions(): Promise<{ microphone: boolean }>;
  requestOverlayPermission(): Promise<{ granted: boolean }>;
  requestBatteryExemption(): Promise<{ exempt: boolean }>;
}
export const CyrusWake = registerPlugin<CyrusWakePlugin>('CyrusWake');
const KEY = 'cyrus.wakeWord';
export function wakeEnabled(): boolean { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }
export function setWakeEnabled(v: boolean): void { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* ignore */ } }
export async function startWakeWord(): Promise<boolean> {
  if (!isAndroid()) return false;
  const r = await CyrusWake.start({ keywords: ['cyrus', 'syrus', 'سايروس', 'سيروس', 'صايروس'] });
  return !!r.started;
}
export async function stopWakeWord(): Promise<void> { if (isAndroid()) { try { await CyrusWake.stop(); } catch { /* ignore */ } } }
