'use strict';

// Endnotes for paper: every link in the article gets a number after it, and the
// numbered URLs follow the article in a list. Both only show in print
// (custom.css). Same URL, same number. Chrome has no CSS `float: footnote`, so
// these are endnotes, not per-page footnotes.

// Everything from the first of these on is not the article
const END_RE = /<hr class="post-series-rule">|<p class="post-meta">|<nav class="depth-breadcrumb"|<hr>\s*<div id="giscus">/;
// Skipped whole, or a link with its attributes and content
const TOKEN_RE = /<(script|style|nav)\b[\s\S]*?<\/\1>|<small class="exif[\s\S]*?<\/small>|<p id="random-verse"[\s\S]*?<\/p>|<a\b([^>]*)>([\s\S]*?)<\/a>/g;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" };
const decode = text => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ENTITIES[name]);
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function attribute(attrs, name) {
  const match = attrs.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`));
  return match ? decode(match[1] ?? match[2] ?? match[3]) : '';
}

function readableUrl(url) {
  const clean = url.replace(/#:~:.*$/, ''); // drop text-fragment directives
  try { return decodeURI(clean); } catch { return clean; }
}

function addPrintNotes(html, pageUrl) {
  const end = html.search(END_RE);
  const article = end === -1 ? html : html.slice(0, end);
  const notes = new Map();

  const numbered = article.replace(TOKEN_RE, (match, _skipped, attrs, content, offset) => {
    if (attrs === undefined) return match;
    const href = attribute(attrs, 'href');
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href)) return match;
    if (/\bclass="[^"]*\b(headerlink|icon)\b/.test(attrs) || /<(img|svg)\b/.test(content)) return match;

    const text = decode(content.replace(/<[^>]*>/g, '')).trim();
    const url = readableUrl(new URL(href, pageUrl).href);
    // A URL as its own link text is already readable on paper
    if (!text || text === url || text === readableUrl(href)) return match;

    if (!notes.has(url)) notes.set(url, { number: notes.size + 1, title: attribute(attrs, 'title') });
    const { number } = notes.get(url);
    // A citation, <sup><a>3</a></sup>, takes the number itself
    const inSup = article.lastIndexOf('<sup', offset) > article.lastIndexOf('</sup>', offset);
    if (inSup && /^\[?\d+\]?$/.test(text)) {
      if (text === String(number)) return match;
      return `<a${attrs}><span class="print-note-cite">${content}</span><span class="print-note-ref">${number}</span></a>`;
    }
    return `${match}<sup class="print-note-ref">${number}</sup>`;
  });

  if (!notes.size) return html;
  const items = [...notes].map(([url, { title }]) =>
    `<li>${title && `<span class="print-notes__title">${escape(title)}</span> `}<span class="print-notes__url">${escape(url)}</span></li>`);
  return `${numbered}<section class="print-notes" aria-hidden="true"><ol>${items.join('')}</ol></section>` +
    (end === -1 ? '' : html.slice(end));
}

module.exports = { addPrintNotes };

if (typeof hexo !== 'undefined') {
  hexo.extend.helper.register('print_notes', addPrintNotes);
}
