// Копирует актуальную сборку hls.js из node_modules в src/renderer/vendor/hls.min.js.
// Раньше файл копировался вручную и мог отставать от версии в package.json.
// Запускается автоматически: postinstall, prestart, prebuild (см. scripts в package.json).
// Файл-результат не хранится в git (см. .gitignore) — он всегда генерируется из установленной версии.

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'node_modules', 'hls.js', 'dist', 'hls.min.js');
const destDir = path.join(root, 'src', 'renderer', 'vendor');
const dest = path.join(destDir, 'hls.min.js');

if (!fs.existsSync(src)) {
  console.error(`[copy-hls] Не найден ${src}. Выполните "npm install" (hls.js должен быть в dependencies).`);
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, dest);

let version = 'unknown';
try {
  version = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'hls.js', 'package.json'), 'utf8')).version;
} catch (e) { /* версия только для лога */ }

console.log(`[copy-hls] hls.js@${version} -> src/renderer/vendor/hls.min.js (${fs.statSync(dest).size} байт)`);
