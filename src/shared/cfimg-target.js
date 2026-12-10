// Allowlist для целей cfimg:// — главный процесс не должен открывать произвольные URL
// из query-параметра ?url= (прокси изображений снаружи).

const CFIMG_ALLOWED_HOSTS = ['doramy.club', 'kinogo.ec'];

function isAllowedImageTarget(targetUrl) {
  try {
    const u = new URL(targetUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return CFIMG_ALLOWED_HOSTS.some((allowed) => host === allowed || host.endsWith('.' + allowed));
  } catch (e) {
    return false;
  }
}

module.exports = {
  CFIMG_ALLOWED_HOSTS,
  isAllowedImageTarget,
};
