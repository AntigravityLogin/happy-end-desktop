<div align="center">

<img src="assets/icon.png" alt="HappyEnd Logo" width="128" height="128" />

# ✨ HappyEnd Desktop

**Единое современное пространство для просмотра любимых дорам и сериалов без рекламы, трекеров и подписок**

[![Version](https://img.shields.io/badge/version-1.15.0-6366f1?style=for-the-badge&logo=semanticrelease&logoColor=white)](package.json)
[![Releases](https://img.shields.io/badge/Releases-Download-10b981?style=for-the-badge&logo=github&logoColor=white)](https://github.com/AntigravityLogin/happy-end-desktop/releases)
[![Electron](https://img.shields.io/badge/Electron-45.7.0-47848F?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![HLS.js](https://img.shields.io/badge/HLS.js-1.7.5-a855f7?style=for-the-badge&logo=video&logoColor=white)](https://github.com/video-dev/hls.js/)
[![License](https://img.shields.io/badge/License-MIT-ec4899?style=for-the-badge&logo=opensourceinitiative&logoColor=white)](LICENSE)
[![Platforms](https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-1e293b?style=for-the-badge&logo=apple&logoColor=white)](#-сборка-дистрибутива)
[![GitHub Repo](https://img.shields.io/badge/GitHub-happy--end--desktop-24292e?style=for-the-badge&logo=github&logoColor=white)](https://github.com/AntigravityLogin/happy-end-desktop)

[🚀 Возможности](#-ключевые-возможности) •
[🌐 Источники](#-поддерживаемые-источники) •
[⚡ Ускорение видео](#-многопоточная-загрузка-и-буферизация) •
[⌨️ Хоткеи](#-горячие-клавиши-плеера) •
[🛠 Установка](#-быстрый-старт) •
[🏗 Архитектура](#-архитектура-проекта) •
[📜 Changelog](#-история-изменений-changelog)

</div>

---

## 🎯 О проекте

**HappyEnd Desktop** — это быстрое, безопасное и эстетичное десктопное приложение на базе **Electron**, созданное для комфортного просмотра азиатских дорам и популярных сериалов на **macOS**, **Windows** и **Linux**.

Забудьте о всплывающих баннерах, сломанных плеерах и долгой буферизации: приложение объединяет проверенные каталоги в едином интерфейсе в стиле **Dark Glassmorphism**, ускоряет загрузку видео за счёт многопоточной предзагрузки сегментов и бережно сохраняет ваш прогресс просмотра локально.

---

## ✨ Ключевые возможности

| Фича | Описание |
| :--- | :--- |
| 🎬 **Мультипровайдерный каталог** | Мгновенное переключение между источниками (`DoramaLand`, `Seasonvar`, `DoramyClub`, `Kinogo`, `AniMedia`, `Doramalive`) прямо из шапки приложения |
| ⚡ **Многопоточный видеодвижок** | Кастомный `ParallelHlsFragmentLoader` для HLS-потоков и локальный `Mp4ProxyServer` для прямых MP4-файлов |
| 📥 **Гибкие режимы предзагрузки** | Потоковый режим (**6 потоков**) или турбо-предзагрузка всей серии в фоне (**5x / 10x / 20x / 50x**) |
| 🎞️ **Выбор качества и автовозобновление** | Переключение `1080p / 720p / 480p / 360p` на лету + автоматическое продолжение с сохранённого таймкода |
| ⭐ **Избранное и история просмотров** | Локальное хранение закладок, истории и прогресса серий в `happyend_user_data.json` с визуальным прогресс-баром |
| 🎭 **Актёры, кадры и похожие релизы** | Слайдер актёров с фильтром фильмографии по клику, Lightbox-увеличение постеров и галереи кадров |
| 🛡️ **Безопасность и SWR-кэш** | `contextIsolation: true`, `webSecurity: true`, строгий `CSP` и кэш с авто-fallback при сетевых сбоях |
| 🎨 **Современный Dark UI** | Шрифт *Plus Jakarta Sans*, плавные скелетоны загрузки, значки хоткеев и фирменная иконка под macOS HIG |

---

## 🌐 Поддерживаемые источники

Приложение использует модульную архитектуру провайдеров (`src/providers/index.js`):

| Провайдер | Модуль | Контент | Особенности работы |
| :--- | :--- | :--- | :--- |
| **DoramaLand** | [`src/providers/doramaland.js`](src/providers/doramaland.js) | Дорамы | Каталог новинок и сериалов через JSON API, актёры, похожие дорамы, HLS-потоки |
| **Seasonvar** | [`src/providers/seasonvar.js`](src/providers/seasonvar.js) | Сериалы | Каталог обновлений, autocomplete-поиск, декодирование плейлистов, MP4 через `Mp4ProxyServer` |
| **DoramyClub** | [`src/providers/doramyclub.js`](src/providers/doramyclub.js) | Дорамы | Headless `BrowserWindow` для прохождения защиты, извлечение Kodik HLS (`1080p/720p/480p/360p`), **актеры с фото/ролями и фильмографией** |
| **Kinogo** | [`src/providers/kinogo.js`](src/providers/kinogo.js) | Фильмы и сериалы | Парсинг каталога и DLE-поиска `kinogo.ec`, извлечение HLS-потоков фильмов и сериалов (все сезоны/серии) из плеера `datavex.ws` |
| **AniMedia** | [`src/providers/amd.js`](src/providers/amd.js) | Аниме/дунхуа | SSR DLE каталог `amd.online`, HLS из `aser.pro` (дубляж AniMedia, включая 4K), fallback на Kodik, POST-поиск |
| **Doramalive** | [`src/providers/doramalive.js`](src/providers/doramalive.js) | Дорамы | SSR DLE каталог `ru.doramalivep.ru` (`/ongoings/`, `/serials/`), прямой HLS через CDNVideoHub API (144p–1080p) с fallback на Kodik, POST-поиск |

---

## ⚡ Многопоточная загрузка и буферизация

В настройках приложения доступны 5 режимов загрузки видео — они работают единообразно как для **HLS (`.m3u8`)**, так и для прямых **MP4** через локальный Range-прокси (`src/main/mp4-proxy.js`):

| Режим | Поведение | Потоки |
| :--- | :--- | :---: |
| **Потоковый** *(по умолчанию)* | Опережающая предзагрузка ближайших сегментов / чанков | `6` |
| **Скачивание 5x** | Буферизация 5% для старта + фоновая докачка всей серии до 100% | `5` |
| **Скачивание 10x** | Ускоренная предзагрузка 5% + фоновая докачка всей серии | `10` |
| **Скачивание 20x** | Высокоскоростная многопоточная предзагрузка серии | `20` |
| **Скачивание 50x** | Максимально агрессивная загрузка для высокоскоростных каналов | `50` |

Дополнительно в окне настроек можно тонко настроить буфер **Hls.js**:
- `maxBufferLength` / `maxMaxBufferLength` — глубина упреждающего буфера (по умолчанию `7200` сек)
- `maxBufferSize` — лимит памяти буфера (по умолчанию `1024` МБ)
- `backBufferLength` — хранение просмотренной части (`Infinity`, `90` или `300` сек)

---

## ⌨️ Горячие клавиши плеера

| Клавиша | Действие |
| :---: | :--- |
| <kbd>Space</kbd> | Пауза / Воспроизведение |
| <kbd>←</kbd> / <kbd>→</kbd> | Перемотка назад / вперёд на **10 секунд** |
| <kbd>↑</kbd> / <kbd>↓</kbd> | Увеличить / уменьшить громкость на **10%** |
| <kbd>F</kbd> | Включить / выключить полноэкранный режим |
| <kbd>M</kbd> | Отключить / включить звук (Mute) |
| <kbd>N</kbd> / <kbd>P</kbd> | Следующая / Предыдущая серия |

---

## 🛠 Быстрый старт

### 📥 Установка готовых сборок (macOS и Windows)

Готовые установщики для **macOS** (`.dmg`) и **Windows** (`.exe`) публикуются на странице релизов:
👉 **[https://github.com/AntigravityLogin/happy-end-desktop/releases](https://github.com/AntigravityLogin/happy-end-desktop/releases)**

#### 🍎 macOS (`.dmg`)

1. Скачайте актуальный образ `.dmg` со страницы [Releases](https://github.com/AntigravityLogin/happy-end-desktop/releases).
2. Откройте скачанный `.dmg` файл и перетащите **HappyEnd.app** в папку **Программы (Applications)**.
3. **Первый запуск** (сборка не имеет платной подписи Apple Developer, поэтому macOS может блокировать запуск через Gatekeeper):

   **1. Снятие карантинного атрибута (самый частый случай)**
   - Откройте **Терминал** (`Cmd + Пробел` → введите `Terminal` → `Enter`).
   - Выполните команду для удаления флага карантина:

   ```bash
   xattr -cr /Applications/HappyEnd.app
   ```

   *(Если приложение лежит на Рабочем столе или в Загрузках, замените путь, например на `~/Downloads/HappyEnd.app`, или перетащите иконку `.app` прямо в окно Терминала после ввода `xattr -cr `.)*

   - После выполнения команды запускайте **HappyEnd** обычным двойным кликом из папки **Программы** или через Spotlight.

   *(Если предупреждение безопасности сохраняется: откройте **Системные настройки → Конфиденциальность и безопасность** и нажмите **«Всё равно открыть»**.)*

#### 🪟 Windows (`.exe`)

1. Скачайте актуальный установщик `.exe` (NSIS) со страницы [Releases](https://github.com/AntigravityLogin/happy-end-desktop/releases).
2. Запустите скачанный файл и следуйте инструкциям мастера установки.
3. **Первый запуск:** если Windows Defender SmartScreen покажет предупреждение *«Система Windows защитила ваш компьютер»*, нажмите **«Подробнее»** → **«Выполнить в любом случае»**.
4. Запускайте **HappyEnd** с ярлыка на Рабочем столе или из меню **Пуск**.

---

### 💻 Запуск из исходников (для разработчиков)

#### Требования
- **Node.js** `>=22.12.0` (см. `engines` в `package.json` и `.nvmrc`; Electron 45 требует Node >=22.12.0) и **npm**
- **macOS**, **Windows** или **Linux**

#### Установка и запуск

```bash
# 1. Клонируйте репозиторий
git clone https://github.com/AntigravityLogin/happy-end-desktop.git
cd happy-end-desktop

# 2. Установите зависимости
npm install

# 3. Запустите приложение
npm start
```

---

## 📦 Сборка дистрибутива

Конфигурация сборки настроена в [`package.json`](package.json) через `electron-builder`:

```bash
npm run build
```

Готовые сборки сохраняются в папку `dist/`:
- **macOS:** `.dmg`, `.zip` (нужен для автообновления через electron-updater) и распакованная директория (`HappyEnd.app`)
- **Windows:** установщик `nsis` (`.exe`)
- **Linux:** стандартные пакеты `electron-builder`

Перед сборкой `hls.min.js` автоматически копируется из `node_modules/hls.js/dist/` в `src/renderer/vendor/` (`scripts/copy-hls.js`, хуки `postinstall`/`prestart`/`prebuild`) — ручная копия в репозитории больше не хранится и не может отстать от установленной версии `hls.js`.

### 🔄 Автообновление

Установленное приложение (`electron-updater`, провайдер GitHub Releases) само проверяет обновления через несколько секунд после запуска, скачивает их в фоне и показывает баннер «Перезапустить и установить» (также доступно в **Настройки → Обновления приложения → Проверить**). В режиме разработчика (`npm start`) и на Linux автообновление отключено. Ручная загрузка `.dmg`/`.exe` со страницы [Releases](https://github.com/AntigravityLogin/happy-end-desktop/releases) остаётся запасным вариантом.

> ⚠️ На macOS полноценная установка обновлений работает только для подписанной сборки (требование Squirrel.Mac). Пока сборка unsigned, на macOS обновление может скачаться, но не установиться — используйте ручную загрузку с Releases (см. «Подпись и нотаризация» ниже). На Windows автообновление NSIS работает и без подписи.

### ✍️ Подпись и нотаризация (опционально)

Без платных сертификатов сборки остаются unsigned: на macOS нужен `xattr -cr` (см. выше), на Windows — пропуск SmartScreen. Конвейер готов к включению подписи «как только появятся секреты» — сборка не ломается, если их нет:

1. Задайте в GitHub Actions secrets: `MAC_CSC_LINK` + `MAC_CSC_KEY_PASSWORD` (Developer ID Application `.p12`, base64/URL), `APPLE_ID` + `APPLE_PASSWORD` (app-specific password) + `APPLE_TEAM_ID`, `WIN_CSC_LINK` + `WIN_CSC_KEY_PASSWORD` (Authenticode `.pfx`) — см. `env` в [.github/workflows/release.yml](.github/workflows/release.yml).
2. Нотаризация выполняется хуком [`scripts/notarize.js`](scripts/notarize.js) (`afterSign` в `package.json`): без `APPLE_*` он пропускается, с ними — нотаризует `.app` через `@electron/notarize`. Для нотаризации включите `hardenedRuntime: true` и entitlements в секции `mac`.
3. После первого подписанного релиза пользователи перестанут видеть Gatekeeper/SmartScreen-предупреждения, а автообновление на macOS заработает полностью.

---

## 🏗 Архитектура проекта

```text
happy-end-desktop/
├── main.js                     # Точка входа Electron, настройка окна, Dock и CORS-заголовков
├── preload.js                  # Безопасный contextBridge API (window.api)
├── index.html                  # Разметка UI, CSP и модальное окно настроек
├── extractor.js                # Извлечение прямых видеопотоков (DoramaStreamExtractor)
├── src/
│   ├── main/
│   │   ├── ipc.js              # IPC-обработчики каталога, поиска, деталей и прокси
│   │   ├── cache.js            # In-memory кэш с TTL и SWR-fallback при сбоях сети
│   │   ├── user-storage.js     # Персистентное хранение избранного, истории и прогресса
│   │   └── mp4-proxy.js        # Локальный многопоточный HTTP Range-прокси для MP4
│   ├── providers/
│   │   ├── index.js            # ProviderManager (регистрация и переключение источников)
│   │   ├── doramaland.js       # Провайдер DoramaLand
│   │   ├── seasonvar.js        # Провайдер Seasonvar
│   │   ├── doramyclub.js       # Провайдер DoramyClub + Kodik HLS extractor
│   │   ├── kinogo.js           # Провайдер Kinogo
│   │   └── amd.js              # Провайдер AniMedia (amd.online, aser.pro HLS, Kodik fallback)
│   └── renderer/
│       ├── css/style.css       # Тёмная тема (Glassmorphism), скелетоны, плеер, Lightbox
│       ├── js/app.js           # Контроллер каталога, бесконечного скролла, поиска и настроек
│       ├── js/player.js        # DoramaPlayer, ParallelHlsFragmentLoader, хоткеи, качество
│       ├── js/components.js    # Переиспользуемые UI-компоненты карточек
│       ├── js/storage.js       # Клиентское состояние с синхронизацией в файл через IPC
│       └── vendor/hls.min.js   # Генерируется из node_modules/hls.js при npm install / build (scripts/copy-hls.js), в git не хранится
├── assets/                     # Иконки приложения (SVG/PNG, включая 1024x1024 для App Store)
├── scripts/                    # Вспомогательные скрипты генерации иконок
├── CONTRIBUTING.md             # Руководство по участию в разработке
├── SECURITY.md                 # Политика безопасности
└── LICENSE                     # Лицензия MIT
```

---

## 🤝 Вклад в проект и лицензия

- Будем рады вашим PR и Issue! Подробности читайте в [`CONTRIBUTING.md`](CONTRIBUTING.md).
- По вопросам уязвимостей обращайтесь согласно [`SECURITY.md`](SECURITY.md).
- Проект распространяется под лицензией **MIT** — подробности в файле [`LICENSE`](LICENSE).

---

## 📜 История изменений (Changelog)

### Версия 1.12.3 (14.12.2026 — Подпись macOS-сборки: автообновление больше не отвергается ShipIt; 1.12.2 отозвана — релизный CI упал на `openssl -legacy`)
- **Проблема:** macOS-сборки публиковались без подписи бандла (только linker-signed adhoc у бинаря Electron, `_CodeSignature/CodeResources` отсутствовал). При проверке обновления Squirrel.Mac/ShipIt отвергал новый бандл: «Code signature ... did not pass validation: ресурсы кода отсутствуют, хотя подпись свидетельствует об их наличии». Ad-hoc подпись (`mac.identity: "-"`) это не чинит в принципе: её designated requirement привязан к хешу конкретной сборки.
- **Решение:** релизы подписываются **стабильным самоподписанным сертификатом** «HappyEnd Release Signing» (EKU codeSigning, срок до 2036). У такой подписи DR стабилен между версиями (идентификатор + хеш корневого сертификата), Squirrel принимает обновления, а проверка не требует доверия сертификату на машине пользователя. Сертификат **не** является Developer ID: Gatekeeper при первом запуске из браузера по‑прежнему попросит `xattr -cr` / правый клик, нотаризации нет.
- **Хранение секретов:** приватный ключ и `.p12` (legacy-формат SHA1/3DES — иначе macOS `security import` падает на MAC verification) лежат на машине maintainer'а в `~/.happyend-signing/` (вне репозитория, доступ 600) и в GitHub Secrets `MAC_CSC_LINK` (base64 .p12) / `MAC_CSC_KEY_PASSWORD`. **Потеря сертификата = одно ручное обновление для всех пользователей** (новый серт — новый DR), как и переход на Developer ID в будущем. Бэкап `~/.happyend-signing/` обязателен.
- **CI (`.github/workflows/release.yml`):** перед сборкой сертификат добавляется в trust settings раннера (`security add-trusted-cert -r trustRoot -p codeSign`, сам серт достаётся из legacy-p12 через `openssl pkcs12 -legacy` — без флага openssl 3 на раннере не читает RC2) — без этого electron-builder считает идентичность недоверенной и пропускает подписание; artifact-check перед публикацией верифицирует бандл (`codesign --verify --deep --strict` + наличие `CodeResources`), так что неподписанный релиз больше не уйдёт молча. Публикацию релиза electron-builder больше не делает (`--publish never` + upload/download-artifact): его GitHub publisher параллельными тасками рождал **два релиза на один тег** с размазанными ассетами — теперь единственный job `publish` создаёт релиз одним `gh release create` со всеми файлами сразу.
- **Конфиг:** `mac.hardenedRuntime: false` — с самоподписанной подписью library validation не даёт загрузить Electron Framework (чужая команда разработчиков).
- **Переход с 1.12.x:** пользователи на неподписанных сборках устанавливают 1.12.3 один раз вручную (Squirrel со старой сборки новую подпись не примет), дальше обновления — автоматически.

### Версия 1.12.1 (14.12.2026 — Исправление кэша плеера: перемотка без запросов в источник)
- **HLS-кэш (`src/renderer/js/player.js`):** сегменты больше не удаляются из кэша после выдачи плееру в режиме полной предзагрузки — раньше перемотка назад всегда уходила в одиночный загрузчик `innerLoader` из источника, даже при бейдже «Кэш: 100%» (счётчик рос при удалении сегментов). Отсутствующий сегмент при перемотке теперь докачивается параллельным pump-ом с приоритетом в начало очереди.
- **ABR/смена качества:** новый плейлист (другой уровень) теперь ставится в очередь предзагрузки — раньше флаг `playlistInitialized` навсегда блокировал его, и сегменты качались по одному из источника.
- **Честный прогресс:** процент «Скачивание/Кэш» считается по факту наличия сегментов текущего плейлиста в кэше; неудачные загрузки не засчитываются как скачанные (не было ложных 100% при дырках в кэше).
- **MP4-прокси (`src/main/mp4-proxy.js`):** прогресс — только по реально закэшированным чанкам; `ensureChunk` после сбоя попытки докачивает чанк вместо возврата `null` (раньше ответ браузеру обрывался на середине диапазона — плеер зависал при «100%»); при окончательном сбое сокет разрушается для повторного Range-запроса; устранён `unhandledRejection` фоновой докачки.
- **Тесты:** добавлены `test/player-cache.test.js` и `test/mp4-proxy.test.js` — регрессионные проверки перемотки из кэша, ABR и докачки «дырок».

### Версия 1.12.0 (10.12.2026 — XSS-экранирование данных источников и allowlist для cfimg://)
- **XSS в рендерере:** все данные, приходящие с внешних сайтов (title, description, name, role, статус, countryYear, episodeTitle, message об ошибке API), экранируются через новый `escapeHtml` ([`src/renderer/js/security.js`](src/renderer/js/security.js), подключается в `index.html` первым). Экранирование добавлено в карточки каталога/истории/поиска (`src/renderer/js/components.js`), блоки «В главных ролях», модальное окно актёра, карточки фильмографии актёра, подпись описания дорамы и `getActorFallbackSvg`. Для `img src`/`alt` построение заменено на DOM-операции (`createElement`/`textContent`), чтобы атрибуты не подставлялись из внешних данных.
- **Allowlist целей `cfimg://`:** добавлен модуль [`src/shared/cfimg-target.js`](src/shared/cfimg-target.js) с функцией `isAllowedImageTarget`; главный процесс (`main.js`) теперь отклоняет URL с хостами вне allowlist (`doramy.club` / `kinogo.ec` и их субдомены) с кодом 400.
- **CSP ужесточен:** `default-src` перестал разрешать `'unsafe-inline'` (теперь вынесен в отдельный `style-src 'self' 'unsafe-inline'`, нужный для атрибутов `style`); `script-src 'unsafe-inline'` сохранён, пока в HTML есть inline-обработчики.
- **Тесты:** добавлен [`test/security.test.js`](test/security.test.js) — проверка `escapeHtml` и allowlist целей `cfimg://`.
- **Lint:** `escapeHtml` добавлен в глобалы ESLint для файлов рендерера (`eslint.config.js`).

### Версия 1.11.16 (10.12.2026 — Обновление зависимостей P0: Electron 45, electron-builder 26, отказ от node-fetch, автообновление)
- **Обновления мажорных версий:** Electron `33.4.11 → 45.7.0`, electron-builder `25.1.8 → 26.18.0`, cheerio `1.0 → 1.2.0`, hls.js зафиксирован на `1.7.5` (раньше `package.json` обещал `^1.5.17`, а локально стоял `1.7.3`). `npm outdated` чист, прод-аудит (`npm audit --omit=dev`) — 0 уязвимостей: транзитивная цепочка cheerio закрыта обновлением undici до `7.30.5` и `overrides` для `css-what` `^8.1.0` (фикс DoS-уязвимостей GHSA-4x64-245j-54h4 / GHSA-2xp8-p559-r942 / GHSA-9j36-46c5-8qff; парсеры провайдеров проверены на реальной странице и фикстурах). Оставшиеся предупреждения аудита — только dev-цепочка electron-builder (не попадает в приложение).
- **Удалён `node-fetch@2` (EOL):** все провайдеры, `extractor.js` и MP4-прокси переведены на глобальный `fetch` (Node 22+/Electron). Учтено отличие API: `res.body.destroy()` заменён на `body.cancel()`, коды сетевых ошибок теперь также читаются из `error.cause.code`.
- **hls.js без ручной копии:** [`src/renderer/vendor/hls.min.js`](src/renderer/vendor/hls.min.js) удалён из git (и добавлен в `.gitignore`); [`scripts/copy-hls.js`](scripts/copy-hls.js) копирует сборку из `node_modules/hls.js/dist/` при `postinstall`, `prestart` и `prebuild`.
- **engines и Node:** в `package.json` добавлен `engines.node >=22.12.0` (требование Electron 45), добавлен `.nvmrc` (22), README приведён к тому же требованию (было «Node 18+» при CI на Node 22).
- **Автообновление:** добавлен `electron-updater` — [`src/main/updater.js`](src/main/updater.js) проверяет GitHub Releases после запуска упакованной сборки (macOS/Windows), скачивает обновление в фоне; ручная проверка и установка — в настройках, готовая версия показывается баннером. В `build.publish` задан провайдер GitHub, чтобы `electron-builder` генерировал `app-update.yml`.
- **Подпись/нотаризация (opt-in):** добавлен `afterSign`-хук [`scripts/notarize.js`](scripts/notarize.js) на `@electron/notarize` и проброс секретов подписи в [release.yml](.github/workflows/release.yml). Без секретов сборка остаётся unsigned и не падает (как раньше нужен `xattr -cr` на macOS); с секретами `MAC_CSC_*`/`APPLE_*`/`WIN_CSC_*` — подпись и нотаризация включаются без правок кода.

### Версия 1.11.15 (09.12.2026 — Персональные SVG-аватары и улучшенный парсинг фото актёров DoramyClub)
- **Устранение одинаковой картинки у актёров:** В [`src/renderer/js/app.js`](src/renderer/js/app.js) заменена общая внешняя заглушка (`unsplash`) на персональный SVG-аватар с инициалом актёра (`getActorFallbackSvg`), а при открытии фильмографии в модальном окне фото актёра теперь подставляется из `res.actorPhoto` (через `cfimg://`).
- **Расширенный парсинг и проверка ответа `cfimg://`:** В [`src/providers/doramyclub.js`](src/providers/doramyclub.js) добавлена поддержка альтернативных селекторов/атрибутов (`data-src`, вложенные `<img>`) для фото актёров, а в [`main.js`](main.js) обработчик `cfimg://` отфильтровывает HTML-ответы Cloudflare (`text/html`) и неуспешные HTTP-статусы.
- **Версионирование:** Версия обновлена до `1.11.15` в [`package.json`](package.json).

### Версия 1.11.14 (09.12.2026 — Загрузка фотографий актёров DoramyClub через `cfimg://`)
- **Проксирование фото актёров:** В [`src/renderer/js/app.js`](src/renderer/js/app.js) URL фотографий актёров в блоке «В ролях» (`.actor-item`) и в модальном окне актёра (`openActorModal`) теперь пропускаются через `resolvePosterUrl` (`cfimg://`).
- **Lazy-load на странице актёра:** В [`src/providers/doramyclub.js`](src/providers/doramyclub.js) в методе `getActorDramas` добавлена поддержка `data-src` / `data-lazy-src` и нормализация относительных URL для фото актёра и постеров его дорам.
- **Версионирование:** Версия обновлена до `1.11.14` в [`package.json`](package.json).

### Версия 1.11.13 (09.12.2026 — Кастомный протокол `cfimg://` для гарантированной загрузки постеров DoramyClub и Kinogo)
- **Прокси-протокол `cfimg://` в [`main.js`](main.js):** Зарегистрирован кастомный протокол `cfimg://`, который выполняет `session.fromPartition(...).fetch(...)` напрямую через TLS/HTTP2 стек и cookie-хранилище изолированных сессий `persist:doramyclub` и `persist:kinogo`. Это решает проблему, когда `onBeforeSendHeaders` в основном окне не позволял пройти Cloudflare TLS-проверку при загрузке постеров.
- **Обновление CSP и рендерера:** В [`index.html`](index.html) разрешён `cfimg:` в `img-src`, в [`src/renderer/js/components.js`](src/renderer/js/components.js) добавлена функция `resolvePosterUrl`, а в [`src/renderer/js/app.js`](src/renderer/js/app.js) она подключена для карточек поиска, детальной страницы, лайтбокса и модалки актёра.
- **Версионирование:** Версия обновлена до `1.11.13` в [`package.json`](package.json).

### Версия 1.11.12 (09.12.2026 — Отображение постеров DoramyClub и Kinogo через проброс cookies в основное окно)
- **Проброс `cf_clearance` и `User-Agent` для изображений:** В [`main.js`](main.js) расширен перехватчик `onBeforeSendHeaders` главного окна — теперь при загрузке постеров с `doramy.club` и `kinogo.ec` автоматически подставляются cookies из изолированных сессий (`persist:doramyclub` / `persist:kinogo`), согласованный `User-Agent`, `Sec-CH-UA` и `Referer`. Это устраняет блокировку картинок со стороны Cloudflare в основном интерфейсе.
- **Поддержка lazy-load постеров:** В [`src/providers/doramyclub.js`](src/providers/doramyclub.js) парсер каталога сначала проверяет `data-src`, `data-lazy-src` и `data-original`, отфильтровывая `data:image/...` заглушки.
- **Версионирование:** Версия обновлена до `1.11.12` в [`package.json`](package.json).

### Версия 1.11.11 (09.12.2026 — Глобальный User-Agent и согласованные Sec-CH-UA во встроенных окнах Electron)
- **Глобальный `app.userAgentFallback`:** В [`main.js`](main.js) установлен глобальный `User-Agent` `Chrome/158.0.0.0`, чтобы все подзапросы и iframe внутри встроенных окон (включая `challenges.cloudflare.com`) использовали единый браузерный отпечаток.
- **Синхронизация заголовков и `navigator.userAgentData`:** В [`src/providers/doramyclub.js`](src/providers/doramyclub.js) и [`src/providers/kinogo.js`](src/providers/kinogo.js) `User-Agent` выставляется на уровне всей сессии (`session.setUserAgent`), а через `onBeforeSendHeaders` и `dom-ready` синхронизируются `Sec-CH-UA` и `navigator.userAgentData` под версию `Chrome/158`.
- **Версионирование:** Версия обновлена до `1.11.11` в [`package.json`](package.json).

### Версия 1.11.10 (09.12.2026 — Обновление User-Agent по умолчанию на Chrome 158)
- **Актуальный `User-Agent`:** В [`src/providers/doramyclub.js`](src/providers/doramyclub.js) и [`src/providers/kinogo.js`](src/providers/kinogo.js) дефолтный `User-Agent` обновлён на `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36` для совпадения с системным браузером при импорте `cf_clearance`, а также обновлён плейсхолдер в [`src/renderer/js/app.js`](src/renderer/js/app.js).
- **Версионирование:** Версия обновлена до `1.11.10` в [`package.json`](package.json).

### Версия 1.11.9 (09.12.2026 — Улучшение обхода Cloudflare и импорта `cf_clearance` для DoramyClub)
- **Быстрый HTTP-запрос с cookie `cf_clearance`:** В [`src/providers/doramyclub.js`](src/providers/doramyclub.js) добавлен метод `fetchViaSessionNet`, который при наличии валидной `cf_clearance` в `persist:doramyclub` сразу выполняет прямой запрос с нужным `User-Agent`, не открывая лишних скрытых окон Electron.
- **Проверка и синхронизация `User-Agent` при импорте cookie:** В `importCookieAndTest` добавлена поддержка передачи `User-Agent` браузера (из которого взята `cf_clearance`) и мгновенная проверка работоспособности cookie; в [`src/renderer/js/app.js`](src/renderer/js/app.js) добавлено поле ввода `User-Agent` и показ UI-панели Cloudflare при таймауте загрузки.
- **Исправление таймаута и редиректов:** В `fetchHtmlViaElectron` добавлено игнорирование `ERR_ABORTED (-3)` при редиректах Cloudflare и сокращён таймаут ожидания до 20 секунд.
- **Версионирование:** Версия обновлена до `1.11.9` в [`package.json`](package.json).

### Версия 1.11.8 (09.12.2026 — Обход Cloudflare HTTP 403 для источника Kinogo)
- **Fallback через headless Electron в [`src/providers/kinogo.js`](src/providers/kinogo.js):** При получении HTTP `403` / `503`, обнаружении Cloudflare-челленджа (`__cf_chl_opt`, `challenges.cloudflare.com`, `Just a moment...`) или сетевой блокировке при запросе `kinogo.ec` провайдер автоматически переключается на загрузку через скрытый `BrowserWindow` с постоянной сессией `persist:kinogo` и stealth-настройками (`navigator.webdriver = undefined`, `window.chrome`). Поддерживаются как GET-запросы каталога и карточек, так и POST-поиск по DLE.
- **Версионирование:** Версия обновлена до `1.11.8` в [`package.json`](package.json).

### Версия 1.11.7 (04.12.2026 — Антидетект для Cloudflare Turnstile и импорт cookie `cf_clearance` из Safari/браузера)
- **Скрытие автоматизации в Electron:** В [`main.js`](main.js) добавлен флаг `--disable-blink-features=AutomationControlled`, а в [`src/providers/doramyclub.js`](src/providers/doramyclub.js) реализован stealth-инжект (`navigator.webdriver = undefined`, `window.chrome`) и автодетект прохождения проверки Cloudflare с автоматическим закрытием окна.
- **Ручной импорт `cf_clearance`:** Если встроенный браузер всё равно не проходит проверку, в интерфейс добавлено поле для вставки cookie `cf_clearance` из системного браузера (например, Safari) с автоматической записью в постоянную сессию `persist:doramyclub` и сбросом кэша.
- **Версионирование:** Версия обновлена до `1.11.7` в [`package.json`](package.json).

### Версия 1.11.6 (04.12.2026 — Добавлена кнопка открытия DoramyClub в штатном системном браузере)
- **Открытие в системном браузере (`shell.openExternal`):** В блок состояния «Список пуст» для DoramyClub добавлена кнопка **«🌐 Открыть в системном браузере»**. Поскольку Cloudflare Turnstile иногда блокирует любые встроенные инстансы Chromium из-за отсутствия полных аппаратных токенов, открытие сайта в штатном браузере (Chrome / Safari) пользователя позволяет без проблем пройти проверку и снять блокировку.
- **Версионирование:** Версия обновлена до `1.11.6` в [`package.json`](package.json).

### Версия 1.11.4 (04.12.2026 — Настройка Chrome User-Agent и persist-сессии для обхода Cloudflare в DoramyClub)
- **Обход блокировки Cloudflare Turnstile / Челленджей:** Во все окна Electron (`fetchHtmlViaElectron` и `openInteractiveBrowser`) провайдера DoramyClub добавлена постоянная сессия (`persist:doramyclub`) и реалистичный Chrome `User-Agent` (`Chrome/122.0.0.0`), что исключает детект приложения как бота и позволяет успешно проходить проверку безопасности и сохранять куки между сеансами.
- **Версионирование:** Версия обновлена до `1.11.4` в [`package.json`](package.json).

### Версия 1.11.3 (04.12.2026 — Интерактивное прохождение капчи и защиты сайта DoramyClub)
- **Интерактивный обход антибот-челленджей DoramyClub:** Если на источнике DoramyClub срабатывает защита или отображается сообщение «Список пуст», в блоке пустого состояния теперь отображается кнопка **«🛡️ Пройти капчу / проверку в браузере»**. По нажатию открывается интерактивное окно браузера с сайтом `doramy.club`, где пользователь может вручную решить капчу или пройти верификацию. После закрытия окна каталог автоматически обновляется.
- **Версионирование:** Версия обновлена до `1.11.3` в [`package.json`](package.json).

### Версия 1.11.2 (03.12.2026 — Исправление ошибки 410 при загрузке сегментов Kinogo в Electron)

- **Обход блокировки `User-Agent` на CDN `interkh.com`:** В [`main.js`](main.js) добавлен обработчик `webRequest.onBeforeSendHeaders` для доменов `*.interkh.com`, `*.datavex.ws` и `*.showvid.ws`, который подменяет `Electron` `User-Agent` на стандартный Chrome `User-Agent` и устанавливает `Referer`/`Origin` (`https://api.datavex.ws/`). Без этого CDN отдавал `HTTP 410` на `.ts`-сегменты видео и аудио при длительности плейлиста, уже загруженной из `.m3u8`.
- **Версионирование:** Версия обновлена до `1.11.2` в [`package.json`](package.json).

### Версия 1.11.1 (03.12.2026 — Исправление зависания буферизации HLS в режиме предзагрузки)

- **Исправление deadlock в `Hls.js`:** В [`src/renderer/js/player.js`](src/renderer/js/player.js) включён `autoStartLoad: true` для режима предзагрузки (`5x / 10x / 20x / 50x` потоков). Ранее при `autoStartLoad: false` загрузка медиа-плейлиста (`LEVEL_LOADED`) не начиналась до вызова `startLoad()`, а `startLoad()` ожидал 5% прогресса предзагрузки, что приводило к бесконечному ожиданию на `0% • Подготовка N потоков...`.
- **Версионирование:** Версия обновлена до `1.11.1` в [`package.json`](package.json).

### Версия 1.11.0 (03.12.2026 — Добавлен источник Kinogo (`kinogo.ec`))

- **Новый провайдер `Kinogo`:** Реализован модуль [`src/providers/kinogo.js`](src/providers/kinogo.js) для работы с сайтом `https://kinogo.ec/`:
  - Загрузка каталога новинок и сериалов с поддержкой пагинации;
  - Поиск по базе через стандартный DLE-поиск (`POST /index.php?do=search`);
  - Парсинг детальной карточки (название, постер, описание) и извлечение прямых `.m3u8` HLS-потоков из плеера `datavex.ws` как для одиночных фильмов, так и для многосезонных сериалов.
- **Интеграция в менеджер провайдеров и UI:**
  - Провайдер `KinogoProvider` зарегистрирован в [`src/providers/index.js`](src/providers/index.js);
  - Добавлена авто-маршрутизация URL `kinogo.ec` в [`src/main/ipc.js`](src/main/ipc.js);
  - Добавлен пункт `Kinogo (Фильмы и сериалы)` в выпадающий список источников в [`index.html`](index.html).
- **Версионирование:** Версия обновлена до `1.11.0` в [`package.json`](package.json).

### Версия 1.10.57 (02.12.2026 — Отключение автозапуска видео при открытии серии)
- **Плеер (`src/renderer/js/player.js`):** Убран автоматический запуск воспроизведения при заходе на фильм/серию. Теперь видео начинает воспроизводиться **только при нажатии кнопки Play** (нативные контролы или горячая клавиша `Space`). Сохранение позиции (`applyResume`) остаётся рабочим — таймкод восстанавливается, но проигрывание ставится на паузу.
- **Версионирование:** Версия обновлена до `1.10.57` в [package.json](package.json).

### Версия 1.10.56 (02.12.2026 — Актеры на страницах дорам DoramyClub с интерактивным модальным окном)
- **Провайдер DoramyClub (`src/providers/doramyclub.js`):** Добавлен парсинг актеров из таблицы `table.table-sin tr.person` на страницах дорам. Каждый актер теперь имеет: имя, фото (из `data-img`), ссылку на страницу актера (`href`) и роль (из `data-txt`).
- **Провайдер DoramyClub (`src/providers/doramyclub.js`):** Реализован метод `getActorDramas()` для загрузки страницы актера (`https://doramy.club/akter/...`). Парсит информацию об актере (имя, фото, статистика: ДР, рост, зодиак, страна, количество дорам) и полную фильмографию с постерами, годами, жанрами, количеством серий, статусом (Выходит/Завершен) и ролью.
- **UI (`src/renderer/js/app.js`, `index.html`, `src/renderer/css/style.css`):** Добавлен новый раздел «В главных ролях» на странице деталей дорамы с карточками актеров (круглые фото, имя, роль). При клике на актера открывается модальное окно с фото, именем, статистикой и кнопкой «Смотреть дорамы с этим актёром».
- **Модальное окно актера:** При нажатии кнопки подгружается и отображается полная фильмография актера в виде сетки карточек (постер, название, год, серии, роль, статус). Клик по карточке дорамы закрывает модалку и открывает страницу дорамы.
- **Стили (`src/renderer/css/style.css`):** Добавлены стили для `.actor-item`, `.actor-photo`, `.actor-name`, `.actor-role`, модального окна `.actor-modal-content`, хедера с фото и статистикой, сетки фильмографии `.actor-modal-dramas-grid` и карточек `.actor-modal-drama-card` с hover-эффектами.
- **Версионирование:** Версия обновлена до `1.10.56` в [package.json](package.json).

### Версия 1.10.55 (02.12.2026 — Исправление отображения версии приложения в настройках)
- **Настройки:** Версия приложения в модальном окне настроек теперь динамически подставляется из `package.json` через Electron API (`app.getVersion()`) вместо жестко зашитого значения `v1.9.0`.
- **IPC / Preload:** Добавлен новый обработчик `get-app-version` в главном процессе (`src/main/ipc.js`) и экспортирован через `preload.js` в `window.api.getAppVersion()`.
- **Рендерер:** При старте приложения (`src/renderer/js/app.js`) версия загружается асинхронно и отображается в настройках.
- **Версионирование:** Версия обновлена до `1.10.55` в [package.json](package.json).

### Версия 1.10.54 (02.12.2026 — Инструкции по установке и запуску релизов для macOS и Windows)
- **Документация ([README.md](README.md)):** Добавлен подробный раздел установки и запуска готовых сборок из [GitHub Releases](https://github.com/AntigravityLogin/happy-end-desktop/releases) для **macOS** (`.dmg`) и **Windows** (`.exe`), а также добавлен бейдж `Releases`.
- **Инструкция для macOS:** Добавлен пошаговый разбор снятия карантинного атрибута через Терминал (`xattr -cr /Applications/HappyEnd.app`) и рекомендации по первому запуску при срабатывании Gatekeeper; для Windows добавлена инструкция по установке NSIS-пакета и первому запуску при срабатывании SmartScreen.
- **Версионирование:** Версия обновлена до `1.10.54` в [package.json](package.json).

### Версия 1.10.53 (02.12.2026 — Исправление прав публикации релизов в GitHub Actions)
- **Права токена CI/CD:** В `.github/workflows/release.yml` добавлены права `permissions: contents: write`, что устраняет ошибку `HttpError: 403 Forbidden (Resource not accessible by integration)` при создании GitHub Release и загрузке установщиков (`.exe` / `.dmg`).
- **Надёжность матрицы сборок:** Добавлены `fail-fast: false` (сборки macOS и Windows выполняются независимо) и `max_attempts: 3` для повторных попыток публикации.
- **Версионирование:** Версия обновлена до `1.10.53` в [package.json](package.json).

### Версия 1.10.48 (Автоматическая сборка и релизы через GitHub Actions)
- **CI/CD для десктопных сборок:** Добавлен воркфлоу GitHub Actions (`.github/workflows/release.yml`), который автоматически собирает `.dmg` для macOS и `.exe` для Windows при пуше тегов вида `v*` и публикует их в GitHub Releases, решая проблему лимита в 100 МБ для бинарников в Git.

## Версия 1.10.47 (02.12.2026 — Автоматическая сборка и загрузка артефактов dist/ на GitHub)
- **Правила разработки (`GEMINI.md`):** Добавлено обязательное правило выполнения сборки (`npm run build`) перед каждым `git commit` и `git push origin main` с включением артефактов сборки (`dist/`).
- **Сборка дистрибутива:** Успешно собран DMG-артефакт (`dist/HappyEnd-1.10.46-arm64.dmg`) и загружен в репозиторий.
- **Версионирование:** Версия обновлена до 1.10.47 в [package.json](package.json).

### Версия 1.10.46 (02.12.2026 — Добавление правила обязательного git commit и push)
- **Правила разработки (`GEMINI.md`):** Добавлено обязательное правило выполнения `git commit` и `git push origin main` при любых изменениях в проекте.
- **Версионирование:** Версия обновлена до 1.10.46 в [package.json](package.json).

### Версия 1.10.45 (02.12.2026 — Интеграция ссылки репозитория в README.md)
- **Документация:** В [README.md](README.md) добавлен официальный бейдж репозитория и обновлена команда клонирования с реальной ссылкой `https://github.com/AntigravityLogin/happy-end-desktop.git`.
- **Версионирование:** Версия обновлена до 1.10.45 в [package.json](package.json).

### Версия 1.10.44 (02.12.2026 — Публикация репозитория на GitHub)
- **Публикация на GitHub:** Успешно привязан удаленный репозиторий `https://github.com/AntigravityLogin/happy-end-desktop` и выполнен первый push всех файлов проекта.
- **Версионирование:** Версия обновлена до 1.10.44 в [package.json](package.json).

### Версия 1.10.43 (02.12.2026 — Подготовка проекта к выгрузке на GitHub и обновление документации)
- **Красочный `README.md`:** Добавлено полноценное описание проекта для GitHub с логотипом, бейджами, таблицей возможностей, описанием провайдеров, режимов многопоточной предзагрузки, горячих клавиш, инструкциями по запуску/сборке и картой архитектуры; все локальные абсолютные ссылки заменены на относительные ссылки репозитория.
- **Расширенный `.gitignore`:** Исключены зависимости (`node_modules/`), артефакты сборки (`dist/`, `build/`, `*.dmg`, `*.exe`), системные и IDE-файлы, логи, отладочные/временные файлы (`sample_*.html`, `typescript`, `test_*.js`, `engine.js`, `src/providers/scratch_*.js`, `scripts/copy-logo.js`, `assets/Gemini_Generated_Image_*`), а также все файлы и директории ИИ-агентов (`.gemini/`, `GEMINI.md`, `.antigravity/`, `.agent/`, `.agents/`, `.cursor/`, `.cursorrules`, `.claude/`, `CLAUDE.md`, `AGENTS.md`, `.windsurf/`, `.aider*`, `.cline/`, `.roo/`, `.github/copilot-instructions.md` и др.).
- **Лицензия и метаданные:** Исправлена опечатка в [`LICENSE`](LICENSE) и актуализирован правообладатель (`HappyEnd Contributors`); в [`package.json`](package.json) добавлены поля `author`, `license`, `keywords`, версия обновлена до `1.10.43`.
- **Инфраструктура GitHub:** Добавлены [`.gitattributes`](.gitattributes), [`.editorconfig`](.editorconfig), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md), а также шаблоны Issue (`.github/ISSUE_TEMPLATE/bug_report.md`, `.github/ISSUE_TEMPLATE/feature_request.md`) и Pull Request (`.github/pull_request_template.md`).

### Версия 1.10.42 (02.12.2026 — Точное извлечение названия из блока `.pe-title` в DoramyClub)
- **Парсинг названия (`DoramyClubProvider.parseCatalogItems`):** Обновлен алгоритм извлечения названия дорамы в [src/providers/doramyclub.js](src/providers/doramyclub.js): теперь парсер берет текст строго из блока `.pe-title` (если он есть), что позволяет полностью исключить захват рейтинга из соседнего блока `.s-average`.
- **Версионирование:** Версия обновлена до 1.10.42 в [package.json](package.json).

<details>
<summary>📚 Архив предыдущих версий (1.0.0 — 1.10.41)</summary>

## Версия 1.10.41 (02.12.2026 — Отмена изменения парсинга тега `<span>` в DoramyClub)
- **Откат изменения парсинга:** Возвращено стандартное извлечение текста ссылки в [src/providers/doramyclub.js](src/providers/doramyclub.js).
- **Версионирование:** Версия обновлена до 1.10.41 в [package.json](package.json).

## Версия 1.10.34 (02.12.2026 — Мастер-иконка 1024x1024 px без прозрачности по стандартам Mac App Store)
- **Иконка для Mac App Store и Xcode:** Создана мастер-иконка в разрешении **1024x1024 px** (`assets/icon-1024.png`) со сплошным фоном (`hasAlpha: no`, без прозрачности, как строго требует Apple Connect) и корректными отступами (около 100 px с каждой стороны для идеального соответствия сетке Apple HIG и теням в Dock).
- **Версионирование:** Версия обновлена до 1.10.34 в [package.json](package.json).

## Версия 1.10.31 (02.12.2026 — Настройка metadata и extendInfo для корректного отображения HappyEnd вместо Electron в macOS)
- **Конфигурация electron-builder (`mac.extendInfo`):** В [package.json](package.json) в секцию `mac` добавлены поля `executableName`, `category`, а также `extendInfo` с ключами `CFBundleName`, `CFBundleDisplayName` и `CFBundleIdentifier`, гарантирующие, что при сборке и запуске приложения в macOS системное имя не будет откатываться к `Electron`.
- **Версионирование:** Версия обновлена до 1.10.31 в [package.json](package.json).

## Версия 1.10.30 (02.12.2026 — Исправление названия приложения при наведении в macOS Dock)
- **Имя приложения (Tooltip):** В [main.js](main.js) принудительно задано `app.setName('HappyEnd')` перед инициализацией Electron, чтобы при наведении на иконку в Dock или переключении через Cmd+Tab отображалось название **HappyEnd** вместо стандартного «Electron».
- **Версионирование:** Версия обновлена до 1.10.30 в [package.json](package.json).

## Версия 1.10.29 (02.12.2026 — Исправление отступов и размера иконки по стандартам macOS Dock)
- **Точное соответствие системным иконкам macOS (App Store, Terminal, Preview):** Добавлен внешний прозрачный отступ («воздух») вокруг закругленного квадрата (squircle), уменьшивший физический размер квадрата примерно до 80% от холста. Теперь тень корректно ложится на подложку Dock, а иконка больше не выглядит «раздутой» в ряду с системными приложениями.
- **Версионирование:** Версия обновлена до 1.10.29 в [package.json](package.json).

## Версия 1.10.28 (02.12.2026 — Переход иконки приложения на разрешение 256x256 px)
- **Оптимизация разрешения иконки:** Векторный макет (`assets/icon.svg`) и сгенерированный PNG (`assets/icon.png`) переведены в размер **256x256 px** с сохранением всех пропорций, скруглений в стиле macOS (squircle) и фирменного градиентного оформления.
- **Версионирование:** Версия обновлена до 1.10.28 в [package.json](package.json).

## Версия 1.10.27 (02.12.2026 — Оптимизация размера и пропорций современной иконки по стандартам macOS HIG)
- **Точная адаптация под стандарты Apple Human Interface Guidelines (macOS):** Внутренний визуальный контент иконки (`assets/icon.svg`, `assets/icon.png`) уменьшен до пропорций ~80–84% (оптимальный масштаб для squircle-иконок в доке и панели задач), чтобы иконка выглядела более аккуратной, сбалансированной и профессиональной.
- **Версионирование:** Версия обновлена до 1.10.27 в [package.json](package.json).

## Версия 1.10.26 (02.12.2026 — Создание современной закругленной иконки приложения)
- **Современный дизайн иконки:** Создана новая векторная иконка (`assets/icon.svg`) и сгенерирован качественный PNG (`assets/icon.png`) в современном стиле macOS/Windows с закругленными углами (`rx="116"`), фирменным градиентом HappyEnd (`#6366f1` -> `#a855f7` -> `#ec4899`), мягкими тенями, акцентным свечением и эффектом объемного стекла (`glassmorphism`), идеально подходящая для панели задач, трея, дока и сборки через `electron-builder`.
- **Версионирование:** Версия обновлена до 1.10.26 в [package.json](package.json).

## Версия 1.10.25 (02.12.2026 — Исправление воспроизведения MP4 через локальный прокси для Seasonvar)
- **Приоритет метаданных MP4 (`moov`):** В `Mp4ProxyServer` ([src/main/mp4-proxy.js](src/main/mp4-proxy.js)) добавлена предзагрузка последних чанков файла в потоковом режиме, а также корректное прерывание ожидания `drain` при закрытии HTTP-запроса браузером (чтобы переключение Chromium на Range в конец файла и перемотка не блокировались).
- **Надёжный старт и fallback плеера:** В `DoramaPlayer.loadStream()` ([src/renderer/js/player.js](src/renderer/js/player.js)) оверлей предзагрузки при достижении `5%` скрывается до вызова `video.src`, возобновление позиции привязано к `loadedmetadata`, и добавлен автоматический откат на прямой URL в случае ошибки воспроизведения через прокси.
- **Версионирование:** Версия обновлена до 1.10.25 в [package.json](package.json).

## Версия 1.10.24 (02.12.2026 — Единый режим загрузки видео для всех источников)
- **Локальный многопоточный MP4-прокси (`Mp4ProxyServer`):** В главном процессе ([src/main/mp4-proxy.js](src/main/mp4-proxy.js)) реализован локальный HTTP Range-прокси, который скачивает прямые видеофайлы (например, MP4 на `Seasonvar`) чанками по 512 КБ в заданное число потоков (`6` в потоковом режиме или `5`/`10`/`20`/`50` в режиме предзагрузки серии).
- **IPC и мост `preload.js`:** В [src/main/ipc.js](src/main/ipc.js) и [preload.js](preload.js) добавлены методы `start-mp4-proxy`, `get-mp4-proxy-progress` и `stop-mp4-proxy`.
- **Единое поведение плеера:** В `DoramaPlayer.loadStream()` ([src/renderer/js/player.js](src/renderer/js/player.js)) выбранный в настройках «Режим загрузки видео» (`stream`, `prefetch5`, `prefetch10`, `prefetch20`, `prefetch50`) теперь работает одинаково для всех источников — как для HLS-потоков (`DoramaLand`, `DoramyClub`), так и для прямых MP4-потоков (`Seasonvar`), включая оверлей буферизации 5% и фоновый индикатор кэша до 100%.
- **Версионирование:** Версия обновлена до 1.10.24 в [package.json](package.json).

## Версия 1.10.23 (01.12.2026 — Настройки буферизации Hls.js в интерфейсе)
- **Настройки буфера `Hls.js`:** В модальное окно настроек ([index.html](index.html), [src/renderer/js/app.js](src/renderer/js/app.js), [src/renderer/css/style.css](src/renderer/css/style.css)) добавлены параметры управления буфером для режимов предзагрузки:
  - `maxBufferLength` / `maxMaxBufferLength` (по умолчанию `7200` сек)
  - `maxBufferSize` (по умолчанию `1024` МБ ≈ 1 ГБ)
  - `backBufferLength` (`Infinity`, `90` или `300` сек)
- **Применение в плеере:** `DoramaPlayer.loadStream()` ([src/renderer/js/player.js](src/renderer/js/player.js)) считывает эти значения из `localStorage` при инициализации `Hls.js`.
- **Версионирование:** Версия обновлена до 1.10.23 в [package.json](package.json).

## Версия 1.10.22 (01.12.2026 — Исправление вызова getPrefetchConcurrency в плеере)
- **Исправление ошибки запуска предзагрузки:** В классе `DoramaPlayer` ([src/renderer/js/player.js](src/renderer/js/player.js)) метод `getPrefetchConcurrency()` переведён из `static` в метод экземпляра, чтобы вызовы `this.getPrefetchConcurrency(downloadMode)` работали корректно и отображали окно буферизации 5% для режимов `5x`, `10x`, `20x` и `50x`.
- **Версионирование:** Версия обновлена до 1.10.22 в [package.json](package.json).

## Версия 1.10.21 (01.12.2026 — Варианты предзагрузки 5x, 10x, 20x, 50x в настройках)
- **Новые режимы в настройках:** В выпадающий список режима загрузки видео ([index.html](index.html)) добавлены варианты `Скачивание (5x)`, `Скачивание (10x)` и `Скачивание (50x)` в дополнение к `Потоковый (6 потоков)` и `Скачивание (20x)`.
- **Универсальная настройка потоков:** В `DoramaPlayer` и `ParallelHlsFragmentLoader` ([src/renderer/js/player.js](src/renderer/js/player.js)) добавлен метод `getPrefetchConcurrency()`, который динамически задаёт число параллельных потоков (`5`, `10`, `20` или `50`) и отображает актуальное значение в оверлее и бейдже плеера.
- **Версионирование:** Версия обновлена до 1.10.21 в [package.json](package.json).

## Версия 1.10.20 (01.12.2026 — Исправление докачки 20x и выгрузка всего кэша в буфер плеера)
- **Исправление остановки на ~80% в режиме 20x:** В `ParallelHlsFragmentLoader` ([src/renderer/js/player.js](src/renderer/js/player.js)) добавлена повторная постановка сегментов в очередь (до 3 попыток) при таймаутах или ошибках CDN, увеличен таймаут до `15 сек`, а также исключено повторное скачивание/сброс очереди для сегментов, уже отданных в `Hls.js` (`delivered`).
- **Полный буфер плеера в режиме 20x:** Для режима `prefetch20` в `Hls.js` увеличены лимиты `SourceBuffer` (`maxBufferLength: 7200`, `maxMaxBufferLength: 7200`, `maxBufferSize: 1024 * 1000 * 1000`, `backBufferLength: Infinity`), чтобы полоска буфера в плеере заполнялась всем скачанным видео из кэша.
- **Версионирование:** Версия обновлена до 1.10.20 в [package.json](package.json).

## Версия 1.10.19 (01.12.2026 — Альтернативный режим предзагрузки серии в 20 потоков)
- **Переключатель режима в настройках:** В модальном окне настроек ([index.html](index.html), [src/renderer/js/app.js](src/renderer/js/app.js), [src/renderer/css/style.css](src/renderer/css/style.css)) добавлен выбор режима загрузки видео (`player_download_mode` в `localStorage`):
  - **Потоковый (6 потоков)** — стандартный режим по умолчанию с опережающей предзагрузкой.
  - **Предзагрузка 5% (20 потоков)** — альтернативный режим.
- **Логика 20-поточной предзагрузки:** В `ParallelHlsFragmentLoader` и `DoramaPlayer` ([src/renderer/js/player.js](src/renderer/js/player.js)) при включённом режиме `prefetch20` вся серия сразу ставится в очередь на скачивание в 20 параллельных потоков. До достижения `5%` отображается оверлей с прогресс-баром, после `5%` запускается воспроизведение, а фоновое скачивание оставшихся сегментов продолжается до `100%` (включая время на паузе) с отображением компактного индикатора в углу плеера.
- **Версионирование:** Версия обновлена до 1.10.19 в [package.json](package.json).

## Версия 1.10.18 (01.12.2026 — Оптимизация многопоточной загрузки до 6 потоков)
- **Оптимизация `ParallelHlsFragmentLoader`:** По результатам бенчмарка на реальном потоке `doramy.club` (`720p`) в [src/renderer/js/player.js](src/renderer/js/player.js) количество параллельных потоков увеличено с `4` до `6`, окно предзагрузки (`lookahead`) расширено с `6` до `10` сегментов, размер кэша увеличен до `20` сегментов.
- **Таймаут и отмена запросов:** Добавлен `AbortController` с таймаутом `10 сек` на загрузку каждого сегмента (чтобы зависшие соединения CDN не блокировали воркеры) и принудительная отмена активных `fetch`-запросов при вызове `resetCache()`.
- **Версионирование:** Версия обновлена до 1.10.18 в [package.json](package.json).

## Версия 1.10.17 (01.12.2026 — Многопоточная загрузка видеосегментов в плеере)
- **Многопоточная предзагрузка HLS:** В [src/renderer/js/player.js](src/renderer/js/player.js) добавлен кастомный загрузчик сегментов `ParallelHlsFragmentLoader` (подключён через `fLoader` в `Hls.js`), который отслеживает список сегментов плейлиста (`LEVEL_LOADED`) и параллельно загружает до 4 сегментов вперёд (окно предзагрузки — 6 сегментов, кэш в памяти с LRU-ограничением до 16 сегментов).
- **Увеличенный буфер плеера:** Для `Hls.js` увеличены лимиты буферизации (`maxBufferLength: 60`, `maxMaxBufferLength: 120`, `maxBufferSize: 120 МБ`, `startFragPrefetch: true`), а при уничтожении плеера или смене качества Kodik кэш предзагрузки корректно сбрасывается.
- **Версионирование:** Версия обновлена до 1.10.17 в [package.json](package.json).

## Версия 1.10.16 (01.12.2026 — Формат названий серий для doramy.club)
- **Названия серий `doramy.club`:** В `DoramyClubProvider.parseUvkEpisodes()` ([src/providers/doramyclub.js](src/providers/doramyclub.js)) убран префикс названия группы (например, `Озвучка — `) перед номером серии. Теперь все серии отображаются в едином формате `Серия 1`, `Серия 2`, `Серия 3` и т.д.
- **Версионирование:** Версия обновлена до 1.10.16 в [package.json](package.json).

## Версия 1.10.15 (01.12.2026 — Загрузка новинок doramy.club с 5 страниц)
- **Новинки `doramy.club`:** В `DoramyClubProvider.getCatalog()` ([src/providers/doramyclub.js](src/providers/doramyclub.js)) для категории `'new'` изменена логика получения списка новинок: теперь при первой загрузке (`page === 1`) параллельно загружаются и объединяются с дедупликацией по URL все 5 страниц: `https://doramy.club/page/1` .. `https://doramy.club/page/5` (при `page > 1` возвращается пустой массив во избежание повторной подгрузки).
- **Рефакторинг парсинга карточек:** Повторяющаяся логика извлечения карточек дорам из HTML в `getCatalog()` и `search()` вынесена в общий метод `parseCatalogItems(html)`.
- **Версионирование:** Версия обновлена до 1.10.15 в [package.json](package.json).

## Версия 1.10.14 (01.12.2026 — Удаление кнопки «Все дорамы» из меню)
- **Меню навигации:** Из панели вкладок в [index.html](index.html) удалена кнопка «Все дорамы». Активной вкладкой по умолчанию стала «Новинки».
- **Логика старта и возврата:** В [src/renderer/js/app.js](src/renderer/js/app.js) обновлены `goHome()`, `loadCatalog()` и обработчик `DOMContentLoaded` — теперь по умолчанию загружается категория `'new'`.
- **Версионирование:** Версия обновлена до 1.10.14 в [package.json](package.json).

## Версия 1.10.13 (Максимальное качество по умолчанию и исправление сброса качества в плеере)
- **Максимальное качество по умолчанию:** В `DoramyClubProvider` ([src/providers/doramyclub.js](src/providers/doramyclub.js)) добавлен метод `pickHighestQualityUrl()`, который проверяет доступность манифестов в порядке `1080 -> 720 -> 480 -> 360` и сразу отдает в плеер поток с максимальным доступным разрешением (напр. `720p`).
- **Исправление сброса качества при переключении:** В `DoramaPlayer.setupKodikQualitySelector()` ([src/renderer/js/player.js](src/renderer/js/player.js)) перед вызовом `hls.loadSource(nextUrl)` отключается постоянный обработчик `MANIFEST_PARSED`, из-за которого при выборе `480p` или `720p` панель качества перерисовывалась заново и сбрасывала активную кнопку обратно на исходное `360p`.
- **Версионирование:** Версия обновлена до 1.10.13 в [package.json](package.json).

## Версия 1.10.12 (Фильтр субтитров и выбор качества 360p/480p/720p)
- **Исключение серий с субтитрами:** В `DoramyClubProvider.parseUvkEpisodes()` ([src/providers/doramyclub.js](src/providers/doramyclub.js)) добавлена фильтрация вкладок/групп, названия которых содержат `субтитр` или `sub` — в списке серий теперь остаются только серии с озвучкой.
- **Выбор качества 360p / 480p / 720p:** В `DoramaPlayer` ([src/renderer/js/player.js](src/renderer/js/player.js)) добавлен метод `setupKodikQualitySelector()` для потоков Kodik (`solodcdn`), позволяющий переключать разрешение между `360p`, `480p` и `720p` с сохранением текущей позиции и состояния воспроизведения.
- **Версионирование:** Версия обновлена до 1.10.12 в [package.json](package.json).

## Версия 1.10.11 (Исправление определения HLS-потока в плеере для URL с `.mp4` в пути)
- **Приоритет HLS над MP4:** В `DoramaPlayer.loadStream()` ([src/renderer/js/player.js](src/renderer/js/player.js)) исправлена проверка формата видеопотока. Ссылки вида `.../360.mp4:hls:manifest.m3u8` (используемые CDN Kodik) теперь корректно определяются как HLS-поток (`isHls`) и воспроизводятся через `Hls.js`, вместо ошибочной попытки проиграть `.m3u8`-манифест как прямой MP4-файл через `<video src>`.
- **Версионирование:** Версия обновлена до 1.10.11 в [package.json](package.json).

## Версия 1.10.10 (Извлечение серий и HLS-потока Kodik в DoramyClubProvider)
- **Парсинг серий (`uvk.show`):** В `DoramyClubProvider.getDetails()` ([src/providers/doramyclub.js](src/providers/doramyclub.js)) добавлен парсинг JS-плейлистов `uvk.show(...)` (и fallback на `iframe`), из-за отсутствия которого ранее возвращался сам URL страницы или некорректная ссылка на скрипт Kodik (`/assets/js/app.player_single...`).
- **Извлечение видеопотока из Kodik:** Реализован метод `extractKodikStreamViaElectron()`, который открывает плеер `kodikplayer.com` в изолированной headless-сессии Electron (`partition: 'kodik-extractor'`), запускает воспроизведение и перехватывает прямой HLS-поток (`.m3u8`).
- **Стабильность окон Electron:** В `fetchHtmlViaElectron` добавлено ожидание прохождения антибот-челленджа (пропуск промежуточной страницы с пустым `title`), а также заменено жесткое уничтожение окна `destroy()` на `close()` для предотвращения сбоев сети при последующих запросах.
- **Версионирование:** Версия обновлена до 1.10.10 в [package.json](package.json).

## Версия 1.10.9 (Исправление парсинга описания в DoramyClubProvider)
- **Точный парсинг описания:** В `DoramyClubProvider.getDetails()` ([src/providers/doramyclub.js](src/providers/doramyclub.js)) обновлен селектор для извлечения описания дорамы: теперь текст берется из `.description .infotext` (`[itemprop="description"]`) с сохранением абзацев (`<p>`) и без лишнего текста кнопки `Свернуть описание`.
- **Версионирование:** Версия обновлена до 1.10.9 в [package.json](package.json).

## Версия 1.10.8 (Нормализация ссылок серий в DoramyClubProvider.getStream)
- **Приведение к абсолютным URL:** В `DoramyClubProvider.getStream()` добавлена надежная проверка и нормализация ссылок серий и объектов плейлиста в абсолютные URL, что устраняет ошибку `Only absolute URLs are supported`.
- **Версионирование:** Версия обновлена до 1.10.8 в [package.json](package.json).

## Версия 1.10.7 (Исправление ответа getDetails в DoramyClubProvider)
- **Флаг success в getDetails:** В `DoramyClubProvider.getDetails()` добавлено возвращаемое поле `success: true` и `doramaUrl`, что устранило ошибку «Ошибка при загрузке: undefined» при клике на дорамы из каталога DoramyClub.
- **Версионирование:** Версия обновлена до 1.10.7 в [package.json](package.json).

## Версия 1.10.6 (Исправление парсинга каталога DoramyClub)
- **Точные селекторы карточек:** Обновлен алгоритм поиска дорам в `DoramyClubProvider`: теперь парсер собирает все ссылки, ведущие на страницы сериалов (`.html`), извлекая соответствующие названия и обложки, что устраняет проблему отображения только одной обложки.
- **Версионирование:** Версия обновлена до 1.10.6 в [package.json](package.json).

## Версия 1.10.5 (Использование Electron BrowserWindow для обхода защиты doramy.club)
- **Headless Browser в провайдере:** Провайдер `DoramyClubProvider` переписан на использование внутреннего headless `BrowserWindow` в Electron, что позволяет полностью исполнять JavaScript, проходить антибот-челленджи (Cookie/jhash) и успешно парсить каталог и страницы дорам.
- **Версионирование:** Версия обновлена до 1.10.5 в [package.json](package.json).

## Версия 1.10.4 (Добавление DoramyClub в селектор интерфейса)
- **Обновление UI (`index.html`):** В выпадающий список выбора источников в шапке приложения добавлена опция `DoramyClub (Дорамы)`, позволившая пользователям переключаться на новый источник.
- **Версионирование:** Версия обновлена до 1.10.4 в [package.json](package.json).

## Версия 1.10.3 (Регистрация провайдера DoramyClub)
- **Интеграция в ProviderManager:** Провайдер `DoramyClubProvider` зарегистрирован в `src/providers/index.js`, что позволяет пользователям выбирать `DoramyClub` в интерфейсе выбора источников приложения.
- **Версионирование:** Версия обновлена до 1.10.3 в [package.json](package.json).

## Версия 1.10.2 (Анализ нового источника doramy.club)
- **Анализ интеграции doramy.club:** Проведен детальный анализ источника `https://doramy.club` и внутренней страницы `https://doramy.club/61103-100-dnej-lzhi.html`. Выявлено наличие жесткой антибот-защиты (JavaScript/Cookie challenge на базе `__js_p_` и `__jhash_`), из-за чего прямой программный парсинг через `node-fetch` возвращает заглушку. Интеграция напрямую через API/скрипты невозможна без полноценного headless-браузера или эмуляции браузерного окружения.
- **Версионирование:** Версия обновлена до 1.10.2 в [package.json](package.json).

## Версия 1.10.1 (Логирование URL серии при ошибке отсутствия фрейма плеера)
- **Логирование проблемных URL:** В `DoramaStreamExtractor` (`extractor.js`) при возникновении ошибки `Фрейм плеера не найден на странице серии` теперь в консоль выводится точный URL серии, что позволяет легко скопировать его и добавить в исключения или отладить.
- **Версионирование:** Версия обновлена до 1.10.1 в [package.json](package.json).

## Версия 1.10.0 (Оптимизация отклика интерфейса и устранение задержек мыши)
- **Устранение фризов скролла:** Удален тяжелый фоновый `setInterval` (каждые 500мс) для проверки позиции прокрутки в [src/renderer/js/app.js](src/renderer/js/app.js), что полностью избавило главный поток от микрофризов и задержек отклика при кликах мышкой.
- **Оптимизация рендеринга:** В [src/renderer/css/style.css](src/renderer/css/style.css) для фиксированной шапки (`header`) заменен тяжелый эффект размытия `backdrop-filter: blur(20px)` на сплошной полупрозрачный фон, что снизило нагрузку на графический процессор и ускорило реакцию интерфейса.
- **Версионирование:** Версия обновлена до 1.10.0 в [package.json](package.json).

## Версия 1.9.0 (Ребрендинг: HappyEnd)
- **Новое имя и концепция:** Проект официально переименован в **HappyEnd** — единое чистое пространство для просмотра сериалов и фильмов из разных источников без рекламы и платных подписок.
- **Версионирование:** Версия обновлена до 1.9.0 в [package.json](package.json).

## Версия 1.8.3 (Увеличение тайм-аута экстрактора видеопотоков до 30 секунд)
- **Устойчивость к задержкам сети:** В `DoramaStreamExtractor` (`extractor.js`) тайм-аут запросов увеличен с 10 до 30 секунд, а количество повторных попыток увеличено до 4, что полностью исключает ошибку `The user aborted a request` при медленном соединении или нагрузке на донор.
- **Версионирование:** Версия обновлена до 1.8.3 в [package.json](package.json).

## Версия 1.8.2 (Исправление ошибки «Only absolute URLs are supported» для серий)
- **Нормализация URL серии:** В провайдере `DoramaLandProvider.getStream()` добавлено автоматическое приведение относительных ссылок серий к абсолютным (`this.baseUrl + link`) перед передачей в экстрактор потоков, устраняющее ошибку `Only absolute URLs are supported` в `node-fetch`.
- **Версионирование:** Версия обновлена до 1.8.2 в [package.json](package.json).

## Версия 1.8.1 (Очистка кэша в настройках приложения)
- **Сброс кэша:** В модальное окно настроек добавлена кнопка «Очистить кэш приложения» с подтверждением и автообновлением текущего представления.
- **Версионирование:** Версия обновлена до 1.8.1 в [package.json](package.json).

## Версия 1.8.0 (Масштабный рефакторинг и модульная архитектура)
- **Декомпозиция `main.js`:** Логика кэширования вынесена в `src/main/cache.js`, а IPC-обработчики — в `src/main/ipc.js`. Главный файл Electron стал максимально чистым и легким.
- **Модульные UI-компоненты:** Рендеринг карточек дорамы вынесен в отдельный модуль `src/renderer/js/components.js`, что повысило чистоту кода и переиспользуемость.
- **Версионирование:** Версия обновлена до 1.8.0 в [package.json](package.json).

## Версия 1.7.9 (Дизайнерские клавиши горячих клавиш / Hotkey Badges)
- **Красивые подсказки хоткеев:** Обычный текст подсказок заменен на стилизованные клавиатурные клавиши (`<kbd>`) с эффектом объемной тени, улучшающие визуальное восприятие и читаемость интерфейса плеера.
- **Версионирование:** Версия обновлена до 1.7.9 в [package.json](package.json).

## Версия 1.7.8 (Отказоустойчивое кеширование: Stale-While-Revalidate и Fallback при сбоях сети)
- **Умное обновление кэша:** При запросах каталога, поиска, актеров и деталей приложение сначала пытается получить свежие данные с провайдера и обновить кэш.
- **Отказоустойчивый Fallback:** Если сеть недоступна, сервер провайдера выдал ошибку или тайм-аут, приложение автоматически и плавно подставляет последнюю успешно закэшированную версию (`stale cache`), предотвращая любые пустые экраны или критические ошибки соединения.
- **Версионирование:** Версия обновлена до 1.7.8 в [package.json](package.json).

## Версия 1.7.7 (Интерактивный Lightbox: увеличение кадров и постеров)
- **Увеличение изображений (Lightbox):** Реализовано полноэкранное увеличение по клику на основной постер дорамы и любые кадры в галерее с эффектом размытия фона (backdrop-filter) и плавной анимацией.
- **Версионирование:** Версия обновлена до 1.7.7 в [package.json](package.json).

## Версия 1.7.6 (Избранное, Скелетоны загрузки и Модальное окно настроек)
- **Избранное и История:** Полноценная поддержка закладок и синхронизации прогресса воспроизведения (`Resume Watching`).
- **Скелетоны загрузки (Skeleton Screens):** Добавлены анимированные пульсирующие карточки-заглушки при загрузке каталога и данных вместо простого текста.
- **Модальное окно настроек:** Добавлена кнопка настроек в шапке приложения, позволяющая очищать историю, избранное и просматривать версию.
- **Версионирование:** Версия обновлена до 1.7.6 в [package.json](package.json).

## Версия 1.7.5 (Удаление провайдера Kinogo и точечное управление историей)
- **Удаление Kinogo:** Полностью удален донор Kinogo ([src/providers/kinogo.js](src/providers/kinogo.js)), ссылки на него убраны из селектора в [index.html](index.html) и менеджера в [src/providers/index.js](src/providers/index.js).
- **Управление историей:** Сохранено поштучное удаление записей из истории просмотров по крестику на карточке (без кнопки общей очистки, по требованию пользователя).
- **Версионирование:** Версия обновлена до 1.7.5 в [package.json](package.json).

## Версия 1.7.4 (Управление историей просмотров: удаление записей и полная очистка)
- **Удаление из истории:** В [src/renderer/js/storage.js](src/renderer/js/storage.js) добавлен метод `removeFromHistory(doramaUrl)`, позволяющий удалять отдельные элементы из истории просмотров.
- **Интерфейс истории:** В [src/renderer/js/app.js](src/renderer/js/app.js) и [src/renderer/css/style.css](src/renderer/css/style.css) добавлена кнопка удаления (`✕`) на карточках истории при наведении, а также кнопка общей очистки истории («🗑 Очистить историю») в заголовке раздела.
- **Версионирование:** Версия приложения обновлена до 1.7.4 в [package.json](package.json).

## Версия 1.7.3 (Исправление синтаксиса и улучшение извлечения видеопотоков Kinogo)
- **Исправление синтаксиса:** Исправлена опечатка в квадратных скобках мета-тегов в [src/providers/kinogo.js](src/providers/kinogo.js).
- **Потоки и плееры:** Усовершенствован поиск прямых ссылок (`.m3u8`, `.mp4`) и iframe для корректного запуска воспроизведения фильмов.
- **Версионирование:** Обновлена версия приложения до 1.7.2 в [package.json](package.json).

## Версия 1.7.1 (Надежный поиск плееров и чистых описаний в Kinogo)
- **Точное описание:** В [src/providers/kinogo.js](src/providers/kinogo.js) добавлено извлечение через мета-теги OpenGraph (`og:description`), если блок описания пуст или содержит мусор.
- **Парсинг плееров:** Реализован поиск iframe через теги `<iframe>` в DOM cheerio, обеспечивающий корректный захват видеопотоков плееров (`ashdi`, `voidboost`, `bazons`, `kinoplayer`, `collaps`).
- **Версионирование:** Обновлена версия приложения до 1.7.1 в [package.json](package.json).

## Версия 1.7.0 (Очистка описаний Kinogo от мусора и исправление синтаксиса)
- **Точное описание:** В [src/providers/kinogo.js](src/providers/kinogo.js) улучшен парсинг описания (`.full-text`, `.story` и др.) с автоматическим удалением скриптов, стилей и рекламных блоков (`.ads`, `.rek`), что исключает попадание «всего подряд».
- **Версионирование:** Обновлена версия приложения до 1.7.0 в [package.json](package.json).

## Версия 1.6.9 (Исправление синтаксической ошибки в kinogo.js)
- **Исправление синтаксиса:** Устранена опечатка (незакрытая скобка) в [src/providers/kinogo.js](src/providers/kinogo.js), из-за которой приложение не запускалось.
- **Версионирование:** Обновлена версия приложения до 1.6.9 в [package.json](package.json).

## Версия 1.6.8 (Улучшенный парсинг описаний и извлечение видеопотоков Kinogo)
- **Парсинг контента:** В [src/providers/kinogo.js](src/providers/kinogo.js) расширен список селекторов для поиска описаний (`.full-text`, `.story`, `.full-story`, `[itemprop="description"]`, `#dle-content`), решен вопрос с отображением текста.
- **Извлечение видеопотоков:** Улучшен поиск iframe различных плееров (`ashdi`, `bazons`, `voidboost`, `kinoplayer`) и метод `getStream` для стабильного старта воспроизведения.
- **Версионирование:** Обновлена версия приложения до 1.6.8 в [package.json](package.json).

## Версия 1.6.7 (Реализация метода getStream и парсинга описаний для Kinogo)
- **Метод `getStream`:** В класс [src/providers/kinogo.js](src/providers/kinogo.js) добавлен недостающий метод `getStream`, устраняющий ошибку `provider.getStream is not a function`.
- **Парсинг описаний и постеров:** Расширены селекторы для извлечения описания фильма/сериала, постеров и элементов плеера.
- **Версионирование:** Обновлена версия приложения до 1.6.7 в [package.json](package.json).

## Версия 1.6.6 (Исправление ошибки открытия фильмов Kinogo: success: true)
- **Исправление ответа детальной страницы:** В провайдере [src/providers/kinogo.js](src/providers/kinogo.js) в метод `getDetails` добавлено поле `success: true`, устраняющее ошибку интерфейса `Ошибка при загрузке: undefined`.
- **Версионирование:** Обновлена версия приложения до 1.6.6 в [package.json](package.json).

## Версия 1.6.5 (Переключение Kinogo на зеркало kinogo.zone)
- **Обновленный домен и отпечаток:** Провайдер [src/providers/kinogo.js](src/providers/kinogo.js) переведен на домен `https://kinogo.zone` с обновленными заголовками Windows Chrome 123 для обхода Cloudflare.
- **Версионирование:** Обновлена версия приложения до 1.6.5 в [package.json](package.json).

## Версия 1.6.4 (Переключение зеркала Kinogo на kinogo.biz)
- **Актуальный домен:** Базовый адрес провайдера [src/providers/kinogo.js](src/providers/kinogo.js) изменен на `https://kinogo.biz` для преодоления ограничений и ошибки HTTP 403 на старом домене.
- **Версионирование:** Обновлена версия приложения до 1.6.4 в [package.json](package.json).

## Версия 1.6.3 (Обход защиты HTTP 403 для Kinogo)
- **Улучшение заголовков и симуляция браузера:** В провайдере [src/providers/kinogo.js](src/providers/kinogo.js) добавлены полные заголовки `Sec-Ch-Ua`, `Sec-Fetch-*`, `Accept-Language` и `Cache-Control`, имитирующие реальный браузер Google Chrome на macOS, что позволяет успешно обходить стандартную защиту (HTTP 403 Forbidden) со стороны кинотеатра.
- **Версионирование:** Обновлена версия приложения до 1.6.3 в [package.json](package.json).

## Версия 1.6.2 (Интерфейсный выбор и роутинг Kinogo)
- **Интерфейс:** В выпадающий список источников в [index.html](index.html) добавлена опция выбора **Kinogo (Фильмы и Сериалы)**. Теперь пользователи могут переключаться на Kinogo прямо из шапки приложения.
- **Роутинг:** В [main.js](main.js) добавлено распознавание домена `kinogo` в методе `fetch-details` для корректной маршрутизации запросов детальной информации и видеопотоков.
- **Версионирование:** Обновлена версия приложения до 1.6.2 в [package.json](package.json).

## Версия 1.6.1 (Добавление донора фильмов kinogo.ec)
- **Новый провайдер Kinogo (`kinogo.ec`):** Реализован полнофункциональный модуль [src/providers/kinogo.js](src/providers/kinogo.js) для парсинга каталога фильмов и сериалов, поиска через POST-запросы, извлечения постеров, описаний и видеопотоков.
- **Интеграция в ProviderManager:** Провайдер зарегистрирован в [src/providers/index.js](src/providers/index.js), что позволяет пользователям мгновенно переключаться на Kinogo через выпадающий список источников в интерфейсе.
- **Версионирование:** Обновлена версия приложения до 1.6.1 в [package.json](package.json).

## Версия 1.6.0 (Комплексный анализ программы и варианты названий)
- **Анализ программы:** Проведен полный аудит десктопного клиента DoramaLand на базе Electron, включающий архитектуру каталогов, мультипровайдерную систему (DoramaLand + Seasonvar), парсинг потоков, обработку сетевых ошибок и интерфейсные компоненты (infinite scroll, плеер с хоткеями).
- **Варианты названий:** Предложены профессиональные ребрендинг-имена для приложения.
- **Версионирование:** Обновлена версия приложения до 1.6.0 в [package.json](package.json).

## Версия 1.5.9 (Обработка временных сетевых ошибок и ECONNRESET)
- **Автоматические повторные попытки (Retry with Backoff):** В экстрактор потоков ([extractor.js](extractor.js)) добавлен надежный механизм повторных запросов при сетевых сбоях вроде `ECONNRESET`, таймаутах и `AbortError`. Теперь при кратковременном обрыве соединения плеер автоматически выполняет повторные попытки получения потока с экспоненциальной задержкой, полностью устраняя ошибки временной недоступности серий.
- **Версионирование:** Обновлена версия приложения до 1.5.9 в [package.json](package.json).

## Версия 1.5.8 (Комплексный анализ и план улучшений)
- **Анализ и оптимизация:** Проведен детальный аудит проекта, зафиксированы ключевые направления развития (экспорт/импорт истории, скелетоны интерфейса, авторестарт плеера).
- **Версионирование:** Обновлена версия приложения до 1.5.8 в [package.json](package.json).

## Версия 1.5.7 (Безопасность webSecurity, горячие клавиши плеера и визуальный прогресс)
- **Безопасность (`webSecurity: true`):** В [main.js](main.js) включена веб-безопасность (`webSecurity: true`) и добавлен корректный перехват заголовков ответа через `onHeadersReceived` с пробросом `Access-Control-Allow-Origin: *`, что гарантирует защиту от уязвимостей без блокировки воспроизведения медиапотоков с внешних CDN.
- **Горячие клавиши плеера:** В [player.js](src/renderer/js/player.js) добавлены хоткеи управления: `Space`/`K` (пауза/воспроизведение), стрелки `←`/`→` (перемотка на 10 сек), стрелки `↑`/`↓` (громкость), `F` (полный экран), `M` (мьют), `N`/`P` (следующая/предыдущая серия).
- **Визуальный прогресс просмотра:** В [app.js](src/renderer/js/app.js) и [style.css](src/renderer/css/style.css) реализовано отображение прогресс-бара и детальной информации о просмотренных сериях прямо на карточках в разделах «История» и каталоге.

## Версия 1.5.6 (Увеличение таймаута Seasonvar до 60 секунд)
- **Тайм-аут 60 секунд:** В провайдере [seasonvar.js](src/providers/seasonvar.js) максимальное время ожидания ответа от серверов (`timeoutMs`) увеличено до **60 секунд** (`60000` мс), что позволяет дождаться ответа даже при сильной задержке или медленном соединении.

## Версия 1.5.5 (Увеличение таймаута и обработка AbortError для Seasonvar)
- **Увеличение таймаута сети:** В провайдере [seasonvar.js](src/providers/seasonvar.js) тайм-аут сетевых запросов (`fetchWithTimeout`) увеличен с 9 до 15 секунд для стабильной загрузки страниц сериалов при медленном соединении.
- **Информативная обработка прерываний:** Ошибки тайм-аута и прерывания запросов (`AbortError`, `ETIMEDOUT`) теперь перехватываются и возвращают понятное пользователю сообщение вместо системного сбоя `The user aborted a request`.

## Версия 1.5.4 (Исправление поиска Seasonvar)
- **Корректный разбор autocomplete API:** В провайдере [seasonvar.js](src/providers/seasonvar.js) обновлен метод `search`, учитывающий специфическую структуру ответа autocomplete (`data.suggestions.valu` вместо прямого массива `suggestions`), что полностью восстановило быстрый и точный поиск сериалов по базе Seasonvar с подгрузкой оригинальных обложек.

## Версия 1.5.3 (Исправление ошибки Empty src attribute в плеере)
- **Защита от пустого src:** В [player.js](src/renderer/js/player.js) добавлена строгая проверка на наличие `streamUrl` перед установкой `video.src`, предотвращающая появление ошибки `MEDIA_ELEMENT_ERROR: Empty src attribute`.
- **Стабильный запуск:** Улучшена логика вызова `.load()` и `.play()` для бесшовного старта воспроизведения серий Seasonvar.

## Версия 1.5.2 (Исправление воспроизведения видео и CORS для Seasonvar)
- **Поддержка MP4 потоков:** В [player.js](src/renderer/js/player.js) добавлена прямая обработка и воспроизведение MP4 видеопотоков через HTML5 `<video>` элемент с автостартом и отслеживанием ошибок.
- **Обход CORS и заголовки CDN:** В [main.js](main.js) отключен `webSecurity` для корректной загрузки видео и настроен перехватчик `onBeforeSendHeaders`, который автоматически добавляет необходимые заголовки `Referer: https://seasonvar.ru/` и `Origin: https://seasonvar.ru` для запросов к CDN-серверам (`11cdn.org`, `svstat.net`).

## Версия 1.5.1 (Прямая загрузка обложек для Seasonvar)
- **Исправление постеров Seasonvar:** Для каждого сериала из каталога, поиска и детальной страницы теперь извлекается числовой `serialId` и формируется прямая ссылка на оригинальный CDN постеров Seasonvar (`https://cdn.svstat.net/oblojka/{serialId}.jpg`).
- **Корректные названия и fallback:** Исправлено отображение названий в ленте обновлений и добавлены надежные fallback-заглушки при отсутствии обложки.

## Версия 1.15.0 (2027-01-02) — Новый провайдер Doramalive (ru.doramalivep.ru)
- **Новый провайдер `DoramaliveProvider` (`src/providers/doramalive.js`):** Добавлен источник `ru.doramalivep.ru` — SSR DLE каталог новинок (`/ongoings/`) и всех сериалов (`/serials/`) с пагинацией, POST-поиск, нормализация URL серий (`/{ep}-seriya.html` → `.html`), загрузка кадров и описания.
- **Видеопотоки:** Основной путь — прямой JSON API CDNVideoHub (`plapi.cdnvideohub.com/api/v1/player/sv/playlist` и `/video/{vkId}`) с ленивым получением `sources.hlsUrl` (144p–1080p) при запуске серии и дедупликацией `(season, episode)` с приоритетом озвучки над субтитрами. При отсутствии/сбое CDNVideoHub используется fallback на страницы серий (`.eps-row`) и Kodik через `BaseProvider.extractKodikStreamViaElectron`. Для тайтлов только с Alloha возвращается явная ошибка.
- **Интеграция (`src/providers/index.js`, `index.html`):** Провайдер зарегистрирован в `ProviderManager` и добавлен в `#provider-select`.
- **Тесты (`test/providers.test.js`, `test/components.test.js`, `test/fixtures/doramalive-*.html`):** Добавлены 6 unit-тестов провайдера и проверка опции в `#provider-select` (всего 85 тестов).
- **Версионирование:** Версия обновлена до `1.15.0` в `package.json`, `package-lock.json` и бейдже `README.md`.

## Версия 1.14.2 (2026-12-27) — AniMedia (amd.online) в выборе источника
- **Исправление UI (`index.html`, `src/renderer/js/app.js`):** Провайдер `amd` был зарегистрирован в main-процессе, но отсутствовал в захардкоженном списке `#provider-select`. Добавлена опция `AniMedia — amd.online (Аниме)`, а `initProviderSelect()` теперь догружает недостающие провайдеры из IPC `get-providers` и сбрасывает невалидный сохранённый выбор на `seasonvar`.
- **Тесты (`test/components.test.js`):** Добавлена регрессия на наличие `amd` в `#provider-select`; всего тестов — 78.
- **Версионирование:** Версия обновлена до `1.14.2` в `package.json`, `package-lock.json` и бейдже `README.md`.

## Версия 1.14.1 (2026-12-27) — Форматирование Prettier и публикация артефактов релиза
- **Исправление CI (`format:check`):** Приведены к правилам Prettier файлы `src/providers/amd.js`, `src/providers/base-provider.js` и `test/providers.test.js` (без изменения логики).
- **Публикация релиза:** В `v1.14.0` сборка macOS и Windows прошла успешно, но шаг `Publish GitHub Release` завершился ошибкой `a release with the same tag name already exists: v1.14.0`, так как релиз был создан вручную до завершения workflow. Для `v1.14.1` релиз и загрузка всех артефактов выполняются только через GitHub Actions.
- **Версионирование:** Версия обновлена до `1.14.1` в `package.json`, `package-lock.json` и бейдже `README.md`.

## Версия 1.14.0 (2026-12-27) — Новый провайдер AniMedia (amd.online)
- **Новый провайдер `AniMediaProvider` (`src/providers/amd.js`):** Добавлен источник `amd.online` — SSR DLE каталог аниме/дунхуа, POST-поиск, извлечение HLS-потоков из плеера `aser.pro` (дубляж AniMedia, включая 4K) с fallback на Kodik.
- **Рефакторинг Kodik (`src/providers/base-provider.js`):** Извлечение Kodik HLS (`extractKodikStreamViaElectron`) вынесено в `BaseProvider` для переиспользования провайдерами — поведение для существующих источников не изменилось.
- **Тесты (`test/providers.test.js`):** Добавлены тесты провайдера AniMedia и фикстуры `test/fixtures/amd-catalog.html`, `test/fixtures/amd-details.html`. Всего тестов: 77, все проходят.
- **Версионирование:** Версия обновлена до `1.14.0` в `package.json` и `package-lock.json`, бейдж в `README.md` актуализирован.

## Версия 1.13.1 (2026-12-27) — Исправление извлечения видеопотока DoramyClub (зеркала Kodik)
- **Исправление `DoramyClubProvider` (`src/providers/doramyclub.js`):** Расширен список доменов плеера Kodik (`KODIK_HOSTS`: `kodik.info`, `kodikplayer.com`, `kodik.cc`, `kodik.biz`, `kodik.online`, `kodik.tv`). Ранее после перехода с `includes('kodik')` на строгую проверку hostname остался только `kodik.info`, из-за чего актуальные ссылки серий на `kodikplayer.com` попадали в `DoramaStreamExtractor` и падали с ошибкой `fetch failed` при попытке загрузить относительный скрипт `/assets/js/app.player_single...js` как `https://assets/...`.
- **Нормализация относительных путей в `DoramaStreamExtractor` (`extractor.js`):** Пути вида `/...` теперь резолвятся относительно `seriesUrl` через `new URL(iframeUrl, seriesUrl)`, а не превращаются в `https://...`.
- **Тесты (`test/providers.test.js`):** Добавлен тест проверки маршрутизации зеркал Kodik (`kodikplayer.com`, поддомены и др.) в `extractKodikStreamViaElectron`.
- **Версионирование:** Версия обновлена до `1.13.1` в `package.json`.

## Версия 1.13.0 (2026-12-26) — Фазы 1-4: Безопасность Electron, Надёжность Провайдеров, Улучшение UI/A11y, Аудит и Релиз
- **Безопасность главного процесса (Фаза 1):** Удалено небезопасное выполнение динамического JS через `vm.runInNewContext` в `doramyclub.js`, заменено безопасным рекурсивным парсером литеральных массивов строк `parseStringArrayLiteral()`. В `ipc.js` добавлена строгая проверка отправителя (`assertSender`), валидация типов параметров IPC и whitelist публичных HTTPS-URL (`src/shared/stream-url.js`), блокирующий приватные сети, loopback и SSRF. В `main.js` включены `sandbox:true`, `setWindowOpenHandler` с дефолтным запретом новых окон, ограничение `will-navigate` и удалены опасные глобальные заголовки `ACAO: *`.
- **Надёжность и кэширование провайдеров (Фаза 2):** Унифицирован роутинг доменов через хелпер `src/shared/hostname.js` вместо ненадежных `includes()`. Реализован персист пользовательского `customUserAgent` в изолированном файле `provider_user_agents.json` в `userData`. В `base-provider.js` добавлен FIFO-семафор для ограничения одновременных headless BrowserWindow (максимум 3). Сужен CSP в `index.html`.
- **Интерфейс, A11y и стабильность плеера (Фаза 3):** Устранены дубли функции `openActorModal` и CSS-селекторов. Добавлена защита горячих клавиш в `player.js` от срабатывания внутри полей ввода (`SELECT`/`contentEditable`), а также корректная очистка слушателей при `destroy()`. Существенно улучшена доступность (`a11y`): `role="dialog"`, `aria-modal`, поддержка `Esc`, управление вкладками через `tablist`/`aria-selected`, поддержка `:focus-visible`, `prefers-reduced-motion` и адаптивные `@media` стили под узкие окна. `hls.min.js` подключен с `defer`.
- **Гигиена, CI/CD и Аудит (Фаза 4):** Добавлен шаг `npm audit --omit=dev` в `ci.yml`. Удалены временные и мусорные файлы (`pnpm-lock.yaml`, `sample_page.html`, `engine.js`, `scratch_*.js`). Обновлена версия в `package.json` до `1.13.0` и актуализирован бейдж в `README.md`.

## Версия 1.12.4 (Исправления и стабилизация стабильных релизов)
- **Технические обновления:** Синхронизация версий зависимостей, улучшение стабильности сборки `electron-builder` и устранение регрессий в работе провайдеров.

## Версия 1.5.0
- **Мультипровайдерная система каталогов:** Архитектура приложения переведена на модульную систему источников (провайдеров) в папке `src/providers/`. Теперь приложение способно работать сразу с несколькими онлайн-кинотеатрами и сайтами сериалов со своими каталогами и потоками.
- **Подключение Seasonvar.ru:** Добавлен провайдер [seasonvar.js](src/providers/seasonvar.js) с поддержкой каталога свежих релизов, автопоиска сериалов через autocomplete API, парсинга страниц сезонов и серий, а также декодирования зашифрованных видеопотоков плеера Playerjs/Seasonvar.
- **Вынос DoramaLand в отдельный провайдер:** Логика DoramaLand вынесена в изолированный модуль [doramaland.js](src/providers/doramaland.js).
- **Менеджер провайдеров:** Реализован централизованный диспетчер [src/providers/index.js](src/providers/index.js) для удобной регистрации, переключения и маршрутизации запросов к активному источнику.
- **Интерфейс переключения источников:** В шапку приложения добавлен выпадающий селектор источников: **DoramaLand (Дорамы)** / **Seasonvar (Сериалы)**. При смене источника приложение мгновенно перезагружает каталог, переключает контекст поиска и сохраняет выбор пользователя в `localStorage`.

## Версия 1.4.9 (Список дорам с выбранным актером при клике)
- **Интерактив по клику на актера:** Реализован переход и вывод списка всех дорам с участием выбранного актера. При клике на карточку актера в блоке «В главных ролях» на внутренней странице дорамы загружается и отображается отфильтрованный каталог сериалов с этим актером.
- **Новый API-эндпоинт и метод моста:** Добавлен хендлер `fetch-actor-dramas` в [main.js](main.js) и метод `fetchActorDramas` в [preload.js](preload.js).

## Версия 1.4.8 (Перенос блока похожих дорам под видеоплеер)
- **Улучшение верстки внутренней страницы:** Блок «Похожие дорамы» перемещен из верхней части под видеоплеер и оформлен в виде аккуратной сетки карточек (`grid-template-columns: repeat(auto-fill, minmax(180px, 1fr))`), устраняя растягивание на всю ширину экрана.

## Версия 1.4.7 (Добавление актеров и похожих дорам на внутреннюю страницу)
- **Блок актеров:** На внутреннюю страницу дорамы добавлено динамическое извлечение и отображение актеров («В главных ролях») через официальный API слайдера актеров (`/api/v2/actors/{id}/slider`).
- **Блок похожих дорам:** Реализован блок релевантных и похожих дорам («Похожие дорамы») на основе разметки сайта с удобным доступом к просмотру.
- **Интерфейс:** Обновлены [index.html](index.html), [main.js](main.js) и контроллер [app.js](src/renderer/js/app.js) для полноценного отображения новых секций.

## Версия 1.4.6 (Исправление отображения «Избранного» и восстановление работы поиска)
- **Изоляция «Избранного» и «Истории» от фонового скролла:** Добавлена функция `stopInfiniteScroll()`, которая корректно отписывает обработчики скролла и очищает фоновый интервал таймера при переключении на вкладки «Избранное» и «История», а также при поиске. Теперь при нахождении в Избранном чужие фильмы из каталога больше не подгружаются.
- **Полноценный рабочий поиск:** Реализован специализированный скрапер `searchDramasWeb` в [main.js](main.js), который парсит реальную поисковую HTML-выдачу сайта (`/search?q=...` с элементами `.search-item`). Поиск теперь мгновенно находит релевантные дорамы как по русским, так и по английским/оригинальным названиям.
- **Интерактивная иконка поиска:** Иконка лупы в поисковой строке сделана интерактивной кнопкой с возможностью запуска поиска по клику мыши (в дополнение к клавише Enter).

## Версия 1.4.5 (Удаление кнопки «Загрузить еще»)
- **Очистка интерфейса:** Удалена кнопка «Загрузить еще дорамы ⬇», подгрузка следующих порций каталога теперь работает полностью автоматически через плавный бесконечный скролл (infinite scroll).

## Версия 1.4.4 (Устранение дубликатов и стабильный список во вкладке Новинки)
- **Уникальные дорамы в Новинках:** Скрапер эндпоинта эпизодов (`/api/v2/html/episodes`) теперь группирует элементы по уникальным названиям дорам, исключая многократные повторения одной и той же дорамы для разных серий и обеспечивая стабильный и уникальный список релизов.

## Версия 1.4.3 (Подключение API эпизодов для Новинок)
- **Возврат эндпоинта Новинок:** Вкладка «Новинки» снова использует официальный API эпизодов (`/api/v2/html/episodes?page=N`) с поддержкой динамического бесконечного скролла.

## Версия 1.4.2 (Стабильный порядок во вкладке Новинки)
- **Фиксация порядка элементов:** Для вкладки «Новинки» вместо случайно перемешивающегося endpoint эпизодов задействован стабильный и упорядоченный список новых релизов (`/all-new-dramas`), обеспечивающий постоянство списка при повторных открытях.

## Версия 1.4.1 (Возврат исходного вывода для Все дорамы и сохранение API Новинок)
- **Разделение логики каталогов:** Вкладка «Все дорамы» возвращена к исходному JSON API (`/api/v2/html/serials`), а вкладка «Новинки» использует официальный эндпоинт серий и эпизодов (`/api/v2/html/episodes?page=N`).

## Версия 1.4.0 (Динамическая подгрузка для вкладки Новинки через /api/v2/html/episodes)
- **API Новинок:** Вкладка «Новинки» переведена на официальный эндпоинт серий и эпизодов (`/api/v2/html/episodes?page=N`) с поддержкой пагинации и бесконечной прокрутки.

## Версия 1.3.6 (Исправление передачи параметра page через contextBridge / preload)
- **Исправление API-моста:** В [preload.js](preload.js) добавлен аргумент `page` в метод `fetchCatalog`, теперь кнопка «Загрузить еще» и бесконечный скролл успешно передают номер страницы в main процесс и подгружают следующие порции.

## Версия 1.3.5 (Добавление кнопки «Загрузить еще дорамы»)
- **Надежная подгрузка каталога:** В дополнение к автоматическому бесконечному скроллу и интервальному таймеру внизу каталога добавлена красивая кнопка «Загрузить еще дорамы ⬇», позволяющая в один клик подгружать следующие порции из 3500+ сериалов базы данных.

## Версия 1.3.4 (Интервальный проверщик скролла для Electron)
- **Надежная подгрузка:** Добавлен фоновый таймер (`setInterval` на 500мс), проверяющий позицию прокрутки и автоматически запрашивающий следующие порции из JSON API при приближении к низу страницы, обходя любые особенности рендеринга scroll-событий в Electron.

## Версия 1.3.3 (Двойной слушатель скролла для надежности)
- **Улучшение подписки на событие прокрутки:** Добавлен слушатель `scroll` как на `window`, так и на `document` для гарантии срабатывания бесконечного скролла независимо от того, какой элемент контейнера обрабатывает прокрутку в Electron.

## Версия 1.3.2 (Оптимизация порога срабатывания подгрузки)
- **Улучшенный порог прокрутки:** Порог срабатывания бесконечного скролла уменьшен до 200px от низа страницы, добавлено логирование страниц для бесперебойной загрузки всего каталога (3500+ дорам).

## Версия 1.3.1 (Исправление срабатывания бесконечного скролла)
- **Точный расчет скролла:** Обновлена логика вычисления позиции прокрутки в `src/renderer/js/app.js` с учетом `documentElement.scrollHeight` и `window.scrollY`, гарантирующая стабильную подгрузку новых дорам при прокрутке вниз.

## Версия 1.3.0 (Переход на официальный JSON API с limit и offset)
- **Официальный API:** Каталог дорам переведен на быстрый и стабильный JSON API (`/api/v2/html/serials?limit=20&offset=N`), что обеспечивает идеальную пагинацию и бесшовную бесконечную прокрутку без парсинга HTML-страниц.

## Версия 1.2.2 (Возврат источника /dramas-online для Все дорамы)
- **Восстановление исходной страницы:** Для вкладки «Все дорамы» возвращен первоначальный адрес [https://v30.doramaland.plus/dramas-online](https://v30.doramaland.plus/dramas-online) с поддержкой динамической подгрузки.

## Версия 1.2.1 (Расширение выдачи главного каталога)
- **Полный каталог дорам:** Категория «Все дорамы» переведена на источник `/all-new-dramas`, что позволяет отображать сотни актуальных дорам вместо ограниченного набора из 18–20 элементов.
- **Бесконечная прокрутка:** Сохранена динамическая подгрузка при прокрутке.

## Версия 1.2.0 (Динамическая подгрузка дорам при прокрутке / Infinite Scrolling)
- **Бесконечная прокрутка каталога:** Реализована динамическая подгрузка новых страниц с дорамами при прокрутке страницы вниз (аналогично сайту `v30.doramaland.plus`), избавляющая от лимита в 18 или 100 элементов и обеспечивающая плавный бесконечный скролл.
- **Оптимизация бэкенда и рендерера:** Добавлена поддержка параметра `page` в IPC хендлере `fetch-catalog` и скрапере `scrapeList` в [main.js](main.js).

## Версия 1.1.0 (Полная модернизация, оптимизация и расширение функционала)

### 🚀 Архитектурные изменения и оптимизация
- **Единый модуль извлечения потоков (`extractor.js`):** Реализован устойчивый класс `DoramaStreamExtractor` с поддержкой таймаутов (`AbortController`), fallback-паттернов для iframe плееров и прямых m3u8 ссылок.
- **Интеграция In-Memory Кэширования:** Добавлен TTL-кэш (5 минут) в [main.js](main.js) для мгновенного отклика при переходе между страницами каталога и деталями дорам.
- **Локализация зависимостей:** `hls.js` перенесён из внешнего CDN в локальный npm-пакет и подключается из `src/renderer/vendor/hls.min.js`.
- **Безопасность (CSP):** В [index.html](index.html) добавлен строгий заголовок Content Security Policy.
- **Очистка проекта:** Удалены временные скрипты отладки (`scratch_*.py`).

### 🎬 Продвинутый видеоплеер и UX
- **Возобновление воспроизведения (Resume Playback):** Автоматическое сохранение таймкода каждой просмотренной серии в `localStorage` и тост-уведомление при возобновлении.
- **История просмотров:** Добавлен новый раздел «🕒 История» с визуальными прогресс-барами просмотренных дорам.
- **Выбор качества:** Динамическое переключение уровней качества (Авто / 1080p / 720p / 480p) через API `hls.js`.
- **Горячие клавиши плеера:**
  - `Space` — Пауза / Воспроизведение
  - `←` / `→` — Перемотка назад/вперед на 10 секунд
  - `↑` / `↓` — Регулировка громкости
  - `F` — Полноэкранный режим
  - `M` — Отключение звука (Mute)
  - `N` / `P` — Следующая / Предыдущая серия
- **Удобная навигация:** Кнопки быстрой смены серий прямо над плеером.

### 🎨 Редизайн интерфейса (Modern Glassmorphism UI)
- Современная темная тема с градиентами, эффектом матового стекла (`backdrop-filter: blur`) и объемными тени.
- Шрифт Plus Jakarta Sans.
- Адаптивная сетка карточек с анимацией увеличения постера и кнопкой быстрого старта.

---

## Версия 1.0.0
- Базовая реализация Electron-приложения, скрапинг каталога и серий с `v30.doramaland.plus`, интеграция HTML5/HLS плеера.

</details>
