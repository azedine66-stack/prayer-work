import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Settings } from './settings';

interface ClockAnnouncementSchedulerPlugin {
  syncSchedule(options: {
    enabled: boolean;
    interval: number;
    timeZone: string;
    lang: string;
    hour12: boolean;
    template: string;
    voiceURI: string;
    rate: number;
    pitch: number;
    volume: number;
  }): Promise<void>;
}

const ClockScheduler = registerPlugin<ClockAnnouncementSchedulerPlugin>('ClockAnnouncementScheduler');

export async function syncBackgroundClock(settings: Settings): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await ClockScheduler.syncSchedule({
    enabled: settings.clockSpeakInterval > 0,
    interval: settings.clockSpeakInterval,
    timeZone: settings.tz,
    lang: settings.lang,
    hour12: settings.hour12,
    template: settings.clockSpeakMessage,
    voiceURI: settings.speechVoiceURI,
    rate: settings.speechRate,
    pitch: settings.speechPitch,
    volume: settings.speechVolume,
  });
}