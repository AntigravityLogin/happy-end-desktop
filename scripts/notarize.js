// afterSign-хук electron-builder: нотаризация macOS-сборки через @electron/notarize.
// Нотаризация выполняется ТОЛЬКО если заданы все креды Apple в окружении:
//   APPLE_ID, APPLE_PASSWORD (app-specific password), APPLE_TEAM_ID
// Если кредов нет — хук аккуратно пропускается: сборка подписана стабильным
// самоподписанным сертификатом (MAC_CSC_*), но не нотаризована (Gatekeeper при
// первом запуске из браузера попросит `xattr -cr`, см. README), CI не падает.
// Как включить нотаризацию: добавить APPLE_* в GitHub Actions
// (см. .github/workflows/release.yml).

const path = require('path');

module.exports = async function notarizeMacBuild(context) {
  const { appOutDir, packager } = context;
  const platformName = packager.platform.name;
  if (platformName !== 'mac') return;

  const { APPLE_ID, APPLE_PASSWORD, APPLE_TEAM_ID } = process.env;
  if (!APPLE_ID || !APPLE_PASSWORD || !APPLE_TEAM_ID) {
    console.log(
      '[notarize] APPLE_ID/APPLE_PASSWORD/APPLE_TEAM_ID не заданы — нотаризация пропущена (сборка подписана самоподписанным сертификатом, без нотаризации).',
    );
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
