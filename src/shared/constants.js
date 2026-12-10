// Общие константы: единый User-Agent для всего приложения (main, провайдеры, прокси, extractor).
// Разнобой версий Chrome сам по себе является сигналом детекту Cloudflare/CDN,
// поэтому UA и Sec-CH-UA берутся только отсюда.

const CHROME_MAJOR = 158;

const USER_AGENT = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`;

/** Sec-CH-UA, согласованный с версией Chrome в USER_AGENT. */
function secChUaFor(ua) {
  const match = String(ua || '').match(/Chrome\/(\d+)/);
  const major = match ? match[1] : String(CHROME_MAJOR);
  return `"Chromium";v="${major}", "Google Chrome";v="${major}", "Not_A Brand";v="24"`;
}

const SEC_CH_UA = secChUaFor(USER_AGENT);

const FALLBACK_POSTER = 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80';

module.exports = {
  CHROME_MAJOR,
  USER_AGENT,
  SEC_CH_UA,
  secChUaFor,
  FALLBACK_POSTER,
};
