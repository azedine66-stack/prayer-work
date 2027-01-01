import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchDetectedCity } from '../src/location.ts';
import type { City } from '../src/types';

const cities: City[] = [
  { id: '30', name: 'Bouskour', nameAr: 'بوسكور', latitude: 0, longitude: 0 },
  { id: '58', name: 'Casablanca', nameAr: 'الدار البيضاء', latitude: 33.5731, longitude: -7.5898 },
];

const aladhanCities: City[] = [
  { id: 'casablanca', name: 'Casablanca', nameAr: 'الدار البيضاء', latitude: 33.5731, longitude: -7.5898 },
  { id: 'bouskoura', name: 'Bouskoura', nameAr: 'بوسكورة', latitude: 33.4489, longitude: -7.6524 },
];

test('Habous detection selects Casablanca times for Bouskoura while displaying Bouskoura', () => {
  const detected = matchDetectedCity('Bouskoura', 33.4489, -7.6524, cities, 'HABOUS');
  assert.equal(detected?.city.id, '58');
  assert.equal(detected?.matchedByName, false);
  assert.equal(detected?.displayCity?.name, 'Bouskoura');
  assert.equal(detected?.displayCity?.nameAr, 'بوسكورة');
});

test('Habous detection still accepts an exact Bouskour match', () => {
  const detected = matchDetectedCity('Bouskour', 33.4489, -7.6524, cities, 'HABOUS');
  assert.equal(detected?.city.id, '30');
  assert.equal(detected?.matchedByName, true);
  assert.equal(detected?.displayCity, undefined);
});

test('AlAdhan detection applies Casablanca times for Bouskoura while displaying Bouskoura', () => {
  const detected = matchDetectedCity('Bouskoura', 33.4489, -7.6524, aladhanCities, 'ALADHAN');
  assert.equal(detected?.city.id, 'casablanca');
  assert.equal(detected?.matchedByName, false);
  assert.equal(detected?.displayCity?.name, 'Bouskoura');
});

test('Arabic Bouskoura detection also maps to Casablanca times', () => {
  const detected = matchDetectedCity('بوسكورة', 33.4489, -7.6524, cities, 'HABOUS');
  assert.equal(detected?.city.id, '58');
  assert.equal(detected?.displayCity?.nameAr, 'بوسكورة');
});
