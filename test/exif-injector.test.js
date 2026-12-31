// themes/minima/test/exif-injector.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  isAutoXpanDims,
  formatAperture,
  formatShutterSpeed,
  formatFocalLength,
  buildExifHTML,
  getExifClass,
  processHtml,
  processPairs,
  buildDuo,
} = require('../scripts/exif-injector');

// ── formatAperture ────────────────────────────────────────
test('formatAperture: integer', () => {
  assert.equal(formatAperture(4), 'f/4');
});
test('formatAperture: decimal', () => {
  assert.equal(formatAperture(1.4), 'f/1.4');
});
test('formatAperture: null', () => {
  assert.equal(formatAperture(null), null);
});

// ── formatShutterSpeed ────────────────────────────────────
test('formatShutterSpeed: fractional < 1s', () => {
  assert.equal(
    formatShutterSpeed('1/500'),
    '<span aria-hidden="true"><sup>1</sup><sub>500</sub>s</span><span class="visually-hidden">1/500s</span>'
  );
});
test('formatShutterSpeed: whole seconds', () => {
  assert.equal(formatShutterSpeed('2'), '2s');
});
test('formatShutterSpeed: 1 second', () => {
  assert.equal(formatShutterSpeed('1'), '1s');
});
test('formatShutterSpeed: null', () => {
  assert.equal(formatShutterSpeed(null), null);
});

// ── formatFocalLength ─────────────────────────────────────
test('formatFocalLength: strips .0', () => {
  assert.equal(formatFocalLength('50.0 mm'), '50 mm');
});
test('formatFocalLength: keeps decimal', () => {
  assert.equal(formatFocalLength('18.3 mm'), '18.3 mm');
});
test('formatFocalLength: null', () => {
  assert.equal(formatFocalLength(null), null);
});
test('formatFocalLength: numeric input', () => {
  assert.equal(formatFocalLength(50), '50');
});

// ── buildExifHTML ─────────────────────────────────────────
test('buildExifHTML: all four fields', () => {
  const html = buildExifHTML({ aperture: 'f/1.4', shutter: '<sup>1</sup><sub>500</sub>s', iso: 'ISO 400', focal: '50 mm' });
  assert.equal(html, 'f/1.4<br><sup>1</sup><sub>500</sub>s<br>ISO 400<br>50 mm');
});
test('buildExifHTML: missing iso', () => {
  const html = buildExifHTML({ aperture: 'f/2.8', shutter: '2s', iso: null, focal: '90 mm' });
  assert.equal(html, 'f/2.8<br>2s<br>90 mm');
});
test('buildExifHTML: all null returns null', () => {
  assert.equal(buildExifHTML({ aperture: null, shutter: null, iso: null, focal: null }), null);
});
test('buildExifHTML: numeric iso', () => {
  const html = buildExifHTML({ aperture: 'f/1.8', shutter: '2s', iso: 100, focal: '50 mm' });
  assert.equal(html, 'f/1.8<br>2s<br>ISO 100<br>50 mm');
});

// ── getExifClass ──────────────────────────────────────────
test('getExifClass: gallery with < → gallery-left', () => {
  assert.equal(getExifClass('photo _gallery <'), 'exif-gallery-left');
});
test('getExifClass: gallery with > → gallery-right', () => {
  assert.equal(getExifClass('photo _gallery >'), 'exif-gallery-right');
});
test('getExifClass: gallery with >< → gallery-right', () => {
  assert.equal(getExifClass('photo _gallery ><'), 'exif-gallery-right');
});
test('getExifClass: gallery no direction → gallery-right', () => {
  assert.equal(getExifClass('photo _gallery'), 'exif-gallery-right');
});
test('getExifClass: no gallery flag → exif-right', () => {
  assert.equal(getExifClass('a nice photo'), 'exif-right');
});
test('getExifClass: empty alt → exif-right', () => {
  assert.equal(getExifClass(''), 'exif-right');
});
test('getExifClass: stray < in alt text before _gallery → gallery-right', () => {
  assert.equal(getExifClass('bus going <left _gallery >'), 'exif-gallery-right');
});
test('getExifClass: HTML-encoded &lt; → gallery-left', () => {
  assert.equal(getExifClass('photo _gallery &lt;'), 'exif-gallery-left');
});
test('getExifClass: HTML-encoded &gt; → gallery-right', () => {
  assert.equal(getExifClass('photo _gallery &gt;'), 'exif-gallery-right');
});

// ── processHtml ───────────────────────────────────────────
test('processHtml: injects exif-right into full-bleed paragraph', () => {
  const input = '<p><img src="a.avif" alt="photo"></p>';
  const exifMap = { 'a.avif': 'f/2.8<br><sup>1</sup><sub>500</sub>s<br>ISO 100<br>50 mm' };
  const result = processHtml(input, exifMap);
  assert.ok(result.includes('class="exif-para"'), 'adds exif-para class');
  assert.ok(result.includes('<small class="exif exif-right">'), 'injects exif-right label');
  assert.ok(result.includes('f/2.8'), 'includes exif content');
});

test('processHtml: no injection when exifMap has no entry for src', () => {
  const input = '<p><img src="b.avif" alt="photo"></p>';
  const result = processHtml(input, {});
  assert.equal(result, input);
});

test('processHtml: data-exif override used verbatim', () => {
  const input = '<p><img src="a.avif" alt="photo" data-exif="f/1.4<br>custom"></p>';
  const result = processHtml(input, {});
  assert.ok(result.includes('<small class="exif exif-right">f/1.4<br>custom</small>'));
});

test('processHtml: data-exif="none" suppresses injection', () => {
  const input = '<p><img src="a.avif" alt="photo" data-exif="none"></p>';
  const exifMap = { 'a.avif': 'f/2.8<br>...' };
  const result = processHtml(input, exifMap);
  assert.ok(!result.includes('<small'), 'no small injected');
});

test('processHtml: gallery paragraph gets gallery classes', () => {
  const input = '<p><img src="a.avif" alt="photo _gallery <"><img src="b.avif" alt="photo _gallery"></p>';
  const exifMap = {
    'a.avif': 'f/1.8<br><sup>1</sup><sub>400</sub>s<br>ISO 100<br>50 mm',
    'b.avif': 'f/2.0<br><sup>1</sup><sub>60</sub>s<br>ISO 400<br>65 mm',
  };
  const result = processHtml(input, exifMap);
  assert.ok(result.includes('exif-gallery-left'), 'left image gets gallery-left');
  assert.ok(result.includes('exif-gallery-right'), 'right image gets gallery-right');
  assert.ok(!result.includes('exif-para'), 'gallery paragraph does not get exif-para');
});

test('processHtml: gallery labels follow their own photo', () => {
  const input = '<p><img src="a.avif" alt="A _gallery <"><img src="b.avif" alt="B _gallery >"></p>';
  const result = processHtml(input, { 'a.avif': 'EA', 'b.avif': 'EB' });
  assert.ok(result.includes('alt="A" data-gallery="" data-align="left"><small class="exif exif-gallery-left">EA</small><img tabindex="-1" src="b.avif"'),
    'left label sits between the two photos and tokens move to data-*');
  assert.ok(result.includes('alt="B" data-gallery="" data-align="right"><small class="exif exif-gallery-right">EB</small></p>'),
    'right label follows the second photo and tokens move to data-*');
});

test('processHtml: label follows the link around a linked photo', () => {
  const input = '<p><a href="/x"><img src="a.avif" alt="A"></a><img src="b.avif" alt="B"></p>';
  const result = processHtml(input, { 'a.avif': 'EA', 'b.avif': 'EB' });
  assert.ok(result.includes('</a><small class="exif exif-right">EA</small><img tabindex="-1" src="b.avif"'),
    'label sits outside the link, before the next photo');
  assert.ok(result.includes('<a href="/x"><img src="a.avif"'), 'a tap on a linked photo follows the link');
});

test('processHtml: paragraph with text + image is skipped', () => {
  const input = '<p>Some text <img src="a.avif" alt="photo"> more text</p>';
  const exifMap = { 'a.avif': 'f/2.8<br>...' };
  const result = processHtml(input, exifMap);
  assert.equal(result, input);
});

// ── processPairs (full-width flex pair) ──────────────────
const PAIR_ROW = '<div style="display: flex; gap: 1.33rem; width: 100vw; translate: -50% 0;" >';
const pairHtml = (a = 'a.avif', b = 'b.avif') =>
  `${PAIR_ROW}\n  <div style="flex: 1">\n    <img src="${a}" alt="A" style="width: 100%;" />\n    </div>\n` +
  `  <div style="flex: 1;">\n    <img src="${b}" alt="B" style="width: 100%;" />\n    </div>\n</div><br />`;
const PAIR_EXIF = { 'a.avif': 'f/2.8<br>ISO 100', 'b.avif': 'f/4<br>ISO 200' };

test('processPairs: labels outer photos and tags the row', () => {
  const result = processPairs(pairHtml(), PAIR_EXIF);
  assert.ok(result.includes('class="exif-pair"'), 'row gets exif-pair');
  assert.ok(result.includes('<img tabindex="-1" src="a.avif" alt="A" style="width: 100%;" /><small class="exif exif-pair-left">f/2.8<br>ISO 100</small></div>'),
    'left label sits inside the first photo wrapper');
  assert.ok(result.includes('<small class="exif exif-pair-right">f/4<br>ISO 200</small></div>'), 'right label');
  assert.ok(result.endsWith('</div><br />'), 'trailing markup preserved');
});

test('processPairs: only the photo with EXIF gets a label', () => {
  const result = processPairs(pairHtml(), { 'b.avif': 'f/4' });
  assert.ok(!result.includes('exif-pair-left'));
  assert.ok(result.includes('exif-pair-right'));
});

test('processPairs: data-exif override and none', () => {
  const html = pairHtml().replace('alt="A"', 'alt="A" data-exif="none"').replace('alt="B"', 'alt="B" data-exif="f/1.4<br>custom"');
  const result = processPairs(html, PAIR_EXIF);
  assert.ok(!result.includes('exif-pair-left'), 'none suppresses');
  assert.ok(result.includes('<small class="exif exif-pair-right">f/1.4<br>custom</small>'), 'override verbatim');
});

test('processPairs: no EXIF leaves markup untouched', () => {
  assert.equal(processPairs(pairHtml(), {}), pairHtml());
});

test('processPairs: flex row that is not full width is skipped', () => {
  const html = pairHtml().replace('width: 100vw; ', '');
  assert.equal(processPairs(html, PAIR_EXIF), html);
});

test('processPairs: existing class on the row is kept', () => {
  const html = pairHtml().replace('<div style="display', '<div class="row" style="display');
  assert.ok(processPairs(html, PAIR_EXIF).includes('class="exif-pair row"'));
});

test('processPairs: class-based full-width row (.photo-row--full) is a pair', () => {
  const html = pairHtml().replace(PAIR_ROW, '<div class="photo-row photo-row--full">');
  const result = processPairs(html, PAIR_EXIF);
  assert.ok(result.includes('<div class="exif-pair photo-row photo-row--full">'), 'row tagged, classes kept');
  assert.ok(result.includes('exif-pair-left') && result.includes('exif-pair-right'));
});

test('processPairs: in-container .photo-row (not full width) is skipped', () => {
  const html = pairHtml().replace(PAIR_ROW, '<div class="photo-row">');
  assert.equal(processPairs(html, PAIR_EXIF), html);
});

// ── duo panel: one EXIF panel for side-by-side photos ────
const DUO = (l, r, kind) => `<div class="exif-duo exif-duo--${kind}">` +
  (l ? `<small class="exif-duo__l">${l}</small>` : '') + (r ? `<small class="exif-duo__r">${r}</small>` : '') + '</div>';
const G = (alt, src) => `<img src="${src}" alt="${alt}">`;

test('buildDuo: both sides', () => {
  assert.equal(buildDuo('EA', 'EB', 'pair'),
    '<div class="exif-duo exif-duo--pair"><small class="exif-duo__l">EA</small><small class="exif-duo__r">EB</small></div>');
});

test('buildDuo: right only', () => {
  assert.equal(buildDuo(null, 'EB', 'gallery'),
    '<div class="exif-duo exif-duo--gallery"><small class="exif-duo__r">EB</small></div>');
});

test('buildDuo: none → empty string', () => {
  assert.equal(buildDuo(null, null, 'pair'), '');
});

test('processPairs: appends a pair duo after the row', () => {
  const result = processPairs(pairHtml(), PAIR_EXIF);
  assert.ok(result.includes('</div></div>' + DUO('f/2.8<br>ISO 100', 'f/4<br>ISO 200', 'pair') + '<br />'),
    'duo follows the row, before the trailing markup');
});

test('processPairs: one-sided pair gets a one-sided duo', () => {
  const result = processPairs(pairHtml(), { 'b.avif': 'f/4' });
  assert.ok(result.includes(DUO(null, 'f/4', 'pair')));
});

test('processHtml: two one-photo gallery paragraphs get one duo after the second', () => {
  const input = `<p>${G('A _gallery <', 'a.avif')}</p>\n<p>${G('B _gallery >', 'b.avif')}</p><p>text</p>`;
  const result = processHtml(input, { 'a.avif': 'EA', 'b.avif': 'EB' });
  assert.equal(result.match(/<p class="exif-duo-src">/g).length, 2, 'both gallery paragraphs marked');
  assert.ok(result.includes('</p>' + DUO('EA', 'EB', 'gallery') + '<p>text</p>'), 'duo after the second paragraph');
  assert.equal(result.match(/exif-duo--gallery/g).length, 1, 'exactly one duo');
});

test('processHtml: one paragraph with both gallery photos gets a duo', () => {
  const input = `<p>${G('A _gallery <', 'a.avif')}${G('B _gallery >', 'b.avif')}</p>`;
  const result = processHtml(input, { 'a.avif': 'EA', 'b.avif': 'EB' });
  assert.ok(result.startsWith('<p class="exif-duo-src">'));
  assert.ok(result.endsWith('</p>' + DUO('EA', 'EB', 'gallery')));
});

test('processHtml: run of four gallery photos gets two duos', () => {
  const input = ['a', 'b', 'c', 'd']
    .map((s, i) => `<p>${G(`${s.toUpperCase()} _gallery ${i % 2 ? '>' : '<'}`, `${s}.avif`)}</p>`).join('\n');
  const result = processHtml(input, { 'a.avif': 'EA', 'b.avif': 'EB', 'c.avif': 'EC', 'd.avif': 'ED' });
  assert.deepEqual(result.match(/<div class="exif-duo[^>]*>.*?<\/div>/g),
    [DUO('EA', 'EB', 'gallery'), DUO('EC', 'ED', 'gallery')]);
  assert.ok(result.includes('EB</small></p>' + DUO('EA', 'EB', 'gallery') + '\n<p class="exif-duo-src">'),
    'first duo closes the first row');
});

test('processHtml: only one photo of a gallery pair has EXIF', () => {
  const input = `<p>${G('A _gallery <', 'a.avif')}</p>\n<p>${G('B _gallery >', 'b.avif')}</p>`;
  const result = processHtml(input, { 'b.avif': 'EB' });
  assert.equal(result.match(/<p class="exif-duo-src">/g).length, 2, 'the photo without EXIF is still marked');
  assert.ok(result.endsWith(DUO(null, 'EB', 'gallery')));
});

test('processHtml: sides follow the < > flags, not DOM order', () => {
  const input = `<p>${G('B _gallery &gt;', 'b.avif')}</p><p>${G('A _gallery &lt;', 'a.avif')}</p>`;
  const result = processHtml(input, { 'a.avif': 'EA', 'b.avif': 'EB' });
  assert.ok(result.endsWith(DUO('EA', 'EB', 'gallery')));
});

test('processHtml: lone gallery photo gets a one-sided duo', () => {
  const input = `<p>${G('A _gallery >', 'a.avif')}</p><p>text</p>`;
  const result = processHtml(input, { 'a.avif': 'EA' });
  assert.ok(result.includes('</p>' + DUO(null, 'EA', 'gallery') + '<p>text</p>'));
});

test('processHtml: gallery without EXIF strips tokens to data-* without injecting EXIF or duo', () => {
  const input = `<p>${G('A _gallery <', 'a.avif')}</p>\n<p>${G('B _gallery >', 'b.avif')}</p>`;
  assert.equal(
    processHtml(input, {}),
    '<p><img src="a.avif" alt="A" data-gallery="" data-align="left"></p>\n<p><img src="b.avif" alt="B" data-gallery="" data-align="right"></p>'
  );
});

test('processHtml: runs the pair pass alongside paragraphs', () => {
  const result = processHtml(pairHtml() + '<p><img src="c.avif" alt="C"></p>', { ...PAIR_EXIF, 'c.avif': 'f/8' });
  assert.ok(result.includes('exif-pair-left'));
  assert.ok(result.includes('<small class="exif exif-right">f/8</small>'));
});

// ── auto-xpan & _noxpan ──────────────────────────────────
test('isAutoXpanDims: accepts >= 2.38:1 with width >= 2000, rejects narrow or small', () => {
  assert.equal(isAutoXpanDims({ width: 4372, height: 1829 }), true);  // 2.39:1
  assert.equal(isAutoXpanDims({ width: 6196, height: 2582 }), true);  // 2.40:1
  assert.equal(isAutoXpanDims({ width: 6048, height: 2233 }), true);  // 65:24 XPan
  assert.equal(isAutoXpanDims({ width: 11693, height: 2744 }), true); // stitched pano
  assert.equal(isAutoXpanDims({ width: 4898, height: 3265 }), false); // 3:2
  assert.equal(isAutoXpanDims({ width: 694, height: 230 }), false);   // small UI screenshot (3.02:1)
  assert.equal(isAutoXpanDims(null), false);
});

test('processHtml: auto-promotes wide photo to data-xpan even without alt or EXIF', () => {
  const input = '<p><img src="pano.avif"></p>';
  const result = processHtml(input, {}, { 'pano.avif': { width: 6048, height: 2233 } });
  assert.equal(result, '<p data-xpan><img src="pano.avif"></p>');
});

test('processHtml: auto-promotes linked wide photo and injects EXIF', () => {
  const input = '<p><a href="/Frames/Birds"><img src="/Frames/Birds/milvus.avif" alt="Birds!"></a></p>';
  const result = processHtml(
    input,
    { '/Frames/Birds/milvus.avif': 'f/4' },
    { '/Frames/Birds/milvus.avif': { width: 5700, height: 2105 } }
  );
  assert.equal(
    result,
    '<p class="exif-para" data-xpan><a href="/Frames/Birds"><img src="/Frames/Birds/milvus.avif" alt="Birds!"></a><small class="exif exif-right">f/4</small></p>'
  );
});

test('processHtml: _noxpan suppresses auto-xpan and strips _noxpan (with and without EXIF)', () => {
  const dims = { 'OMF1.avif': { width: 5700, height: 2105 } };
  const withExif = processHtml('<p><img src="OMF1.avif" alt="_noxpan"></p>', { 'OMF1.avif': 'f/2.8' }, dims);
  assert.equal(withExif, '<p class="exif-para"><img tabindex="-1" src="OMF1.avif" alt=""><small class="exif exif-right">f/2.8</small></p>');

  const noExif = processHtml('<p><img src="OMF1.avif" alt="OM-2n _noxpan"></p>', {}, dims);
  assert.equal(noExif, '<p><img src="OMF1.avif" alt="OM-2n"></p>');
});

test('processHtml: manual _xpan still promotes 3:2 photo', () => {
  const input = '<p><img src="3x2.avif" alt="Scene _xpan"></p>';
  const result = processHtml(input, {}, { '3x2.avif': { width: 4242, height: 2828 } });
  assert.equal(result, '<p data-xpan><img src="3x2.avif" alt="Scene"></p>');
});

test('processHtml: float-aligned or gallery wide images do not auto-xpan', () => {
  const dims = { 'w.avif': { width: 5700, height: 2105 } };
  assert.equal(processHtml('<p><img src="w.avif" alt="centred &gt;&lt;"></p>', {}, dims),
    '<p><img src="w.avif" alt="centred" data-align="center"></p>');
  assert.equal(processHtml('<p><img src="w.avif" alt="_gallery &lt;"></p>', {}, dims),
    '<p><img src="w.avif" alt="" data-gallery="" data-align="left"></p>');
});

test('processHtml: extracts tokens from standalone images and preserves internal < in alt', () => {
  assert.equal(
    processHtml('<img src="/Works/512x512@2x.avif" alt="Rune macOS Icon _gallery ><" class=noshadow>', {}),
    '<img src="/Works/512x512@2x.avif" alt="Rune macOS Icon" class=noshadow data-gallery="" data-align="center">'
  );
  assert.equal(
    processHtml('<p><img src="a.avif" alt="bus going <left _gallery >"></p>', {}),
    '<p><img src="a.avif" alt="bus going <left" data-gallery="" data-align="right"></p>'
  );
  assert.equal(
    processHtml('<p><img src="a.avif" alt="photo _gallery"></p>', {}),
    '<p><img src="a.avif" alt="photo" data-gallery=""></p>'
  );
});

test('processHtml: _noshadow in alt becomes the noshadow class', () => {
  assert.equal(
    processHtml('<p><img src="a.avif" alt="Screenshot _noshadow"></p>', {}),
    '<p><img class="noshadow" src="a.avif" alt="Screenshot"></p>'
  );
  // Alone, linked, and next to text.
  assert.equal(
    processHtml('<p><a href="/x"><img src="a.avif" alt="_noshadow"></a></p>', {}),
    '<p><a href="/x"><img class="noshadow" src="a.avif" alt=""></a></p>'
  );
  assert.equal(
    processHtml('<p>Text <img src="a.avif" alt="A _noshadow"> text</p>', {}),
    '<p>Text <img class="noshadow" src="a.avif" alt="A"> text</p>'
  );
  // Part of a longer word: not the token.
  const other = '<p><img src="a.avif" alt="the_noshadow"></p>';
  assert.equal(processHtml(other, {}), other);
});

test('processHtml: _noshadow combines with the other alt markers in any order', () => {
  const left = '<p><img class="noshadow" src="a.avif" alt="A" data-gallery="" data-align="left"></p>';
  for (const alt of ['A _gallery &lt; _noshadow', 'A _noshadow _gallery &lt;', 'A _gallery _noshadow &lt;']) {
    assert.equal(processHtml(`<p><img src="a.avif" alt="${alt}"></p>`, {}), left, alt);
  }
  // The EXIF label still takes its side from the alignment.
  assert.ok(processHtml('<p><img src="a.avif" alt="A _gallery &lt; _noshadow"></p>', { 'a.avif': 'E' })
    .includes('<small class="exif exif-gallery-left">E</small>'));
  assert.equal(
    processHtml('<p><img src="a.avif" alt="A _xpan _noshadow"></p>', {}),
    '<p data-xpan><img class="noshadow" src="a.avif" alt="A"></p>'
  );
  // A wide image aligned to one side must not turn into an automatic xpan.
  const dims = { 'w.avif': { width: 3000, height: 1000 } };
  assert.equal(
    processHtml('<p><img src="w.avif" alt="A &gt; _noshadow"></p>', {}, dims),
    '<p><img class="noshadow" src="w.avif" alt="A" data-align="right"></p>'
  );
});

test('processHtml: _noshadow keeps an existing class and never repeats noshadow', () => {
  assert.equal(
    processHtml('<img class="wide" src="a.avif" alt="A _noshadow">', {}),
    '<img class="wide noshadow" src="a.avif" alt="A">'
  );
  assert.equal(
    processHtml('<img src="a.avif" class=noshadow alt="A _noshadow">', {}),
    '<img src="a.avif" class=noshadow alt="A">'
  );
});
