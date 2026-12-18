import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { HABOUS_CITY_NAMES } from './habous-city-names.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDirectory = path.join(here, 'data', 'habous');
const latestSchedule = (await readdir(dataDirectory))
  .filter((name) => /^horaires-\d{4}-\d{2}\.js$/.test(name))
  .sort()
  .at(-1);
assert.ok(latestSchedule, 'Habous schedule data is required for city-name coverage');

const source = await readFile(path.join(dataDirectory, latestSchedule), 'utf8');
const scheduledCities = [...source.matchAll(/"c":(\d+),"n":"([^"]+)"/g)];

test('all 190 Habous city codes have French and English labels', () => {
  assert.equal(scheduledCities.length, 190);
  assert.equal(Object.keys(HABOUS_CITY_NAMES).length, scheduledCities.length);

  for (const [, code] of scheduledCities) {
    const names = HABOUS_CITY_NAMES[code];
    assert.ok(names, `missing labels for Habous city ${code}`);
    assert.ok(names.fr.trim(), `missing French label for Habous city ${code}`);
    assert.ok(names.en.trim(), `missing English label for Habous city ${code}`);
    assert.doesNotMatch(names.fr, /\p{Script=Arabic}/u, `Arabic French label for Habous city ${code}`);
    assert.doesNotMatch(names.en, /\p{Script=Arabic}/u, `Arabic English label for Habous city ${code}`);
  }
});

test('Habous city 30 is labelled Bouskour, not Bouskoura', () => {
  assert.equal(HABOUS_CITY_NAMES['30']?.fr, 'Bouskour');
  assert.equal(HABOUS_CITY_NAMES['30']?.en, 'Bouskour');
});
