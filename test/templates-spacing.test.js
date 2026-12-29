'use strict';
// Template-level spacing checks (margin & spacing harmonization plan, Phase 3).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const { splitColumns, pairLastItems } = require('../scripts/columns.js');

const LAYOUT = path.join(__dirname, '..', 'layout');
const src = (p) => fs.readFileSync(path.join(LAYOUT, p), 'utf8');
const render = (p, locals) => ejs.render(src(p), { partial: () => '', ...locals }, { filename: path.join(LAYOUT, p) });

// ── horizoncolumns.ejs ──────────────────────────────────────────────
const hcol = (content) => render('horizoncolumns.ejs', { page: { title: 'T', content }, split_columns: splitColumns, pair_last_items: pairLastItems });

test('horizoncolumns: an *** between two sections makes no empty spacer column', () => {
  const html = hcol('<p>intro</p><h3>A</h3><p>a</p>\n<hr>\n<h3>B</h3><p>b</p>');
  assert.doesNotMatch(html, /<div class="hcol-body[^"]*">\s*<\/div>/, 'no empty column body');
  assert.equal((html.match(/class="hcol-group[ "]/g) || []).length, 2, 'two columns: A and B');
});

test('horizoncolumns: the dropped *** still rules the next section in portrait', () => {
  const html = hcol('<h3>A</h3><p>a</p>\n<hr>\n<h3>B</h3><p>b</p>');
  assert.match(html, /<div class="hcol-group hcol-group--ruled">\s*<h2 class="hcol-label">B<\/h2>/);
});

test('horizoncolumns: an *** followed by content is still a bare column', () => {
  const html = hcol('<h3>A</h3><p>a</p>\n<hr>\n<p>loose</p>');
  assert.match(html, /<div class="hcol-group hcol-group--bare">\s*<div class="hcol-body">\s*<p>loose<\/p>/);
  assert.doesNotMatch(html, /hcol-group--ruled/);
});

test('horizoncolumns: empty *** columns inside ARCHIVE are dropped too', () => {
  const html = hcol('<h3>A</h3><p>a</p><details><summary>ARCHIVE</summary><h3>Old</h3><p>o</p>\n<hr>\n<h3>Older</h3><p>p</p></details>');
  assert.doesNotMatch(html, /<div class="hcol-body[^"]*">\s*<\/div>/);
  assert.match(html, /hcol-group hcol-group--ruled hcol-group--archived">\s*<h2 class="hcol-label">Older/);
});

test('horizoncolumns: the last two items of a column are boxed together, so none wraps into a column alone', () => {
  const li = (n) => Array.from({ length: n }, (_, i) => `<li>${i + 1}</li>`).join('');
  const pair = (html) => `<ul class="hcol-last-pair">${html}</ul>`;
  assert.equal(pairLastItems(`<p>x</p><ul>${li(4)}</ul>\n`), `<p>x</p><ul>${li(2)}</ul>${pair('<li>3</li><li>4</li>')}`);
  assert.equal(pairLastItems(`<p>x</p><ul>${li(2)}</ul>`), `<p>x</p>${pair(li(2))}`);
  assert.equal(pairLastItems('<p>a</p><p>b</p>\n<p>c</p>'), '<p>a</p><div class="hcol-last-pair"><p>b</p>\n<p>c</p></div>');
  for (const same of [`<ul>${li(2)}</ul>`, '<ul><li>1</li></ul>', '<p>a</p><p>b</p>', '<p>a</p><iframe></iframe>', '<p>a</p><div></div><p>b</p>',
    '<p>a</p><p>b</p><p>c</p>\n<!-- c may stand alone -->',
    '<ul><li>1</li><li>2</li><li>3<ul><li>x</li></ul></li></ul>', '']) assert.equal(pairLastItems(same), same);
  assert.match(hcol('<h3>A</h3><p>a</p><p>b</p><p>c</p>'), /<div class="hcol-last-pair"><p>b<\/p><p>c<\/p><\/div>/);
  const wide = render('horizoncolumns.ejs', { page: { title: 'T', content: '<h3>A</h3><p>a</p><p>b</p><p>c</p>', wide_columns: true }, split_columns: splitColumns, pair_last_items: pairLastItems });
  assert.doesNotMatch(wide, /hcol-last-pair/, 'wide columns do not wrap');
});

test('column titles: the left padding is computed from the same size and gap as the title', () => {
  const css = (f) => fs.readFileSync(path.join(__dirname, '../source/css', f), 'utf8');
  for (const [file, name, label] of [['horizoncolumns.css', 'hcol', '.hcol-label'], ['custom.css', 'archive', '.archive-year-label']]) {
    const src = css(file);
    assert.ok(src.includes(`padding-left: max(32px, calc(50vw - 352px - var(--${name}-title-size) - var(--${name}-title-gap)))`), file);
    assert.match(src, new RegExp(`\\${label} \\{[^}]*font-size: var\\(--${name}-title-size\\)`), label);
  }
  assert.match(css('yoishigure.css'), /yoi-sorted-item \{\s*margin-left: calc\(-1 \* var\(--archive-title-size\) - var\(--archive-title-gap\)\)/);
});

// ── pagination.ejs ──────────────────────────────────────────────────
const pager = (page) => render('partial/pagination.ejs', { page, url_for: (p) => `/${p}` });

test('pagination: nothing renders for a single page', () => {
  assert.equal(pager({ total: 1 }).trim(), '');
  assert.equal(pager({ total: 0 }).trim(), '');
});

test('pagination: items are spaced by flex gap, not a .mr margin', () => {
  const html = pager({ total: 3, prev: 1, prev_link: 'p1', next: 3, next_link: 'p3' });
  assert.match(html, /<nav class="pagination-bar"/);
  assert.doesNotMatch(html, /class="mr"|class=""/);
});

// ── tag.ejs ─────────────────────────────────────────────────────────
test('tag page: one two-track row per post, no Skeleton 3+9 (118%) wrap', () => {
  const posts = [{ path: 'a/', title: 'A', date: 'd' }, { path: 'b/', title: '', date: 'd' }];
  const html = render('tag.ejs', {
    page: { tag: 'x', posts: { each: (fn) => posts.forEach(fn) } },
    url_for: (p) => `/${p}`, date_xml: () => '2026-01-01', full_date: () => 'Jan 1, 2026',
  });
  assert.doesNotMatch(html, /three columns|nine columns/);
  assert.equal((html.match(/<article class="tag-post">/g) || []).length, 2);
  assert.match(html, /<p class="lit tag-post__date"><time/);
  // The link stays inline inside a block grid item, so its hover fill hugs
  // the text instead of stretching across the whole title track.
  assert.match(html, /<div class="tag-post__title">\s*<a href="\/a\/">\s*A\s*<\/a>\s*<\/div>/);
});

// ── random.ejs / footer.ejs ─────────────────────────────────────────
test('random page: no <br> spacers between frame, article and verse', () => {
  assert.doesNotMatch(src('random.ejs'), /<br\s*\/?>/);
});

test('footer: social links spaced by the flex gap alone', () => {
  const f = src('partial/footer.ejs');
  assert.doesNotMatch(f, /class="posisi" style=/);
  assert.doesNotMatch(f, /\bml-0\b/);
});

// ── layout.ejs critical CSS ─────────────────────────────────────────
test('critical float-nav CSS matches yoishigure.css and only ships on the index', () => {
  const l = src('layout.ejs');
  const block = l.match(/<% if \(isYoishigureIndex\) \{ %>\s*<style id="critical-yoi-float-nav">([\s\S]*?)<\/style>/);
  assert.ok(block, 'float-nav critical CSS gated on isYoishigureIndex alone');
  assert.match(block[1], /top:\s*var\(--space-rail\)/);
  assert.match(block[1], /width:\s*3\.5rem/);
  assert.match(block[1], /@media \(max-width: 549px\)/);
  assert.doesNotMatch(l, /@media \(max-width: 550px\)/);
});

test('float nav: mobile ≤549px / desktop ≥550px in CSS and JS (no 550px overlap)', () => {
  const css = fs.readFileSync(path.join(__dirname, '..', 'source/css/yoishigure.css'), 'utf8');
  assert.doesNotMatch(css, /max-width: 550px|min-width: 551px/);
  assert.match(src('partial/yoishigure_float_nav.ejs'), /matchMedia\('\(min-width: 550px\)'\)/);
});

test('post embed panel corrects its full-bleed offset like the Yoishigure one', () => {
  assert.match(src('partial/post_embed_preview.ejs'), /panel\.style\.marginLeft = Math\.round\(currentML - panelLeft\) \+ 'px'/);
});

test('inline panels: collapse drops is-loaded on every path; transitionend filtered to the panel height', () => {
  for (const f of ['partial/yoishigure_embed_preview.ejs', 'partial/post_embed_preview.ejs']) {
    const t = src(f);
    const body = t.slice(t.indexOf('function collapseAndRemove'), t.indexOf('async function openOrSwitch'));
    assert.match(body, /^\s{6}panel\.classList\.remove\('is-loaded'\);/m, `${f}: margins animate back in the fallback too`);
    assert.doesNotMatch(t, /addEventListener\('transitionend'[^)]*\{ once: true \}/, `${f}: margin/opacity transitionend must not consume the listener`);
  }
});

// ── archive.ejs ─────────────────────────────────────────────────────
test('archive: the last two posts of a year are boxed together, so none wraps into a column alone', () => {
  const years = [2026, 2026, 2026, 2026, 2025, 2025, 2025, 2024, 2024, 2023];
  const posts = years.map((year, i) => ({ path: `${i}/`, title: `P${i}`, date: { year: () => year } }));
  const html = render('archive.ejs', {
    site: { posts: { sort: () => ({ toArray: () => posts }) } },
    url_for: (p) => `/${p}`, date_xml: () => '2026-01-01', date: () => '01-01',
  });
  const pairs = html.split('<div class="archive-last-pair">').slice(1).map((rest) => {
    let depth = 1;
    const end = [...rest.matchAll(/<div\b|<\/div>/g)].find((m) => (depth += m[0] === '</div>' ? -1 : 1) === 0).index;
    return rest.slice(0, end).match(/P\d+/g);
  });
  assert.deepEqual(pairs, [['P2', 'P3'], ['P5', 'P6']], 'only years with three or more posts');
  assert.equal(html.match(/<div\b/g).length, html.match(/<\/div>/g).length, 'balanced divs');
});
