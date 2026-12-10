// afterSign-хук electron-builder: нотаризация macOS-сборки через @electron/notarize.
// Нотаризация выполняется ТОЛЬКО если заданы все креды Apple в окружении:
//   APPLE_ID, APPLE_PASSWORD (app-specific password), APPLE_TEAM_ID
// Если кредов нет (текущий бесплатный / unsigned-конвейер) — хук аккуратно пропускается,
// сборка остаётся unsigned (пользователю нужен `xattr -cr`, см. README), но CI не падает.
// Как включить подпись+нотаризацию на постоянку: добавить секреты в GitHub Actions
// (см. .github/workflows/release.yml: MAC_CSC_LINK/MAC_CSC_KEY_PASSWORD + APPLE_*).

const path = require('path');

module.exports = async function notarizeMacBuild(context) {
  const { appOutDir, packager } = context;
  const platformName = packager.platform.name;
  if (platformName !== 'mac') return;

  const { APPLE_ID, APPLE_PASSWORD, APPLE_TEAM_ID } = process.env;
  if (!APPLE_ID || !APPLE_PASSWORD || !APPLE_TEAM_ID) {
    console.log('[notarize] APPLE_ID/APPLE_PASSWORD/APPLE_TEAM_ID не заданы — нотаризация пропущена (unsigned-сборка).');
    return;
  }

  const { notarize } = require('@electron/notarize');
  const appPath = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
  console.log(`[notarize] Нотаризация ${appPath} ...`);
  await notarize({
    tool: 'notarytool',
    appPath,
    appleId: APPLE_ID,
    applePassword: APPLE_PASSWORD,
    teamId: APPLE_TEAM_ID
  });
  console.log('[notarize] Готово.');
};
