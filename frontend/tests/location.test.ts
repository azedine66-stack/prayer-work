import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchDetectedCity } from '../src/location.ts';
import type { City } from '../src/types';

const cities: City[] = [
  { id: '30', name: 'Bouskour', nameAr: 'بوسكور', latitude: 0, longitude: 0 },
  { id: '58', name: 'Casablanca', nameAr: 'الدار البيضاء', latitude: 33.5731, longitude: -7.5898 },
];

test('Habous detection selects Casablanca for Bouskoura instead of Bouskour', () => {
  const detected = matchDetectedCity('Bouskoura', 33.4489, -7.6524, cities, 'HABOUS');
  assert.equal(detected?.city.id, '58');
  assert.equal(detected?.matchedByName, false);
});

test('Habous detection still accepts an exact Bouskour match', () => {
  const detected = matchDetectedCity('Bouskour', 33.4489, -7.6524, cities, 'HABOUS');
  assert.equal(detected?.city.id, '30');
  assert.equal(detected?.matchedByName, true);
});

test('AlAdhan detection keeps its existing partial-name matching', () => {
  const detected = matchDetectedCity('Bouskoura', 33.4489, -7.6524, cities, 'ALADHAN');
  assert.equal(detected?.city.id, '30');
  assert.equal(detected?.matchedByName, true);
});
