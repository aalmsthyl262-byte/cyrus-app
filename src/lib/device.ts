import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { ClientAction, DeviceCapabilities, Reminder } from './types';

/**
 * Custom Android-only plugin implemented in
 * `android/app/src/main/java/com/cyrus/app/device/CyrusDevicePlugin.java`.
 * It is not available on the web build.
 */
export interface CyrusDevicePlugin {
  hasTorch(): Promise<{ available: boolean }>;
  setTorch(options: { on: boolean }): Promise<{ on: boolean }>;
  setAlarm(options: { hour: number; minute: number; label?: string }): Promise<{ opened: boolean }>;
  listApps(): Promise<{ apps: { label: string; package: string }[] }>;
  openApp(options: { package?: string; name?: string }): Promise<{ opened: boolean; label?: string; package?: string }>;
}

const CyrusDevice = registerPlugin<CyrusDevicePlugin>('CyrusDevice');

export const isNative = Capacitor.isNativePlatform();
export const platformName = Capacitor.getPlatform();

export function isAndroid(): boolean {
  return Capacitor.getPlatform() === 'android';
}

/** Android schedules at most this many local notifications reliably. */
const MAX_SCHEDULED = 48;

function numericNotificationId(id: string): number {
  let hash = 7;
  for (let i = 0; i < id.length; i += 1) {
    hash = (Math.imul(hash, 31) + id.charCodeAt(i)) | 0;
  }
  const value = hash & 0x7fffffff;
  return value === 0 ? 1 : value;
}

export function webNotificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function webNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!webNotificationsSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestWebNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!webNotificationsSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** Capabilities reported to the brain so it never promises what the device cannot do. */
export async function getCapabilities(): Promise<DeviceCapabilities> {
  const caps: DeviceCapabilities = {
    platform: isAndroid() ? 'android' : platformName === 'ios' ? 'ios' : 'web',
    flashlight: false,
    alarm: false,
    openApp: false,
    notifications: false,
    microphone: true,
  };

  if (isAndroid()) {
    try {
      const torch = await CyrusDevice.hasTorch();
      caps.flashlight = !!torch.available;
    } catch {
      caps.flashlight = false;
    }
    caps.alarm = true;
    caps.openApp = true;
    try {
      const perm = await LocalNotifications.checkPermissions();
      caps.notifications = perm.display === 'granted';
    } catch {
      caps.notifications = false;
    }
    return caps;
  }

  caps.notifications = webNotificationPermission() === 'granted';
  return caps;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isAndroid()) {
    try {
      const result = await LocalNotifications.requestPermissions();
      return result.display === 'granted';
    } catch {
      return false;
    }
  }
  return (await requestWebNotificationPermission()) === 'granted';
}

/**
 * Mirrors every pending reminder into the Android notification scheduler so the
 * alert fires even when the app is closed. Returns how many were scheduled.
 */
export async function syncLocalNotifications(
  reminders: Reminder[],
  enabled: boolean,
): Promise<{ scheduled: number; warning?: string }> {
  if (!isAndroid()) return { scheduled: 0 };
  try {
    const pending = (await LocalNotifications.getPending()).notifications;
    if (pending.length) {
      await LocalNotifications.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
    }
    if (!enabled) return { scheduled: 0 };

    const now = Date.now();
    const upcoming = reminders
      .filter((r) => r.status === 'pending' && r.dueAt > now - 30_000)
      .sort((a, b) => a.dueAt - b.dueAt)
      .slice(0, MAX_SCHEDULED);

    if (!upcoming.length) return { scheduled: 0 };

    const result = await LocalNotifications.schedule({
      notifications: upcoming.map((r) => ({
        id: numericNotificationId(r.id),
        title: r.title,
        body: r.note || 'حان وقت التذكير',
        schedule: { at: new Date(r.dueAt), allowWhileIdle: true },
        extra: { reminderId: r.id },
        smallIcon: 'ic_stat_cyrus',
        actionTypeId: 'CYRUS_REMINDER',
      })),
    });
    return { scheduled: result.notifications.length, warning: result.warning?.message };
  } catch (err) {
    return { scheduled: 0, warning: err instanceof Error ? err.message : String(err) };
  }
}

export async function registerNotificationActions(onAction: (reminderId: string, actionId: string) => void): Promise<void> {
  if (!isAndroid()) return;
  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: 'CYRUS_REMINDER',
          actions: [{ id: 'done', title: 'تم' }],
        },
      ],
    });
    await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const reminderId = event.notification.extra?.reminderId as string | undefined;
      if (reminderId) onAction(reminderId, event.actionId);
    });
  } catch {
    /* actions are optional */
  }
}

/** Shows an immediate system notification when the platform allows it. */
export async function showSystemNotification(title: string, body: string): Promise<boolean> {
  if (isAndroid()) {
    try {
      await LocalNotifications.schedule({
        notifications: [{ id: Math.floor(Math.random() * 1_000_000) + 1, title, body, smallIcon: 'ic_stat_cyrus' }],
      });
      return true;
    } catch {
      return false;
    }
  }
  if (webNotificationPermission() === 'granted') {
    try {
      new Notification(title, { body, dir: 'rtl', lang: 'ar', icon: '/favicon.svg' });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export interface ActionOutcome {
  ok: boolean;
  message: string;
}

const UNSUPPORTED: Record<string, string> = {
  flashlight: 'الكشاف مش متاح على هاد الجهاز. بيشتغل بس على تطبيق الأندرويد.',
  alarm: 'المنبه مش متاح هون. بيشتغل بس على تطبيق الأندرويد.',
  open_app: 'فتح التطبيقات متاح بس على تطبيق الأندرويد.',
};

/** Runs an action requested by the assistant and reports what really happened. */
export async function runClientAction(action: ClientAction): Promise<ActionOutcome> {
  if (action.type === 'stop_speaking') {
    return { ok: true, message: 'تم' };
  }

  if (!isAndroid()) {
    if (action.type === 'notification') {
      const shown = await showSystemNotification(action.title ?? 'CYRUS', action.body ?? '');
      return shown ? { ok: true, message: 'تم إرسال الإشعار' } : { ok: false, message: 'الإشعارات مش مفعّلة' };
    }
    return { ok: false, message: UNSUPPORTED[action.type] ?? 'مش متاح' };
  }

  try {
    switch (action.type) {
      case 'flashlight': {
        const result = await CyrusDevice.setTorch({ on: action.on !== false });
        return { ok: true, message: result.on ? 'الكشاف شغّال' : 'الكشاف مطفي' };
      }
      case 'alarm': {
        await CyrusDevice.setAlarm({
          hour: action.hour ?? 7,
          minute: action.minute ?? 0,
          label: action.label,
        });
        return { ok: true, message: 'فتحت تطبيق المنبه' };
      }
      case 'open_app': {
        const result = await CyrusDevice.openApp({ name: action.name, package: (action as { package?: string }).package });
        return result.opened
          ? { ok: true, message: `فتحت ${result.label ?? action.name ?? 'التطبيق'}` }
          : { ok: false, message: `ما لقيت تطبيق باسم "${action.name ?? ''}"` };
      }
      case 'notification': {
        const shown = await showSystemNotification(action.title ?? 'CYRUS', action.body ?? '');
        return shown ? { ok: true, message: 'تم إرسال الإشعار' } : { ok: false, message: 'الإشعارات مش مفعّلة' };
      }
      default:
        return { ok: false, message: 'مش متاح' };
    }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
