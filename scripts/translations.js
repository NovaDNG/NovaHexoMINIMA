'use strict';

const { normalizeRoute } = require('./route-helpers');

// Front matter `translation: /path/of/the/other/version`, on both of them.
// In the order of the switch below the title (page_langs.ejs)
const LANGS = [
  { code: 'zh', label: '中', name: '中文' },
  { code: 'ja', label: '日', name: '日本語' },
];

function pageVersions(page, pages, warn = () => {}) {
  if (!page.translation) return [];
  const route = normalizeRoute(page.translation);
  const other = pages.find((p) => normalizeRoute(p.path) === route);
  if (!other) {
    warn(`${page.source}: no page at translation: ${page.translation}`);
    return [];
  }
  return LANGS.flatMap(({ code, label, name }) => [page, other]
    .filter((p) => String(p.lang).split('-')[0] === code)
    .map((p) => ({ label, name, lang: p.lang, path: p.path, current: p === page })));
}

module.exports = { pageVersions };

if (typeof hexo !== 'undefined') {
  hexo.extend.helper.register('page_versions', function (page) {
    if (!page.translation) return [];
    const pages = [...this.site.posts.toArray(), ...this.site.pages.toArray()];
    return pageVersions(page, pages, (message) => hexo.log.warn(message));
  });
}
