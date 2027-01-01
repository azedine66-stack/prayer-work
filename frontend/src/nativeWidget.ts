import { Capacitor, registerPlugin } from '@capacitor/core';

export interface WidgetScheduleDay {
  date: string;
  gregorianDate: string;
  hijriDate: string;
  fajr: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
}

export interface WidgetPayload {
  city?: string;
  timezone?: string;
  lang?: string;
  hour12?: boolean;
  data_date?: string;
  hijri_adjustment?: number;
  schedule_meta?: string;
  gregorian_date?: string;
  hijri_date?: string;
  fajr?: string;
  dhuhr?: string;
  asr?: string;
  maghrib?: string;
  isha?: string;
  label_fajr?: string;
  label_dhuhr?: string;
  label_asr?: string;
  label_maghrib?: string;
  label_isha?: string;
  month_schedule?: string;
}

interface PrayerWidgetPlugin {
  updateWidgetData(options: WidgetPayload): Promise<void>;
}

const PrayerWidget = registerPlugin<PrayerWidgetPlugin>('PrayerWidget');

export async function syncWidgetData(payload: WidgetPayload): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await PrayerWidget.updateWidgetData(payload);
  } catch (error) {
    console.warn('Widget update failed', error);
  }
}
