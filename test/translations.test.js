'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const { pageVersions } = require('../scripts/translations');

const zh = { path: '2026-11/Aquarium/', lang: 'zh-Hant', translation: '/Works/Aquarium_JP' };
const ja = { path: 'Works/Aquarium_JP.html', lang: 'ja', translation: '/2026-11/Aquarium' };
const pages = [{ path: 'About/index.html', lang: 'en' }, ja, zh];
const PARTIAL = path.join(__dirname, '../layout/partial/page_langs.ejs');
const render = (page) => ejs.render(fs.readFileSync(PARTIAL, 'utf8'), {
  page, page_versions: (p) => pageVersions(p, pages), url_for: (p) => '/' + p.replace(/\.html$/, ''),
}).replace(/\s+/g, ' ').trim();

test('both versions list the same two, Chinese first', () => {
  const list = (page) => pageVersions(page, pages).map((v) => [v.label, v.lang, v.path, v.current]);
  assert.deepEqual(list(zh), [['中', 'zh-Hant', zh.path, true], ['日', 'ja', ja.path, false]]);
  assert.deepEqual(list(ja), [['中', 'zh-Hant', zh.path, false], ['日', 'ja', ja.path, true]]);
});

test('no list without a translation, or when its path leads nowhere', () => {
  assert.deepEqual(pageVersions(pages[0], pages), []);
  const warnings = [];
  assert.deepEqual(pageVersions({ ...zh, source: 'a.md', translation: '/Nowhere' }, pages, (m) => warnings.push(m)), []);
  assert.match(warnings[0], /a\.md.*\/Nowhere/);
});

test('the switch: the current language is plain text, the other one a link', () => {
  assert.equal(render(zh), '<nav class="page-langs text-center" aria-label="Language"> ' +
    '<span class="page-langs__current" aria-current="page">中</span> / ' +
    '<a href="/Works/Aquarium_JP" hreflang="ja" lang="ja" aria-label="日本語">日</a> </nav>');
  assert.match(render(ja), /<a href="\/2026-11\/Aquarium\/" hreflang="zh-Hant" lang="zh-Hant" aria-label="中文">中<\/a> \/ <span/);
  assert.equal(render(pages[0]), '');
});
