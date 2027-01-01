import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

type Position = { coords: { latitude: number; longitude: number } };
type PositionError = { code: number };

export function requestDevicePosition(
  success: (position: Position) => void,
  failure: (error: PositionError) => void,
  options: PositionOptions = {},
): void {
  if (!Capacitor.isNativePlatform()) {
    if (!navigator.geolocation) { failure({ code: 2 }); return; }
    navigator.geolocation.getCurrentPosition(success, failure, options);
    return;
  }

  void (async () => {
    try {
      const permission = await Geolocation.checkPermissions();
      if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') {
        const requested = await Geolocation.requestPermissions();
        if (requested.location !== 'granted' && requested.coarseLocation !== 'granted') {
          failure({ code: 1 });
          return;
        }
      }
      success(await Geolocation.getCurrentPosition(options));
    } catch (error) {
      const code = String((error as { code?: string }).code ?? '');
      failure({ code: code.includes('0017') ? 3 : 2 });
    }
  })();
}
