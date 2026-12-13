const { test } = require('node:test');
const assert = require('node:assert/strict');
const { compareVersions, latestVersionFromRelease, getCurrentVersion, UPDATE_FEED } = require('../src/main/updater');
const pkg = require('../package.json');

test('compareVersions: сравнение семантических версий', () => {
  assert.equal(compareVersions('1.12.0', '1.11.14'), 1);
  assert.equal(compareVersions('1.11.14', '1.12.0'), -1);
  assert.equal(compareVersions('v1.11.14', '1.11.14'), 0);
  assert.equal(compareVersions('1.9.9', '1.10.0'), -1);
  assert.equal(compareVersions('2.0.0', '1.99.99'), 1);
  assert.equal(compareVersions('1.12', '1.12.0'), 0);
  assert.equal(compareVersions('', '1.0.0'), -1);
  assert.equal(compareVersions(null, null), 0);
});

test('latestVersionFromRelease: тег релиза -> версия или null', () => {
  assert.equal(latestVersionFromRelease({ tag_name: 'v1.12.0' }), '1.12.0');
  assert.equal(latestVersionFromRelease({ tag_name: '1.12.0' }), '1.12.0');
  assert.equal(latestVersionFromRelease({}), null);
  assert.equal(latestVersionFromRelease(null), null);
  assert.equal(latestVersionFromRelease({ tag_name: 'nightly' }), null);
});

test('getCurrentVersion вне Electron не падает и совпадает с package.json', () => {
  assert.equal(getCurrentVersion(), pkg.version);
});

test('UPDATE_FEED совпадает с build.publish в package.json', () => {
  assert.equal(UPDATE_FEED.owner, pkg.build.publish.owner);
  assert.equal(UPDATE_FEED.repo, pkg.build.publish.repo);
  assert.equal(pkg.build.publish.provider, 'github');
  assert.equal(pkg.build.publish.releaseType, 'release');
});

// Регрессия: без zip-цели latest-mac.yml указывает на .dmg,
// а обновляться macOS-приложение через electron-updater может только с .zip
test('mac собирается с zip (обязателен для автообновления), win — с nsis', () => {
  assert.ok(pkg.build.mac.target.includes('zip'), 'нужна zip-цель для macOS автообновления');
  assert.ok(pkg.build.win.target.includes('nsis'), 'нужна nsis-цель для Windows автообновления');
  assert.ok(pkg.dependencies['electron-updater'], 'electron-updater должен быть в зависимостях');
});
