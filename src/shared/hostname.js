// Проверка URL по hostname (не по подстроке): подстрока в query/path
// («evil.com/?doramy.club») не должна получать чужие заголовки/куки/роутинг.
// Паттерн — как BaseProvider.matchesUrl: точное совпадение или поддомен.

function hostnameOf(url) {
  if (typeof url !== 'string' || !url) return '';
  try {
    return new URL(url).hostname.toLowerCase();
  } catch (_) {
    return '';
  }
}

/** hostname равен allowedHost или является его поддоменом. */
function hostMatches(urlOrHostname, allowedHost) {
  if (!allowedHost) return false;
  const host = String(urlOrHostname || '').includes('://')
    ? hostnameOf(urlOrHostname)
    : String(urlOrHostname || '').toLowerCase();
  if (!host) return false;
  const allowed = String(allowedHost).toLowerCase();
  return host === allowed || host.endsWith(`.${allowed}`);
}

/** Подходит ли URL хотя бы одному из allowlist-хостов. */
function urlMatchesHosts(url, allowedHosts) {
  return (allowedHosts || []).some((allowed) => hostMatches(url, allowed));
}

module.exports = { hostnameOf, hostMatches, urlMatchesHosts };
