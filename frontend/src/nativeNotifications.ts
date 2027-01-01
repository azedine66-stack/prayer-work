import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { fetchMonth } from './api';
import type { Settings } from './settings';
import { t } from './i18n';
import { PRAYER_TIME_KEYS } from './types';

export const isNative = () => Capacitor.isNativePlatform();

interface AdhanSchedulerPlugin {
  syncAlarms(options: { enabled: boolean; adhanFile: string; alarms: string }): Promise<void>;
  stopAdhan(): Promise<void>;
  skipAlarm(options: { atMillis: number }): Promise<void>;
}
const AdhanScheduler = registerPlugin<AdhanSchedulerPlugin>('AdhanScheduler');
export const stopNativeAdhan = () => isNative() ? AdhanScheduler.stopAdhan() : Promise.resolve();

export async function listenForPreAlertAdhanDisable(stopLabel: string, onDisabled: () => void) {
  await LocalNotifications.registerActionTypes({
    types: [{ id: 'prayer-pre-alert', actions: [{ id: 'disable-adhan', title: stopLabel }] }],
  });
  return LocalNotifications.addListener('localNotificationActionPerformed', async ({ actionId, notification }) => {
    if (actionId !== 'disable-adhan' || notification.actionTypeId !== 'prayer-pre-alert') return;
    const atMillis = Number(notification.extra?.adhanAtMillis);
    if (!Number.isFinite(atMillis)) return;
    await AdhanScheduler.skipAlarm({ atMillis });
    onDisabled();
  });
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!isNative()) return false;
  const result = await LocalNotifications.requestPermissions();
  return result.display === 'granted';
}

// Convert a wall clock time in the source time zone to an instant.
function sourceInstant(date: string, time: string, zone: string): number {
  const target = Date.parse(`${date}T${time}:00Z`);
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  let instant = target;
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(p => [p.type, p.value]));
    const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    instant += target - shown;
  }
  return instant;
}

const ownedId = (id: number) => id >= 200000000 && id < 300000000;
let queue: Promise<void> = Promise.resolve();
interface ScheduledPrayerNotice {
  id: number;
  title: string;
  body: string;
  at: number;
  actionTypeId?: string;
  extra?: { adhanAtMillis: number };
}

export function syncPrayerNotifications(settings: Settings): Promise<void> {
  if (!isNative()) return Promise.resolve();
  const job = queue.catch(() => {}).then(async () => {
    const days = await fetchMonth(settings.ville, settings.prayerSource, settings.hijriAdjustment);
    const zone = settings.prayerSource === 'HABOUS' ? 'UTC' : 'Africa/Casablanca';
    const prayerRows = days.flatMap(day => PRAYER_TIME_KEYS.flatMap((key, index) => {
      if (key === 'sunrise') return [];
      const time = settings.prayerSource === 'ALADHAN'
        ? (() => {
            const [h, m] = day[key].split(':').map(Number);
            const minutes = (h * 60 + m + settings.prayerTimeAdjustments[key] + 1440) % 1440;
            return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
          })()
        : day[key];
      const at = sourceInstant(day.date, time, zone);
      const baseId = Number(day.date.replace(/-/g, '')) * 12;
      const label = t('prayer.' + key);
      return [{ id: baseId + index, at, title: t('notif.title'), body: t('banner.now', { name: label }), label }];
    }));

    const file = settings.adhanSrc.split('/').pop() || 'takbir.mp3';
    const stopLabel = settings.lang === 'ar' ? 'إيقاف الأذان' : settings.lang === 'en' ? 'Stop adhan' : 'Arrêter l’adhan';
    await AdhanScheduler.syncAlarms({
      enabled: settings.adhan,
      adhanFile: file,
      alarms: JSON.stringify(prayerRows.map(row => ({
        atMillis: row.at,
        adhanFile: file,
        title: row.title,
        body: row.body,
        stopLabel,
      }))),
    });

    let permission = await LocalNotifications.checkPermissions();
    if (permission.display !== 'granted' && settings.adhan) {
      permission = await LocalNotifications.requestPermissions();
    }
    const pending = await LocalNotifications.getPending();
    const ids = pending.notifications.filter(n => ownedId(n.id)).map(n => ({ id: n.id }));
    if (ids.length) await LocalNotifications.cancel({ notifications: ids });
    if (!settings.notif || permission.display !== 'granted') return;

    if (settings.adhan && settings.preAlertMin > 0) {
      const stopLabel = settings.lang === 'ar' ? 'إلغاء أذان هذه الصلاة' : settings.lang === 'en' ? 'Skip adhan for this prayer' : 'Désactiver l’adhan de cette prière';
      await LocalNotifications.registerActionTypes({
        types: [{ id: 'prayer-pre-alert', actions: [{ id: 'disable-adhan', title: stopLabel }] }],
      });
    }

    const notifications = prayerRows.flatMap(row => {
      const entries: ScheduledPrayerNotice[] = settings.adhan ? [] : [{ id: row.id, title: row.title, body: row.body, at: row.at }];
      if (settings.preAlertMin) entries.push({
        id: row.id + 6, title: t('notif.title'),
        body: t('banner.pre', { name: row.label, n: settings.preAlertMin }), at: row.at - settings.preAlertMin * 60000,
        ...(settings.adhan ? { actionTypeId: 'prayer-pre-alert', extra: { adhanAtMillis: row.at } } : {}),
      });
      return entries.filter(n => n.at > Date.now() + 1000).map(n => ({
        id: n.id, title: n.title, body: n.body,
        ...(n.actionTypeId ? { actionTypeId: n.actionTypeId, extra: n.extra } : {}),
        schedule: { at: new Date(n.at) },
      }));
    });
    if (notifications.length) await LocalNotifications.schedule({ notifications });
  });
  queue = job;
  return job;
}
