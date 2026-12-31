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
    return `<span aria-hidden="true"><sup>${num}</sup><sub>${den}</sub>s</span><span class="visually-hidden">${num}/${den}s</span>`;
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

function stripLayoutTokensFromAlt(rawAlt, stripPageTokens = false) {
  let text = rawAlt;
  let strippedAny = false;

  if (stripPageTokens) {
    const before = text;
    text = text.replace(/\s*\b(?:_mm|_mt|_xpan|_noxpan)\b\s*/g, ' ');
    if (text !== before) strippedAny = true;
  }

  const hasGallery = /\b_gallery\b/.test(text);
  if (hasGallery) {
    text = text.replace(/\s*\b_gallery\b\s*/g, ' ');
    strippedAny = true;
  }

  let align = null;
  const trimmed = text.replace(/\s+$/, '');
  const alignMatch = trimmed.match(/(?:><|&gt;&lt;|>|&gt;|<|&lt;)$/);
  if (alignMatch) {
    const tok = alignMatch[0];
    if (tok === '><' || tok === '&gt;&lt;') align = 'center';
    else if (tok === '>' || tok === '&gt;') align = 'right';
    else align = 'left';
    text = trimmed.slice(0, -tok.length);
    strippedAny = true;
  }

  return {
    alt: strippedAny ? text.trim().replace(/\s{2,}/g, ' ') : rawAlt,
    hasGallery,
    align,
    changed: strippedAny,
  };
}

function applyAltTokens(imgTag, stripPageTokens = false) {
  const altMatch = imgTag.match(/\balt="([^"]*)"/);
  if (!altMatch) return imgTag;
  const { alt: cleanedAlt, hasGallery, align, changed } = stripLayoutTokensFromAlt(altMatch[1], stripPageTokens);
  if (!changed) return imgTag;

  let out = imgTag.replace(/\balt="[^"]*"/, `alt="${cleanedAlt}"`);
  const extraAttrs = [];
  if (hasGallery && !/\bdata-gallery\b/.test(out)) {
    extraAttrs.push('data-gallery=""');
  }
  if (align && !/\bdata-align=/.test(out)) {
    extraAttrs.push(`data-align="${align}"`);
  }
  if (extraAttrs.length) {
    out = out.replace(/(\s*\/?>)$/, ` ${extraAttrs.join(' ')}$1`);
  }
  return out;
}

// `_noshadow` in the alt becomes class="noshadow". Runs before every other pass,
// so the marker can stand anywhere among _gallery, <, >, _xpan and the rest.
function applyNoShadow(imgTag) {
  const altMatch = imgTag.match(/\salt="([^"]*)"/);
  if (!altMatch || !/\b_noshadow\b/.test(altMatch[1])) return imgTag;
  const alt = altMatch[1].replace(/\s*\b_noshadow\b\s*/g, ' ').trim();
  const out = imgTag.replace(altMatch[0], () => ` alt="${alt}"`);

  const classMatch = out.match(/\sclass=(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/);
  if (!classMatch) return out.replace('<img', '<img class="noshadow"');
  const names = classMatch[1] ?? classMatch[2] ?? classMatch[3];
  if (names.split(/\s+/).includes('noshadow')) return out;
  return out.replace(classMatch[0], () => ` class="${`${names} noshadow`.trim()}"`);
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
const IMG_ATTRS = '((?:\\s+[\\w-]+(?:=(?:"[^"]*"|\'[^\']*\'|[^\\s"\'=<>`]+))?)*)';
const PAIR_ITEM = `<div\\b([^>]*)>\\s*(<img\\b${IMG_ATTRS}\\s*\\/?>)\\s*<\\/div>`;
const PAIR_RE = new RegExp(`<div\\b([^>]*)>((?:\\s*${PAIR_ITEM}){2,})\\s*<\\/div>`, 'g');
const PAIR_ITEM_RE = new RegExp(PAIR_ITEM, 'g');

// Below 1060px a tap opens the photo's EXIF panel while the photo has :focus
// (custom.css). -1 keeps it out of the Tab order. Linked photos are left alone.
function makeTappable(html) {
  return html.replace(/(<a\b[^>]*>\s*)?<img\b(?!\s+tabindex=)/g, (match, link) => link ? match : '<img tabindex="-1"');
}

// A full-width photo row: the .photo-row--full utility class (custom.css), or
// a legacy hand-written inline flex style at 100vw.
function isFullWidthFlex(divAttrs) {
  if (/(?:^|\s)photo-row--full(?:\s|$)/.test(getAttr(divAttrs, 'class'))) return true;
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
    return `<div${attrs}>${makeTappable(out.join(''))}</div>${buildDuo(exifBySide.left, exifBySide.right, 'pair')}`;
  });
}

// Runs of consecutive _gallery paragraphs (only whitespace between them) float
// their photos side by side two at a time, whether a pair shares one <p> or
// spans two. For each such pair with any EXIF: mark its paragraphs
// exif-duo-src (CSS drops the float gap under them) and put one gallery duo
// after the paragraph holding the pair's last photo. Reads EXIF from the
// labels the paragraph pass already placed after each photo.
const PARA_RE = /<p\b([^>]*)>([\s\S]*?)<\/p>/g;
const PHOTO_RE = /<img((?:\s+[\w-]+(?:=(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>(?:\s*<\/a>)?(?:<small class="exif [^"]*">([\s\S]*?)<\/small>)?/g;

function processGalleryRuns(html) {
  const paras = [...html.matchAll(PARA_RE)];
  const isGallery = m => /\bdata-gallery(?:=""|\b)|\balt="[^"]*\b_gallery\b/.test(m[2]);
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
        const dataAlign = getAttr(imgAttrs, 'data-align');
        const side = dataAlign
          ? (dataAlign === 'left' ? 'left' : 'right')
          : (getExifClass(getAttr(imgAttrs, 'alt')) === 'exif-gallery-left' ? 'left' : 'right');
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
    out += html.slice(cursor, m.index) + `<p${attrs}>${makeTappable(content)}</p>` + (duoAfter.get(k) || '');
    cursor = m.index + whole.length;
  });
  return out + html.slice(cursor);
}

const AUTO_XPAN_MIN_RATIO = 2.38;
const AUTO_XPAN_MIN_WIDTH = 2000;

function isAutoXpanDims(d) {
  return Boolean(
    d &&
    d.width >= AUTO_XPAN_MIN_WIDTH &&
    d.height > 0 &&
    d.width / d.height >= AUTO_XPAN_MIN_RATIO
  );
}

function processHtml(html, exifMap, dimsMap = {}) {
  // The regex handles attribute values containing '>' (e.g. alt="… _gallery >").
  const imgTagRegex = /<img((?:\s+[\w-]+(?:=(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/g;
  if (html.includes('_noshadow')) html = html.replace(imgTagRegex, applyNoShadow);

  html = processPairs(html, exifMap);
  const afterParagraphs = processGalleryRuns(html.replace(/<p([^>]*)>([\s\S]*?)<\/p>/g, (match, pAttrs, content) => {
    if (!content.includes('<img')) return match;
    if (!isImageOnlyParagraph(content)) return match;

    const isGallery = /\balt="[^"]*\b_gallery\b/.test(content) || /\bdata-gallery\b/.test(content);
    const hasAlign = /\balt="[^"]*(?:><|&gt;&lt;|>|&gt;|<|&lt;)\s*"/.test(content);
    // Detect layout markers in any alt attribute before stripping them.
    const hasMm         = /\balt="[^"]*\b_mm\b/.test(content);
    const hasMt         = /\balt="[^"]*\b_mt\b/.test(content);
    const hasManualXpan = /\balt="[^"]*\b_xpan\b/.test(content);
    const hasNoXpan     = /\balt="[^"]*\b_noxpan\b/.test(content);
    let labelled = 0;
    let contentImgCount = 0;
    let allAutoXpan = true;

    // Each label goes right after its own photo (after the </a> when the photo
    // is a link), so below 1060px it can open as a panel directly under it.
    // The regex handles attribute values containing '>' (e.g. data-exif="...<br>...").
    const imgRegex = /(<img((?:\s+[\w-]+(?:=(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>)(\s*<\/a>)?/g;
    const withLabels = content.replace(imgRegex, (imgMatch, imgTag, imgAttrs, closeLink = '') => {
      const alt = getAttr(imgAttrs, 'alt');
      const clsAttr = getAttr(imgAttrs, 'class');
      const isIcon = alt.includes('icon') || /\bicon\b/.test(clsAttr);
      if (!isIcon) {
        contentImgCount++;
        const isFloatAligned = /(?:<|>|&lt;|&gt;)\s*$/.test(alt) || /\bdata-align=/.test(imgAttrs);
        if (isFloatAligned || !isAutoXpanDims(dimsMap[getAttr(imgAttrs, 'src')])) {
          allAutoXpan = false;
        }
      }
      const cleanedImgTag = applyAltTokens(imgTag, true);
      const exifHTML = exifFor(imgAttrs, exifMap);
      if (!exifHTML) return `${cleanedImgTag}${closeLink}`;
      labelled++;
      const cls = getExifClass(alt);
      const photo = closeLink ? cleanedImgTag : makeTappable(cleanedImgTag);
      return `${photo}${closeLink}<small class="exif ${cls}">${exifHTML}</small>`;
    });

    const hasAutoXpan = contentImgCount > 0 && allAutoXpan;
    const hasXpan = !isGallery && !hasNoXpan && (hasManualXpan || hasAutoXpan);

    // Skip paragraphs with no EXIF and no layout markers.
    if (labelled === 0 && !hasMm && !hasMt && !hasXpan && !hasManualXpan && !hasNoXpan && !isGallery && !hasAlign) return match;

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
    // p[data-mm] / p[data-mt] / p[data-xpan] after the alt text has been cleaned.
    if (hasMm)   newPAttrs = (newPAttrs + ' data-mm').trimStart();
    if (hasMt)   newPAttrs = (newPAttrs + ' data-mt').trimStart();
    if (hasXpan) newPAttrs = (newPAttrs + ' data-xpan').trimStart();

    return `<p${newPAttrs ? ' ' + newPAttrs.trim() : ''}>${withLabels}</p>`;
  }));

  // Also strip _gallery / alignment tokens from standalone <img> tags outside image-only <p>s.
  return afterParagraphs.replace(imgTagRegex, (imgTag) => applyAltTokens(imgTag, false));
}

module.exports = {
  AUTO_XPAN_MIN_RATIO,
  AUTO_XPAN_MIN_WIDTH,
  isAutoXpanDims,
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
  stripLayoutTokensFromAlt,
};

// ── Hexo filter (only loaded when running inside Hexo) ────────────────────
// Guard lets the file be required in tests without crashing on missing `hexo`.
// In `hexo server`, ExifTool is skipped for speed while fast header dimension
// reads and image markers (_mm, _mt, _xpan, _noxpan, _noshadow, auto-xpan) still run.
if (typeof hexo !== 'undefined') {
  const path = require('path');
  const fs = require('fs');
  const { getImageDimensions } = require(path.join(__dirname, '../../../scripts/lazy-image-loading'));
  const isServer = process.argv.includes('server');

  const dimsCache = new Map();

  function safeDecode(raw) {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }

  /**
   * Resolve an img src to an absolute filesystem path.
   * - Absolute src ('/Frames/…')  → hexo.source_dir + src (strip leading /)
   * - Relative src ('photo.avif') → post asset dir (source/_posts/<slug>/) or page dir
   */
  function resolveSrc(src, data) {
    const cleanSrc = safeDecode(String(src).split(/[?#]/)[0].trim());
    const sourceRel = (data && data.source) ? data.source : '';
    const slug = path.basename(sourceRel, path.extname(sourceRel));

    if (cleanSrc.startsWith('/')) {
      const directPath = path.join(hexo.source_dir, cleanSrc.slice(1));
      if (fs.existsSync(directPath)) return directPath;
      // Post-asset permalink: Hexo rewrites post-folder images to '/YYYY-MM/PostSlug/file'.
      // Extract the slug from the URL itself — works when a PAGE references images that
      // live in a different post's asset folder (cross-page references like Frames pages).
      const m = cleanSrc.match(/^\/\d{4}-\d{2}\/(.+)/);
      if (m) {
        const candidate = path.join(hexo.source_dir, '_posts', m[1]);
        if (fs.existsSync(candidate)) return candidate;
      }
      // Fallback: derive slug from this source file (for same-post relative assets).
      return path.join(hexo.source_dir, '_posts', slug, path.basename(cleanSrc));
    }

    const postCandidate = path.join(hexo.source_dir, '_posts', slug, cleanSrc);
    if (fs.existsSync(postCandidate)) return postCandidate;
    if (sourceRel) {
      const pageDirCandidate = path.join(hexo.source_dir, path.dirname(sourceRel), cleanSrc);
      if (fs.existsSync(pageDirCandidate)) return pageDirCandidate;
    }
    const rootCandidate = path.join(hexo.source_dir, cleanSrc);
    if (fs.existsSync(rootCandidate)) return rootCandidate;
    return postCandidate;
  }

  function readDims(absPath) {
    if (dimsCache.has(absPath)) return dimsCache.get(absPath);
    const dims = getImageDimensions(absPath);
    dimsCache.set(absPath, dims);
    return dims;
  }

  let readExif = async () => null;

  if (!isServer) {
    const { ExifTool } = require('exiftool-vendored');
    const et = new ExifTool({ taskTimeoutMillis: 5000 });

    // ── Persistent disk cache ───────────────────────────────────────────────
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
     * Read EXIF for one image file.
     * Returns the cached innerHTML string when the file is unchanged (same mtime
     * and size), otherwise calls ExifTool and updates the cache.
     */
    readExif = async function (absPath) {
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
    };
  }

  hexo.extend.filter.register('after_post_render', async function (data) {
    const dimsSrcSet = new Set();
    const exifSrcSet = new Set();
    const allowAutoXpan = data.layout !== 'horizoncolumns';
    const imgRegex = /<img((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>/g;
    let m;
    while ((m = imgRegex.exec(data.content)) !== null) {
      const attrs = m[1];
      const src = getAttr(attrs, 'src');
      const alt = getAttr(attrs, 'alt');
      if (!src || alt.includes('icon') || /^(https?:\/\/|data:|\/\/)/i.test(src)) continue;
      if (allowAutoXpan) dimsSrcSet.add(src);
      const dataExif = getAttr(attrs, 'data-exif');
      if (!isServer && dataExif !== 'none' && !dataExif) {
        exifSrcSet.add(src);
      }
    }

    const dimsMap = {};
    for (const src of dimsSrcSet) {
      const absPath = resolveSrc(src, data);
      const d = readDims(absPath);
      if (d) dimsMap[src] = d;
    }

    // Read EXIF for all srcs in parallel (build only)
    const exifMap = {};
    if (exifSrcSet.size > 0) {
      await Promise.all([...exifSrcSet].map(async (src) => {
        const absPath = resolveSrc(src, data);
        const html = await readExif(absPath);
        if (html) exifMap[src] = html;
      }));
    }

    data.content = processHtml(data.content, exifMap, dimsMap);
    return data;
  });
}
