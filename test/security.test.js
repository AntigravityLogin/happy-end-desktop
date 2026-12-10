const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { isAllowedImageTarget, CFIMG_ALLOWED_HOSTS } = require('../src/shared/cfimg-target');

// security.js объявляет escapeHtml как глобальную функцию (классический скрипт)
const securitySrc = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/js/security.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(securitySrc, ctx);

test('escapeHtml экранирует HTML-спецсимволы', () => {
  assert.equal(ctx.escapeHtml('<b>bold</b>'), '&lt;b&gt;bold&lt;/b&gt;');
  assert.equal(ctx.escapeHtml('a & b'), 'a &amp; b');
  assert.equal(ctx.escapeHtml('say "hi"'), 'say &quot;hi&quot;');
  assert.equal(ctx.escapeHtml("it's"), 'it&#39;s');
  assert.equal(ctx.escapeHtml('a`b'), 'a&#96;b');
  assert.equal(ctx.escapeHtml(null), '');
  assert.equal(ctx.escapeHtml(undefined), '');
  assert.equal(ctx.escapeHtml(42), '42');
});

test('escapeHtml не меняет безопасные строки', () => {
  assert.equal(ctx.escapeHtml('Доман <2026>'), 'Доман &lt;2026&gt;');
  assert.equal(ctx.escapeHtml('plain text'), 'plain text');
});

test('cfimg allowlist: разрешены только doramy.club / kinogo.ec (и их субдомены)', () => {
  assert.equal(isAllowedImageTarget('https://doramy.club/poster.jpg'), true);
  assert.equal(isAllowedImageTarget('https://kinogo.ec/x.png'), true);
  assert.equal(isAllowedImageTarget('https://img.doramy.club/x.png'), true);
  assert.equal(isAllowedImageTarget('https://cdn.kinogo.ec/x.png'), true);
  assert.equal(isAllowedImageTarget('http://doramy.club/x.png'), false, 'только https');
  assert.equal(isAllowedImageTarget('https://example.com/x.png'), false, 'чужой хост');
  assert.equal(isAllowedImageTarget('https://evil.com/?u=https://doramy.club/x.png'), false);
  assert.equal(isAllowedImageTarget('not-a-url'), false);
  assert.equal(isAllowedImageTarget(''), false);
});

test('CFIMG_ALLOWED_HOSTS содержит ожидаемые хосты', () => {
  assert.deepEqual(CFIMG_ALLOWED_HOSTS.sort(), ['doramy.club', 'kinogo.ec']);
});
