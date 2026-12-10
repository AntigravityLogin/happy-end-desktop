const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  loadUserData,
  saveUserData,
  scheduleSaveUserData,
  flushPendingUserData,
  sanitizeUserData,
} = require('../src/main/user-storage');

function tmpFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyend-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, 'user_data.json');
}

const sample = {
  favorites: [{ link: 'https://example.com/a', title: 'A' }],
  history: [{ doramaUrl: 'https://example.com/a', title: 'A' }],
  playbackPositions: { ep1: { currentTime: 12, duration: 600, savedAt: 1 } },
  selectedProvider: 'kinogo',
};

test('roundtrip: сохранение и чтение', (t) => {
  const file = tmpFile(t);
  assert.equal(saveUserData(sample, file), true);
  assert.deepEqual(loadUserData(file), sample);
});

test('атомарная запись: не остаётся tmp-файлов, предыдущая версия — в .bak', (t) => {
  const file = tmpFile(t);
  saveUserData(sample, file);
  const updated = { ...sample, selectedProvider: 'seasonvar' };
  saveUserData(updated, file);
  const leftovers = fs.readdirSync(path.dirname(file)).filter((f) => f.includes('.tmp-'));
  assert.deepEqual(leftovers, []);
  assert.equal(JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')).selectedProvider, 'kinogo');
});

test('битый основной файл восстанавливается из резервной копии', (t) => {
  const file = tmpFile(t);
  saveUserData(sample, file);
  saveUserData({ ...sample, selectedProvider: 'doramyclub' }, file);
  fs.writeFileSync(file, '{ битый json', 'utf8');
  const loaded = loadUserData(file);
  assert.equal(loaded.selectedProvider, 'kinogo');
  assert.equal(loaded.favorites.length, 1);
});

test('полностью битый файл даёт значения по умолчанию, а не падение', (t) => {
  const file = tmpFile(t);
  fs.writeFileSync(file, 'не json вообще', 'utf8');
  const loaded = loadUserData(file);
  assert.deepEqual(loaded.favorites, []);
  assert.deepEqual(loaded.playbackPositions, {});
});

test('sanitizeUserData отбрасывает мусорные записи и чинит типы', () => {
  const clean = sanitizeUserData({
    favorites: [{ link: 'ok' }, { noLink: true }, 'строка', null],
    history: [{ doramaUrl: 'ok' }, {}],
    playbackPositions: { a: { currentTime: '30', duration: 60 }, b: 'мусор' },
    selectedProvider: 42,
  });
  assert.equal(clean.favorites.length, 1);
  assert.equal(clean.history.length, 1);
  assert.deepEqual(clean.playbackPositions.a, { currentTime: 30, duration: 60, savedAt: 0 });
  assert.equal(clean.playbackPositions.b, undefined);
  assert.equal(clean.selectedProvider, 'seasonvar');
});

test('дебаунс: серия сохранений сливается в одну запись с последними данными', async (t) => {
  const file = tmpFile(t);
  scheduleSaveUserData({ ...sample, selectedProvider: 'kinogo' }, file, 20);
  scheduleSaveUserData(sample, file, 20);
  assert.equal(fs.existsSync(file), false, 'файл не пишется до истечения дебаунса');
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(loadUserData(file).selectedProvider, 'kinogo');
});

test('flushPendingUserData пишет немедленно (для before-quit)', (t) => {
  const file = tmpFile(t);
  scheduleSaveUserData(sample, file, 60000);
  assert.equal(flushPendingUserData(), true);
  assert.deepEqual(loadUserData(file), sample);
});
