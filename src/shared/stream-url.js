// Валидация URL видеопотоков для IPC (fetch-stream / start-mp4-proxy):
// только публичные https URL — без embedded credentials и без
// localhost/private/link-local/reserved адресов (защита от SSRF через renderer).
// DNS-резолвинг здесь не делается: проверяются только хосты из самого URL.

function parseIpv4(host) {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const octets = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    octets.push(n);
  }
  return octets;
}

function isPublicIpv4([a, b]) {
  if (a === 0 || a === 10 || a === 127) return false; // this-host, private, loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return false; // link-local
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && b === 0) return false; // 192.0.0.0/24 (incl. 192.0.0.170/171 NAT64)
  if (a === 192 && b === 168) return false; // private
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking 198.18.0.0/15
  if (a >= 224) return false; // multicast + reserved
  return true;
}

// Расширяет IPv6 (с учётом :: и embedded IPv4 «::ffff:127.0.0.1») в 8 групп по 16 бит.
function parseIpv6(host) {
  let h = host.toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  const lastColon = h.lastIndexOf(':');
  if (lastColon > 0 && h.slice(lastColon + 1).includes('.')) {
    const v4 = parseIpv4(h.slice(lastColon + 1));
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    h = `${h.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = h.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && left.length !== 8) return null;
  if (halves.length === 2 && left.length + right.length > 7) return null;
  const missing = 8 - left.length - right.length;
  const groups = [...left, ...Array(missing).fill('0'), ...right].map((g) => parseInt(g, 16));
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff)) return null;
  return groups;
}

function isPublicIpv6(g) {
  if (g.every((x) => x === 0)) return false; // :: unspecified
  if (g[7] === 1 && g.slice(0, 7).every((x) => x === 0)) return false; // ::1 loopback
  if ((g[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((g[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 unique-local
  if ((g[0] & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // 2001:db8::/32 documentation
  if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return false; // 100::/64 discard
  // IPv4-mapped ::ffff:a.b.c.d и NAT64 64:ff9b::/96: публичность решают последние 32 бита
  const mapped = g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff;
  const nat64 = g[0] === 0x0064 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0);
  if (mapped || nat64) return isPublicIpv4([g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff]);
  return true;
}

const PRIVATE_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.corp'];

function isPublicHostname(hostname) {
  if (typeof hostname !== 'string' || !hostname) return false;
  let host = hostname.toLowerCase();
  if (host.startsWith('[')) {
    const groups = parseIpv6(host);
    return groups ? isPublicIpv6(groups) : false;
  }
  if (host.endsWith('.')) host = host.slice(0, -1);
  if (!host || host === 'localhost') return false;
  if (PRIVATE_SUFFIXES.some((s) => host.endsWith(s))) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const v4 = parseIpv4(host);
    return v4 ? isPublicIpv4(v4) : false;
  }
  if (/^[\d.]+$/.test(host)) return false; // непонятная числовая форма — не рискуем
  if (!host.includes('.')) return false; // single-label (intranet) хосты не публичны
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host);
}

/** Публичный https URL без embedded credentials. Не-строка/мусор — false. */
function isPublicHttpsUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  let url;
  try {
    url = new URL(value.trim());
  } catch (e) {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  return isPublicHostname(url.hostname);
}

module.exports = { isPublicHttpsUrl, isPublicHostname, parseIpv4, parseIpv6, isPublicIpv4, isPublicIpv6 };
