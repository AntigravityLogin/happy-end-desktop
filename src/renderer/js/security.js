// Безопасные хелперы для вставки пользовательских данных во HTML.
// Все данные, приходящие с внешних сайтов (title, description, name, role,
// ошибка API и т.п.), должны проходить через escapeHtml перед попаданием
// в innerHTML или в атрибуты HTML.

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}
