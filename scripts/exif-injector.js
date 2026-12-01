'use strict';

function formatAperture(fnumber) {
  if (fnumber == null) return null;
  return `f/${fnumber}`;
}

function formatShutterSpeed(raw) {
  if (raw == null) return null;
  const str = String(raw);
  if (str.includes('/')) {
    const [num, den] = str.split('/');
    return `<sup>${num}</sup><sub>${den}</sub>s`;
  }
  return `${str}s`;
}

function formatFocalLength(raw) {
  if (raw == null) return null;
  return String(raw).replace(/\.0(\s|$)/, '$1');
}

function buildExifHTML({ aperture, shutter, iso, focal }) {
  // iso may be a raw number (e.g. 100) or a pre-formatted string (e.g. 'ISO 400').
  // When it's a number, prefix with 'ISO '; when already prefixed or null, pass through.
  let isoStr = null;
  if (iso != null) {
    isoStr = typeof iso === 'number' ? `ISO ${iso}` : iso;
  }
  const parts = [aperture, shutter, isoStr, focal].filter(Boolean);
  if (parts.length === 0) return null;
  return parts.join('<br>');
}

function getExifClass(alt) {
  const decoded = alt.replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const idx = decoded.indexOf('_gallery');
  if (idx === -1) return 'exif-right';
  const suffix = decoded.slice(idx);
  if (suffix.includes('<') && !suffix.includes('>')) return 'exif-gallery-left';
  return 'exif-gallery-right';
}

function getAttr(attrs, name) {
  const m = attrs.match(new RegExp(`\\b${name}="([^"]*)"`));
  return m ? m[1] : '';
}

function isImageOnlyParagraph(content) {
  // Strip tags carefully: skip over attribute values that may contain '<' (e.g. data-exif="ƒ/1.4<br>custom")
  // Strategy: remove quoted attribute values first, then strip remaining tags.
  const withoutAttrs = content.replace(/"[^"]*"/g, '""');
  return withoutAttrs.replace(/<[^>]*>/g, '').trim() === '';
}

// EXIF HTML for one <img>: data-exif="none" force-hides, any other data-exif
// value is used verbatim, otherwise look the src up in the file-read map.
function exifFor(imgAttrs, exifMap) {
  const dataExif = getAttr(imgAttrs, 'data-exif');
  if (dataExif === 'none') return null;
  if (dataExif) return dataExif;
  return exifMap[getAttr(imgAttrs, 'src')] || null;
}

// Full-width side-by-side pair, written as raw HTML in markdown:
//   <div style="display: flex; … width: 100vw; …">
//     <div style="flex: 1"><img …></div>
//     <div style="flex: 1"><img …></div>
//   </div>
// The first and last photos get a label for their outer top corner
// (exif-pair-left / exif-pair-right, placed inside the photo's wrapper div so
// it can anchor them); the row gets class "exif-pair" for CSS.
const IMG_ATTRS = '((?:\\s+[\\w-]+(?:="[^"]*")?)*)';
const PAIR_ITEM = `<div\\b([^>]*)>\\s*(<img\\b${IMG_ATTRS}\\s*\\/?>)\\s*<\\/div>`;
const PAIR_RE = new RegExp(`<div\\b([^>]*)>((?:\\s*${PAIR_ITEM}){2,})\\s*<\\/div>`, 'g');
const PAIR_ITEM_RE = new RegExp(PAIR_ITEM, 'g');

function isFullWidthFlex(divAttrs) {
  const style = getAttr(divAttrs, 'style');
  return /\bdisplay:\s*flex\b/.test(style) && /\bwidth:\s*100vw\b/.test(style);
}

// One EXIF panel for two photos shown side by side (below 1060px the per-photo
// labels can't open as full-width panels from inside a half-width column or
// from among floated gallery photos). kind: 'pair' | 'gallery'.
function buildDuo(left, right, kind) {
  if (!left && !right) return '';
  return `<div class="exif-duo exif-duo--${kind}">` +
    (left ? `<small class="exif-duo__l">${left}</small>` : '') +
    (right ? `<small class="exif-duo__r">${right}</small>` : '') +
    '</div>';
}

function processPairs(html, exifMap) {
  return html.replace(PAIR_RE, (match, rowAttrs, items) => {
    if (!isFullWidthFlex(rowAttrs)) return match;
    const parts = [...items.matchAll(PAIR_ITEM_RE)];
    const exifBySide = { left: null, right: null };
    const out = parts.map(([item, divAttrs, img, imgAttrs], i) => {
      const side = i === 0 ? 'left' : i === parts.length - 1 ? 'right' : null;
      const exif = side && exifFor(imgAttrs, exifMap);
      if (!exif) return item;
      exifBySide[side] = exif;
      return `<div${divAttrs}>${img}<small class="exif exif-pair-${side}">${exif}</small></div>`;
    });
    if (!exifBySide.left && !exifBySide.right) return match;
    const attrs = /\bclass="/.test(rowAttrs)
      ? rowAttrs.replace(/\bclass="/, 'class="exif-pair ')
      : `${rowAttrs.trimEnd()} class="exif-pair"`;
    return `<div${attrs}>${out.join('')}</div>${buildDuo(exifBySide.left, exifBySide.right, 'pair')}`;
  });
}

// Runs of consecutive _gallery paragraphs (only whitespace between them) float
// their photos side by side two at a time, whether a pair shares one <p> or
// spans two. For each such pair with any EXIF: mark its paragraphs
// exif-duo-src (CSS drops the float gap under them) and put one gallery duo
// after the paragraph holding the pair's last photo. Reads EXIF from the
// labels the paragraph pass already placed after each photo.
const PARA_RE = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
const PHOTO_RE = /<img((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>(?:\s*<\/a>)?(?:<small class="exif [^"]*">([\s\S]*?)<\/small>)?/g;

function processGalleryRuns(html) {
  const paras = [...html.matchAll(PARA_RE)];
  const isGallery = m => /\balt="[^"]*\b_gallery\b/.test(m[2]);
  const marked = new Set();
  const duoAfter = new Map();

  for (let i = 0; i < paras.length; i++) {
    if (!isGallery(paras[i])) continue;
    let j = i + 1;
    while (j < paras.length && isGallery(paras[j]) &&
      html.slice(paras[j - 1].index + paras[j - 1][0].length, paras[j].index).trim() === '') j++;

    const photos = [];
    for (let k = i; k < j; k++) {
      for (const [, imgAttrs, exif] of paras[k][2].matchAll(PHOTO_RE)) {
        const side = getExifClass(getAttr(imgAttrs, 'alt')) === 'exif-gallery-left' ? 'left' : 'right';
        photos.push({ para: k, side, exif: exif || null });
      }
    }

    for (let p = 0; p < photos.length; p += 2) {
      const pair = photos.slice(p, p + 2);
      if (!pair.some(ph => ph.exif)) continue;
      let left = null, right = null;
      if (pair.length === 2 && pair[0].side === pair[1].side) {
        [left, right] = [pair[0].exif, pair[1].exif];   // same flag: DOM order
      } else {
        for (const ph of pair) { if (ph.side === 'left') left = ph.exif; else right = ph.exif; }
      }
      pair.forEach(ph => marked.add(ph.para));
      duoAfter.set(pair[pair.length - 1].para, buildDuo(left, right, 'gallery'));
    }
    i = j - 1;
  }

  if (marked.size === 0) return html;
  let out = '', cursor = 0;
  paras.forEach((m, k) => {
    if (!marked.has(k) && !duoAfter.has(k)) return;
    const [whole, pAttrs, content] = m;
    const attrs = /\bclass="/.test(pAttrs)
      ? pAttrs.replace(/\bclass="/, 'class="exif-duo-src ')
      : `${pAttrs.trimEnd()} class="exif-duo-src"`;
    out += html.slice(cursor, m.index) + `<p${attrs}>${content}</p>` + (duoAfter.get(k) || '');
    cursor = m.index + whole.length;
  });
  return out + html.slice(cursor);
}

function processHtml(html, exifMap) {
  html = processPairs(html, exifMap);
  return processGalleryRuns(html.replace(/<p([^>]*)>([\s\S]*?)<\/p>/g, (match, pAttrs, content) => {
    if (!content.includes('<img')) return match;
    if (!isImageOnlyParagraph(content)) return match;

    const isGallery = content.includes('_gallery');
    // Detect layout markers in any alt attribute before stripping them.
    const hasMm   = /\balt="[^"]*\b_mm\b/.test(content);
    const hasMt   = /\balt="[^"]*\b_mt\b/.test(content);
    const hasXpan = /\balt="[^"]*\b_xpan\b/.test(content);
    let labelled = 0;

    // Each label goes right after its own photo (after the </a> when the photo
    // is a link), so below 1060px it can open as a panel directly under it.
    // The regex handles attribute values containing '>' (e.g. data-exif="...<br>...").
    const imgRegex = /(<img((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>)(\s*<\/a>)?/g;
    const withLabels = content.replace(imgRegex, (imgMatch, imgTag, imgAttrs, closeLink = '') => {
      const exifHTML = exifFor(imgAttrs, exifMap);
      if (!exifHTML) return imgMatch;
      labelled++;
      const cls = getExifClass(getAttr(imgAttrs, 'alt'));
      return `${imgTag}${closeLink}<small class="exif ${cls}">${exifHTML}</small>`;
    });

    // Skip paragraphs with no EXIF and no layout markers.
    if (labelled === 0 && !hasMm && !hasMt && !hasXpan) return match;

    // Add exif-para class to non-gallery paragraphs for position:relative
    let newPAttrs = pAttrs;
    if (labelled > 0 && !isGallery) {
      if (/\bclass="/.test(newPAttrs)) {
        newPAttrs = newPAttrs.replace(/\bclass="/, 'class="exif-para ');
      } else {
        newPAttrs = (newPAttrs + ' class="exif-para"').trimStart();
      }
    }

    // Convert layout markers to data attributes on <p> so CSS can target
    // p[data-mm] / p[data-mt] after the alt text has been cleaned.
    if (hasMm)   newPAttrs = (newPAttrs + ' data-mm').trimStart();
    if (hasMt)   newPAttrs = (newPAttrs + ' data-mt').trimStart();
    if (hasXpan) newPAttrs = (newPAttrs + ' data-xpan').trimStart();

    // Strip markers from alt text (accessibility + clean HTML output).
    const cleanedContent = withLabels
      .replace(/(\balt="[^"]*?)\s*\b_mm\b\s*/g, '$1')
      .replace(/(\balt="[^"]*?)\s*\b_mt\b\s*/g, '$1')
      .replace(/(\balt="[^"]*?)\s*\b_xpan\b\s*/g, '$1');
    return `<p${newPAttrs ? ' ' + newPAttrs.trim() : ''}>${cleanedContent}</p>`;
  }));
}

module.exports = {
  formatAperture,
  formatShutterSpeed,
  formatFocalLength,
  buildExifHTML,
  getExifClass,
  processHtml,
  processPairs,
  buildDuo,
  processGalleryRuns,
  isImageOnlyParagraph,
  getAttr,
};

// ── Hexo filter (only loaded when running inside Hexo) ────────────────────
// Guard lets the file be required in tests without crashing on missing `hexo`
if (typeof hexo !== 'undefined' && !process.argv.includes('server')) {
  const path = require('path');
  const fs = require('fs');
  const { ExifTool } = require('exiftool-vendored');

  const et = new ExifTool({ taskTimeoutMillis: 5000 });

  // ── Persistent disk cache ─────────────────────────────────────────────────
  // Keyed by absolute path; each entry stores mtime+size for invalidation and
  // the pre-formatted EXIF HTML (or null when the file has no usable EXIF).
  // Lives at .cache/exif-cache.json (already gitignored via .cache/).
  const CACHE_FILE = path.join(hexo.base_dir, '.cache', 'exif-cache.json');

  let diskCache = {};
  try {
    diskCache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    // First run or file missing/corrupt — start fresh.
  }

  // In-memory map for the current build (avoids redundant stat calls when the
  // same image appears in multiple posts during one hexo generate run).
  const exifCache = new Map();

  hexo.on('exit', () => {
    et.end();
    try {
      fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
      fs.writeFileSync(CACHE_FILE, JSON.stringify(diskCache, null, 2));
    } catch {
      // Non-fatal — worst case the next build re-reads everything.
    }
  });

  /**
   * Resolve an img src to an absolute filesystem path.
   * - Absolute src ('/Frames/…')  → hexo.source_dir + src (strip leading /)
   * - Relative src ('photo.avif') → post asset dir (source/_posts/<slug>/)
   */
  function resolveSrc(src, data) {
    if (src.startsWith('/')) {
      const directPath = path.join(hexo.source_dir, src.slice(1));
      if (fs.existsSync(directPath)) return directPath;
      // Post-asset permalink: Hexo rewrites post-folder images to '/YYYY-MM/PostSlug/file'.
      // Extract the slug from the URL itself — works when a PAGE references images that
      // live in a different post's asset folder (cross-page references like Frames pages).
      const m = src.match(/^\/\d{4}-\d{2}\/(.+)/);
      if (m) {
        const candidate = path.join(hexo.source_dir, '_posts', m[1]);
        if (fs.existsSync(candidate)) return candidate;
      }
      // Fallback: derive slug from this source file (for same-post relative assets).
      const slug = path.basename(data.source, path.extname(data.source));
      return path.join(hexo.source_dir, '_posts', slug, path.basename(src));
    }
    const slug = path.basename(data.source, path.extname(data.source));
    return path.join(hexo.source_dir, '_posts', slug, src);
  }

  /**
   * Read EXIF for one image file.
   * Returns the cached innerHTML string when the file is unchanged (same mtime
   * and size), otherwise calls ExifTool and updates the cache.
   */
  async function readExif(absPath) {
    if (exifCache.has(absPath)) return exifCache.get(absPath);

    // Stat the file first — if it doesn't exist, bail out early.
    let stat;
    try {
      stat = fs.statSync(absPath);
    } catch {
      exifCache.set(absPath, null);
      return null;
    }

    const cached = diskCache[absPath];
    if (cached && cached.mtime === stat.mtimeMs && cached.size === stat.size) {
      // File unchanged — reuse stored value without invoking ExifTool.
      exifCache.set(absPath, cached.exifHTML);
      return cached.exifHTML;
    }

    // File is new or modified — read EXIF from disk.
    let result = null;
    try {
      const tags = await et.read(absPath);
      result = buildExifHTML({
        aperture: formatAperture(tags.FNumber),
        shutter:  formatShutterSpeed(tags.ExposureTime),
        iso:      tags.ISO ?? null,
        focal:    formatFocalLength(tags.FocalLength ?? null),
      });
    } catch {
      // File unreadable or no EXIF — leave as null.
    }

    diskCache[absPath] = { mtime: stat.mtimeMs, size: stat.size, exifHTML: result };
    exifCache.set(absPath, result);
    return result;
  }

  hexo.extend.filter.register('after_post_render', async function (data) {
    // Collect unique img srcs needing file reads (skip manual overrides and icons)
    const srcSet = new Set();
    const imgRegex = /<img((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>/g;
    let m;
    while ((m = imgRegex.exec(data.content)) !== null) {
      const attrs = m[1];
      const dataExif = getAttr(attrs, 'data-exif');
      if (dataExif === 'none' || dataExif) continue;  // manual override — no file read needed
      const src = getAttr(attrs, 'src');
      const alt = getAttr(attrs, 'alt');
      if (!src || alt.includes('icon')) continue;
      srcSet.add(src);
    }

    // Read EXIF for all srcs in parallel
    const exifMap = {};
    await Promise.all([...srcSet].map(async (src) => {
      const absPath = resolveSrc(src, data);
      const html = await readExif(absPath);
      if (html) exifMap[src] = html;
    }));

    data.content = processHtml(data.content, exifMap);
    return data;
  });
}
