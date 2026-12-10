const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { USER_AGENT, SEC_CH_UA, secChUaFor, CHROME_MAJOR } = require('../src/shared/constants');

test('UA и Sec-CH-UA согласованы по версии Chrome', () => {
  assert.match(USER_AGENT, new RegExp(`Chrome/${CHROME_MAJOR}\\.0\\.0\\.0`));
  assert.match(SEC_CH_UA, new RegExp(`"Google Chrome";v="${CHROME_MAJOR}"`));
  assert.match(secChUaFor('Mozilla Chrome/120.0.0.0'), /v="120"/);
});

test('хардкод UA не размазан по проекту (только constants.js)', () => {
  const root = path.join(__dirname, '..');
  const files = [
    'main.js',
    'extractor.js',
    'src/main/mp4-proxy.js',
    'src/providers/doramaland.js',
    'src/providers/seasonvar.js',
    'src/providers/kinogo.js',
    'src/providers/doramyclub.js',
    'src/providers/base-provider.js',
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.doesNotMatch(src, /Chrome\/\d+\.0\.0\.0/, `${rel} содержит литеральный UA`);
    assert.doesNotMatch(src, /Chrome\/120/, `${rel} содержит устаревший Chrome/120`);
  }
});
