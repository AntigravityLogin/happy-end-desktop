const { test } = require('node:test');
const assert = require('node:assert/strict');
const { formatTime, resolvePosterUrl } = require('../src/renderer/js/components');
const fs = require('node:fs');
const path = require('node:path');

test('formatTime: минуты:секунды, защита от NaN/отрицательных', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(600), '10:00');
  assert.equal(formatTime(NaN), '0:00');
  assert.equal(formatTime(-5), '0:00');
  assert.equal(formatTime(undefined), '0:00');
});

test('resolvePosterUrl: doramy/kinogo идут через cfimg, остальные как есть', () => {
  assert.equal(
    resolvePosterUrl('https://doramy.club/poster.jpg'),
    'cfimg://proxy?url=https%3A%2F%2Fdoramy.club%2Fposter.jpg',
  );
  assert.match(resolvePosterUrl('https://kinogo.ec/poster.jpg'), /^cfimg:\/\/proxy\?url=/);
  assert.equal(resolvePosterUrl('https://example.com/poster.jpg'), 'https://example.com/poster.jpg');
  assert.equal(resolvePosterUrl(''), '');
});

test('provider-select: amd (AniMedia) есть в index.html, app.js догружает провайдеров из IPC', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<option value="amd">[^<]*AniMedia/);
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/js/app.js'), 'utf8');
  assert.match(appJs, /window\.api\.getProviders\(\)/);
  assert.match(appJs, /function initProviderSelect/);
});

test('provider-select: doramalive (ru.doramalivep.ru) есть в index.html', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /<option value="doramalive">[^<]*Doramalive/);
});

test('app.js не дублирует formatTime/createCard (единственное определение — components.js)', () => {
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/js/app.js'), 'utf8');
  assert.doesNotMatch(appJs, /^function formatTime\(/m);
  assert.doesNotMatch(appJs, /^function createCard\(/m);
  // const/let с теми же именами = SyntaxError в классических скриптах (components.js объявляет их глобально)
  assert.doesNotMatch(appJs, /^(const|let) \{[^}]*\b(formatTime|createCard)\b/m);
  assert.match(appJs, /window\.DoramaComponents/);
});
