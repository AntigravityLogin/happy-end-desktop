// Локальный многопоточный HTTP Range-прокси для ускорения загрузки прямых видеофайлов (MP4 и др.)
// Поддерживает потоковый режим (6 потоков с опережающей предзагрузкой) и режим предзагрузки серии (5x/10x/20x/50x)

const http = require('http');
const crypto = require('crypto');
const { USER_AGENT } = require('../shared/constants');
// fetch — глобальный (Node 22+ / Electron), без node-fetch

const CHUNK_SIZE = 512 * 1024; // 512 КБ на чанк для оптимального баланса параллелизма и оверхеда
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RETRIES = 3;
const MAX_CONCURRENCY = 32;
const MAX_RAM_CACHE_BYTES = 256 * 1024 * 1024; // 256 МБ: лимит RAM-кэша fullSeriesMode
const MAX_CACHE_CHUNKS_FULL = Math.floor(MAX_RAM_CACHE_BYTES / CHUNK_SIZE);

class Mp4ProxyServer {
  constructor() {
    this.server = null;
    this.port = 0;
    this.sessions = new Map(); // sessionId -> SessionState
    this.currentSessionId = null;
  }

  async ensureStarted() {
    if (this.server && this.port) return this.port;

    this.server = http.createServer((req, res) => {
      this.handleHttpRequest(req, res).catch((err) => {
        console.error('[Mp4Proxy] Request error:', err.message);
        if (!res.headersSent) {
          res.writeHead(500);
          res.end('Proxy error');
        } else {
          res.end();
        }
      });
    });

    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => {
        this.port = this.server.address().port;
        resolve();
      });
    });

    return this.port;
  }

  stopAllSessions() {
    for (const session of this.sessions.values()) {
      this.destroySessionState(session);
    }
    this.sessions.clear();
    this.currentSessionId = null;
  }

  destroySession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.destroySessionState(session);
    this.sessions.delete(sessionId);
    if (this.currentSessionId === sessionId) {
      this.currentSessionId = null;
    }
  }

  destroySessionState(session) {
    session.aborted = true;
    for (const ctrl of session.controllers) {
      try {
        ctrl.abort();
      } catch (e) {}
    }
    session.controllers.clear();
    session.chunks.clear();
    session.inFlight.clear();
    session.foregroundChunks.clear();
    session.foregroundActive = 0;
    session.queue = [];
  }

  async probeUrl(url) {
    const headers = {
      'User-Agent': USER_AGENT,
    };

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const res = await fetch(url, { method: 'HEAD', headers, signal: ctrl.signal });
      clearTimeout(timer);

      const contentLength = parseInt(res.headers.get('content-length') || '0', 10);
      const acceptRanges = (res.headers.get('accept-ranges') || '').toLowerCase();
      const contentType = res.headers.get('content-type') || 'video/mp4';

      if (res.ok && contentLength > 0 && acceptRanges.includes('bytes')) {
        return { contentLength, contentType, supportsRange: true };
      }
    } catch (e) {}

    // Fallback: пробный Range-запрос 0-1 на случай, если сервер не отдает Accept-Ranges в HEAD
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const res = await fetch(url, {
        method: 'GET',
        headers: { ...headers, Range: 'bytes=0-1' },
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      if (res.status === 206) {
        const contentRange = res.headers.get('content-range') || '';
        const match = contentRange.match(/\/(\d+)$/);
        const contentLength = match ? parseInt(match[1], 10) : 0;
        const contentType = res.headers.get('content-type') || 'video/mp4';
        // Глобальный fetch: body — web ReadableStream без .destroy(), отменяем чтение через cancel()
        try {
          res.body?.cancel()?.catch(() => {});
        } catch (e) {}
        if (contentLength > 0) {
          return { contentLength, contentType, supportsRange: true };
        }
      }
    } catch (e) {}

    return { contentLength: 0, contentType: 'video/mp4', supportsRange: false };
  }

  async createSession(streamUrl, concurrency, fullSeriesMode) {
    await this.ensureStarted();
    // Очищаем предыдущую сессию, чтобы не копить память при переключении серий
    this.stopAllSessions();

    const meta = await this.probeUrl(streamUrl);
    if (!meta.supportsRange || !meta.contentLength) {
      return { supported: false, proxyUrl: streamUrl };
    }

    const sessionId = crypto.randomBytes(8).toString('hex');
    const totalChunks = Math.ceil(meta.contentLength / CHUNK_SIZE);
    const maxConcurrency = Math.min(MAX_CONCURRENCY, Math.max(1, Math.floor(concurrency) || 6));
    const maxCacheChunks = fullSeriesMode ? Math.min(totalChunks + 10, MAX_CACHE_CHUNKS_FULL) : 32;

    const session = {
      id: sessionId,
      url: streamUrl,
      contentLength: meta.contentLength,
      contentType: meta.contentType,
      totalChunks,
      maxConcurrency,
      fullSeriesMode: Boolean(fullSeriesMode),
      maxCacheChunks,
      chunks: new Map(), // chunkIndex -> Buffer
      inFlight: new Map(), // chunkIndex -> Promise<Buffer>
      retries: new Map(), // chunkIndex -> number
      controllers: new Set(),
      queue: [],
      activeCount: 0,
      // Чанки, запрошенные браузером прямо сейчас (playhead/перемотка): им
      // pumpQueue отдаёт зарезервированный слот вместо фоновой докачки.
      foregroundChunks: new Set(),
      foregroundActive: 0,
      reserveWorkers: maxConcurrency > 1 ? 1 : 0,
      // Уникальные чанки, реально лежащие в кэше. Счётчик попыток сюда не входит:
      // раньше completedChunks инкрементился и при окончательной неудаче чанка,
      // из-за чего прогресс показывал 100% при дырах в кэше.
      completedSet: new Set(),
      aborted: false,
    };

    this.sessions.set(sessionId, session);
    this.currentSessionId = sessionId;

    if (session.fullSeriesMode) {
      // Ставим в очередь все чанки файла для фонового скачивания
      for (let i = 0; i < totalChunks; i++) {
        session.queue.push(i);
      }
      this.pumpQueue(session);
    } else {
      // В потоковом режиме (6 потоков) предзагружаем начало и конец файла (moov-атом MP4 может быть в конце)
      this.scheduleLookahead(session, 0);
      if (totalChunks > 2) {
        this.scheduleRange(session, Math.max(0, totalChunks - 2), totalChunks - 1);
      }
    }

    return {
      supported: true,
      sessionId,
      proxyUrl: `http://127.0.0.1:${this.port}/stream/${sessionId}`,
      contentLength: meta.contentLength,
      totalChunks,
    };
  }

  getProgress(sessionId) {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    return {
      completed: session.completedSet.size,
      total: session.totalChunks,
      aborted: session.aborted,
    };
  }

  scheduleRange(session, fromChunk, toChunk) {
    if (session.aborted) return;
    for (let idx = fromChunk; idx <= toChunk; idx++) {
      if (idx < 0 || idx >= session.totalChunks) continue;
      if (session.chunks.has(idx) || session.inFlight.has(idx) || session.queue.includes(idx)) continue;
      session.queue.push(idx);
    }
    this.pumpQueue(session);
  }

  scheduleLookahead(session, startChunkIndex) {
    if (session.aborted || session.fullSeriesMode) return;
    const lookahead = 12; // ~6 МБ вперёд для стабильной загрузки в 6 потоков
    for (let i = 0; i <= lookahead; i++) {
      const idx = startChunkIndex + i;
      if (idx >= session.totalChunks) break;
      if (session.chunks.has(idx) || session.inFlight.has(idx) || session.queue.includes(idx)) continue;
      session.queue.push(idx);
    }
    this.pumpQueue(session);
  }

  async ensureChunk(session, chunkIndex) {
    if (session.aborted) {
      throw new Error('Session aborted');
    }

    let failedRounds = 0;
    while (!session.aborted) {
      const cached = session.chunks.get(chunkIndex);
      if (cached) {
        session.foregroundChunks.delete(chunkIndex);
        return cached;
      }

      const flight = session.inFlight.get(chunkIndex);
      if (flight) {
        try {
          await flight;
        } catch (e) {}
        if (session.chunks.has(chunkIndex)) return session.chunks.get(chunkIndex);
        // Флайт завершился без чанка в кэше: либо попытка ещё в очереди на ретрай
        // (цикл дождётся следующего флайта), либо pump сдался после всех ретраев.
        // Раньше в этом месте промис резолвился в null и handleHttpRequest рвал
        // ответ браузеру на середине диапазона — плеер зависал, хотя «кэш 100%».
        if (!session.queue.includes(chunkIndex) && !session.inFlight.has(chunkIndex)) {
          failedRounds++;
          if (failedRounds > 3) {
            throw new Error(`Chunk ${chunkIndex} failed after retries`);
          }
          session.retries.delete(chunkIndex);
          session.foregroundChunks.add(chunkIndex);
          session.queue.unshift(chunkIndex);
          this.pumpQueue(session);
        }
        continue;
      }

      // Чанка нет в кэше и он не качается: ставим в начало очереди с высоким приоритетом
      // (перемотка в конец файла не должна ждать, пока докачаются все предыдущие чанки)
      // и помечаем foreground — pumpQueue отдаст ему зарезервированный слот.
      session.foregroundChunks.add(chunkIndex);
      const existingPos = session.queue.indexOf(chunkIndex);
      if (existingPos > 0) {
        session.queue.splice(existingPos, 1);
        session.queue.unshift(chunkIndex);
      } else if (existingPos === -1) {
        session.queue.unshift(chunkIndex);
      }
      this.pumpQueue(session);
      if (session.aborted) break;
      if (session.inFlight.has(chunkIndex)) continue;
      // Все воркеры заняты фоновой докачкой — чанк уже первый в очереди, подождём тик.
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    throw new Error('Session aborted');
  }

  pumpQueue(session) {
    while (!session.aborted && session.queue.length > 0) {
      const chunkIndex = session.queue[0];
      if (chunkIndex === undefined || session.chunks.has(chunkIndex) || session.inFlight.has(chunkIndex)) {
        session.queue.shift();
        continue;
      }
      // Foreground-чанк (запрошен браузером) может занять любой слот, фоновая
      // докачка — все, кроме зарезервированного: иначе при 50 потоках чанк
      // плейхеда ждёт освобождения воркеров и делит канал со всеми фоновыми.
      const isForeground = session.foregroundChunks.has(chunkIndex);
      const limit = isForeground ? session.maxConcurrency : session.maxConcurrency - (session.reserveWorkers || 0);
      if (session.activeCount >= limit) break;
      session.queue.shift();

      const start = chunkIndex * CHUNK_SIZE;
      const end = Math.min(session.contentLength - 1, start + CHUNK_SIZE - 1);
      if (start > end) continue;

      session.activeCount++;
      if (isForeground) session.foregroundActive++;
      const ctrl = new AbortController();
      session.controllers.add(ctrl);
      const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);

      const promise = fetch(session.url, {
        headers: {
          'User-Agent': USER_AGENT,
          Range: `bytes=${start}-${end}`,
        },
        signal: ctrl.signal,
      })
        .then(async (res) => {
          if (!res.ok && res.status !== 206) {
            throw new Error(`HTTP ${res.status}`);
          }
          const arrayBuf = await res.arrayBuffer();
          // Источник, проигнорировавший Range, вернёт тело не той длины (часто —
          // весь файл одним «чанком»): такой буфер нельзя класть в кэш под этим
          // индексом — нарезка отдачи потом будет неверной. Считаем ошибкой и
          // повторяем; если источник так и не научится Range, ensureChunk сдастся
          // и плеер откатится на прямую загрузку.
          if (arrayBuf.byteLength !== end - start + 1) {
            throw new Error(`Chunk ${chunkIndex} size mismatch: ${arrayBuf.byteLength} != ${end - start + 1}`);
          }
          const buf = Buffer.from(arrayBuf);
          if (!session.aborted) {
            // В fullSeriesMode кэш тоже ограничен (256 МБ): старейший чанк вытесняем,
            // недостающие докачиваются повторно по запросу (ensureChunk).
            if (session.chunks.size >= session.maxCacheChunks && !session.chunks.has(chunkIndex)) {
              const oldestKey = session.chunks.keys().next().value;
              if (oldestKey !== undefined) session.chunks.delete(oldestKey);
            }
            session.chunks.set(chunkIndex, buf);
            session.completedSet.add(chunkIndex);
          }
          return buf;
        })
        .catch((err) => {
          if (!session.aborted) {
            const attempts = (session.retries.get(chunkIndex) || 0) + 1;
            session.retries.set(chunkIndex, attempts);
            if (attempts <= MAX_RETRIES) {
              session.queue.push(chunkIndex);
            } else {
              // Не засчитываем чанк как скачанный (прогресс 100% при дыре в кэше — ложь).
              // Сбрасываем счётчик попыток, чтобы ensureChunk при последующем запросе
              // этого чанка мог докачать его свежим кругом.
              session.retries.delete(chunkIndex);
              throw err;
            }
          }
          return null;
        })
        .finally(() => {
          clearTimeout(timer);
          session.controllers.delete(ctrl);
          session.inFlight.delete(chunkIndex);
          session.activeCount = Math.max(0, session.activeCount - 1);
          if (isForeground) {
            session.foregroundChunks.delete(chunkIndex);
            session.foregroundActive = Math.max(0, session.foregroundActive - 1);
          }
          this.pumpQueue(session);
        });

      // Фоновая докачка может упасть, когда чанк никто не ждёт: без обработчика
      // отклонённый промис превращается в unhandledRejection в главном процессе.
      // Ожидающие ensureChunk всё равно получат rejection через await исходного промиса.
      promise.catch(() => {});
      session.inFlight.set(chunkIndex, promise);
    }
  }

  async handleHttpRequest(req, res) {
    const match = (req.url || '').match(/^\/stream\/([a-f0-9]+)/);
    if (!match) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const session = this.sessions.get(match[1]);
    if (!session || session.aborted) {
      res.writeHead(404);
      res.end('Session expired');
      return;
    }

    const total = session.contentLength;
    const rangeHeader = req.headers.range;

    let start = 0;
    let end = total - 1;
    let statusCode = 200;

    if (rangeHeader) {
      const rangeMatch = rangeHeader.match(/bytes=(\d*)-(\d*)/);
      if (rangeMatch) {
        if (!rangeMatch[1] && rangeMatch[2]) {
          // Суффиксный диапазон bytes=-N: последние N байт (probe moov в хвосте
          // файла). Раньше трактовался как 0-N и отдавал начало вместо хвоста.
          const suffixLen = parseInt(rangeMatch[2], 10);
          end = total - 1;
          start = Math.max(0, total - suffixLen);
        } else {
          start = rangeMatch[1] ? parseInt(rangeMatch[1], 10) : 0;
          end = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : total - 1;
        }
        // End за пределами файла клампим, а не 416: так требует RFC 9110, и ряд
        // медиаклиентов именно так запрашивает хвост («bytes=<start>-» с большим end).
        end = Math.min(end, total - 1);
        if (start >= total || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        statusCode = 206;
      }
    }

    const length = end - start + 1;
    const headers = {
      'Content-Type': session.contentType || 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Content-Length': length,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    };
    if (statusCode === 206) {
      headers['Content-Range'] = `bytes ${start}-${end}/${total}`;
    }

    res.writeHead(statusCode, headers);

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    const firstChunk = Math.floor(start / CHUNK_SIZE);
    const lastChunk = Math.floor(end / CHUNK_SIZE);
    this.scheduleLookahead(session, firstChunk);

    let streamError = null;
    for (let idx = firstChunk; idx <= lastChunk; idx++) {
      if (clientClosed || session.aborted || res.destroyed || res.writableEnded) break;

      let chunkBuf;
      try {
        chunkBuf = await this.ensureChunk(session, idx);
      } catch (e) {
        streamError = e;
        break;
      }
      if (!chunkBuf || clientClosed || session.aborted || res.destroyed || res.writableEnded) break;

      const chunkGlobalStart = idx * CHUNK_SIZE;
      const sliceStart = Math.max(0, start - chunkGlobalStart);
      const sliceEnd = Math.min(chunkBuf.length, end - chunkGlobalStart + 1);

      if (sliceEnd > sliceStart) {
        const slice = chunkBuf.subarray(sliceStart, sliceEnd);
        const ok = res.write(slice);
        if (!ok) {
          await new Promise((resolve) => {
            const onDone = () => {
              res.off('drain', onDone);
              res.off('close', onDone);
              req.off('close', onDone);
              resolve();
            };
            res.once('drain', onDone);
            res.once('close', onDone);
            req.once('close', onDone);
          });
        }
      }

      if (!session.fullSeriesMode) {
        this.scheduleLookahead(session, idx + 1);
      }
    }

    if (streamError && !res.destroyed && !res.writableEnded) {
      // Не закрываем ответ «успешно», а обрываем сокет: короткий ответ при обещанном
      // Content-Length браузер воспринимает как EOF, а обрыв — как сетевую ошибку
      // с повторным Range-запросом (после которого ensureChunk докачает чанк).
      res.destroy(streamError);
    } else if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  }
}

module.exports = new Mp4ProxyServer();
