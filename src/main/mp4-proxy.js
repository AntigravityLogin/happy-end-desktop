// Локальный многопоточный HTTP Range-прокси для ускорения загрузки прямых видеофайлов (MP4 и др.)
// Поддерживает потоковый режим (6 потоков с опережающей предзагрузкой) и режим предзагрузки серии (5x/10x/20x/50x)

const http = require('http');
const crypto = require('crypto');
const { USER_AGENT } = require('../shared/constants');
// fetch — глобальный (Node 22+ / Electron), без node-fetch

const CHUNK_SIZE = 512 * 1024; // 512 КБ на чанк для оптимального баланса параллелизма и оверхеда
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RETRIES = 3;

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
    const maxConcurrency = Math.max(1, concurrency || 6);
    const maxCacheChunks = fullSeriesMode ? totalChunks + 10 : 32;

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
      completedChunks: 0,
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
      completed: session.completedChunks,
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

  ensureChunk(session, chunkIndex) {
    if (session.aborted) {
      return Promise.reject(new Error('Session aborted'));
    }
    if (session.chunks.has(chunkIndex)) {
      return Promise.resolve(session.chunks.get(chunkIndex));
    }
    if (session.inFlight.has(chunkIndex)) {
      return session.inFlight.get(chunkIndex);
    }

    // Если нужного чанка нет в кэше — ставим его в начало очереди с высоким приоритетом
    const existingPos = session.queue.indexOf(chunkIndex);
    if (existingPos > 0) {
      session.queue.splice(existingPos, 1);
      session.queue.unshift(chunkIndex);
    } else if (existingPos === -1) {
      session.queue.unshift(chunkIndex);
    }

    const promise = new Promise((resolve, reject) => {
      const waitKey = chunkIndex;
      const check = () => {
        if (session.aborted) return reject(new Error('Session aborted'));
        if (session.chunks.has(waitKey)) return resolve(session.chunks.get(waitKey));
        if (session.inFlight.has(waitKey)) {
          return session.inFlight.get(waitKey).then(resolve).catch(reject);
        }
        setTimeout(check, 20);
      };
      this.pumpQueue(session);
      check();
    });

    return promise;
  }

  pumpQueue(session) {
    while (!session.aborted && session.activeCount < session.maxConcurrency && session.queue.length > 0) {
      const chunkIndex = session.queue.shift();
      if (chunkIndex === undefined || session.chunks.has(chunkIndex) || session.inFlight.has(chunkIndex)) {
        continue;
      }

      const start = chunkIndex * CHUNK_SIZE;
      const end = Math.min(session.contentLength - 1, start + CHUNK_SIZE - 1);
      if (start > end) continue;

      session.activeCount++;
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
          const buf = Buffer.from(arrayBuf);
          if (!session.aborted) {
            if (!session.fullSeriesMode && session.chunks.size >= session.maxCacheChunks) {
              const oldestKey = session.chunks.keys().next().value;
              if (oldestKey !== undefined) session.chunks.delete(oldestKey);
            }
            const isNew = !session.chunks.has(chunkIndex);
            session.chunks.set(chunkIndex, buf);
            if (isNew) {
              session.completedChunks++;
            }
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
              session.completedChunks++;
              throw err;
            }
          }
          return null;
        })
        .finally(() => {
          clearTimeout(timer);
          session.controllers.delete(ctrl);
          session.inFlight.delete(chunkIndex);
          session.activeCount--;
          this.pumpQueue(session);
        });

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
        start = rangeMatch[1] ? parseInt(rangeMatch[1], 10) : 0;
        end = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : total - 1;
        if (start >= total || end >= total || start > end) {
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

    for (let idx = firstChunk; idx <= lastChunk; idx++) {
      if (clientClosed || session.aborted || res.destroyed || res.writableEnded) break;

      let chunkBuf;
      try {
        chunkBuf = await this.ensureChunk(session, idx);
      } catch (e) {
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

    if (!res.writableEnded) {
      res.end();
    }
  }
}

module.exports = new Mp4ProxyServer();
