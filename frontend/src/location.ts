import type { City } from './types';

type PrayerSource = 'HABOUS' | 'ALADHAN';

export interface DetectedCityMatch {
  city: City;
  matchedByName: boolean;
}

export const normalizeCityName = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const distanceKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(lat2 - lat1); const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export function matchDetectedCity(
  place: string,
  latitude: number,
  longitude: number,
  cities: City[],
  source: PrayerSource,
): DetectedCityMatch | undefined {
  const normalizedPlace = normalizeCityName(place);
  const named = normalizedPlace && cities.find((city) => {
    const name = normalizeCityName(city.name);
    const nameAr = city.nameAr ? normalizeCityName(city.nameAr) : '';
    if (source === 'HABOUS') return normalizedPlace === name || normalizedPlace === nameAr;
    return normalizedPlace.includes(name) || name.includes(normalizedPlace)
      || (city.nameAr && (place.includes(city.nameAr) || city.nameAr.includes(place)));
  });
  if (named) return { city: named, matchedByName: true };

  if (latitude < 20.5 || latitude > 36.5 || longitude < -17.5 || longitude > -0.5) return undefined;
  const closest = cities
    .map((city) => ({ city, distance: distanceKm(latitude, longitude, city.latitude, city.longitude) }))
    .sort((a, b) => a.distance - b.distance)[0];
  return closest && closest.distance <= 250
    ? { city: closest.city, matchedByName: false }
    : undefined;
}
