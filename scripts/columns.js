'use strict';

/* Splits a page's HTML into columns, for horizoncolumns.ejs and honoka.ejs.

   Column markers (Markdown → rendered HTML):
     <h3>…</h3>  →  labeled column  (### heading in source)
     <hr>         →  bare column     (*** at top level in source)

   <details> blocks are protected before splitting so any *** inside them
   does not create a spurious column break.

   Returns { preamble, columns: [{ type, id, label, body, ruled, doubleEmbed }] };
   type is labeled, bare, archive-toggle, archived or archived-bare. */
function splitColumns(html) {
  /* ── 0. Extract ARCHIVE <details> blocks before standard protection ──── */
  var archiveChunks = [];
  html = html.replace(
    /<details[\s\S]*?<summary[^>]*>\s*ARCHIVE\s*<\/summary>([\s\S]*?)<\/details>/gi,
    function(match, innerContent) {
      archiveChunks.push(innerContent);
      return '';
    }
  );

  /* ── 1. Protect remaining <details> blocks ──────────────────────────── */
  var detailsMap = Object.create(null);
  var detailsIdx = 0;
  html = html.replace(/<details[\s\S]*?<\/details>/gi, function(match) {
    var token = '\x00D' + detailsIdx + '\x00';
    detailsMap[token] = match;
    detailsIdx++;
    return token;
  });

  /* ── 2. Separate preamble from column content ─────────────────────────── */
  var preamble = '';
  var body = html;
  var firstH3 = html.search(/<h3[\s>]/i);
  /* A leading *** (with only <style>/<script> before it) opens an unlabeled
     first column, so a page can start with e.g. a full-height picture. */
  var firstHr = html.search(/<hr[\s\/>]/i);
  if (firstHr >= 0 && (firstH3 === -1 || firstHr < firstH3) &&
      !html.slice(0, firstHr).replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').trim()) {
    firstH3 = firstHr;
  }
  if (firstH3 > 0) {
    preamble = html.slice(0, firstH3);
    body = html.slice(firstH3);
  } else if (firstH3 === -1) {
    /* No H3 — entire content is preamble, no columns */
    preamble = html;
    body = '';
  }

  /* ── 3. Split body into chunks at each <h3> or <hr> boundary ─────────── */
  /* Lookahead split: each chunk starts with its own delimiter (<h3> or <hr>).
     The first element may be an empty string if body starts right at a <h3>. */
  var rawChunks = body.length ? body.split(/(?=<h3[\s>])|(?=<hr[\s\/>])|(?=<hr>)/i) : [];

  /* ── 4. Classify chunks and restore <details> placeholders ───────────── */
  function restoreDetails(str) {
    return str.replace(/\x00D\d+\x00/g, function(tok) {
      return detailsMap[tok] !== undefined ? detailsMap[tok] : tok;
    });
  }

  var columns = [];
  /* An *** with nothing after it before the next ### (a section divider in the
     Markdown) would become an empty bare column — a blank gap in landscape. It
     is dropped, and the next column is marked "ruled" so portrait still draws
     the divider above it. */
  var ruleNext = false;
  function pushColumn(col) {
    if ((col.type === 'bare' || col.type === 'archived-bare') && !col.body.trim()) {
      ruleNext = true;
      return;
    }
    col.ruled = ruleNext;
    ruleNext = false;
    columns.push(col);
  }
  rawChunks.forEach(function(chunk) {
    if (!chunk.trim()) return;
    var embedCount = (chunk.match(/data-flickr-embed/g) || []).length;
    var h3Match = chunk.match(/^<h3([^>]*)>([\s\S]*?)<\/h3>/i);
    if (h3Match) {
      /* Labeled column: extract label text, body is everything after </h3> */
      var idMatch = h3Match[1].match(/\sid="([^"]*)"/i);
      pushColumn({
        type: 'labeled',
        id: idMatch ? idMatch[1] : '',
        label: h3Match[2],
        body: restoreDetails(chunk.slice(h3Match[0].length)),
        doubleEmbed: embedCount >= 2
      });
    } else {
      /* Bare column: strip the leading <hr> tag, rest is body */
      var hrMatch = chunk.match(/^<hr[^>]*\/?>/i);
      pushColumn({
        type: 'bare',
        body: restoreDetails(chunk.slice(hrMatch ? hrMatch[0].length : 0)),
        doubleEmbed: embedCount >= 2
      });
    }
  });
  /* ── 5. Build archive columns from extracted ARCHIVE blocks ─────────── */
  if (archiveChunks.length > 0) {
    var archiveHtml = archiveChunks.join('\n');

    /* Protect any <details> inside archive content */
    archiveHtml = archiveHtml.replace(/<details[\s\S]*?<\/details>/gi, function(m) {
      var tok = '\x00D' + detailsIdx + '\x00';
      detailsMap[tok] = m;
      detailsIdx++;
      return tok;
    });

    /* Split archive into chunks using same rules as main content */
    var archiveRaw = archiveHtml.split(/(?=<h3[\s>])|(?=<hr[\s\/>])|(?=<hr>)/i);

    /* Add toggle column (a pending divider carries over to the first archived column) */
    columns.push({ type: 'archive-toggle' });

    /* Add archive columns */
    archiveRaw.forEach(function(chunk) {
      if (!chunk.trim()) return;
      var embedCount = (chunk.match(/data-flickr-embed/g) || []).length;
      var h3Match = chunk.match(/^<h3[^>]*>([\s\S]*?)<\/h3>/i);
      if (h3Match) {
        pushColumn({
          type: 'archived',
          label: h3Match[1],
          body: restoreDetails(chunk.slice(h3Match[0].length)),
          doubleEmbed: embedCount >= 2
        });
      } else {
        var hrMatch = chunk.match(/^<hr[^>]*\/?>/i);
        pushColumn({
          type: 'archived-bare',
          body: restoreDetails(chunk.slice(hrMatch ? hrMatch[0].length : 0)),
          doubleEmbed: embedCount >= 2
        });
      }
    });
  }

  return { preamble: restoreDetails(preamble), columns: columns };
}

/* Boxes the last two items of a column body, so that when the body wraps into more columns
   in landscape the last item never stands alone there (horizoncolumns.css). Handles a body
   ending in a <ul> (its last two <li> move into a <ul> of their own) or in two paragraphs;
   any other body is returned unchanged. To let the last item stand alone, end the column
   with an HTML comment. */
function pairLastItems(body) {
  var html = body.trimEnd();

  if (/<\/ul>$/i.test(html)) {
    var open = html.toLowerCase().lastIndexOf('<ul');
    var list = html.slice(open);
    if (/<ol[\s>]/i.test(list) || list.match(/<\/ul>/gi).length > 1) return body; /* nested lists */
    var items = Array.from(list.matchAll(/<li[\s>]/gi), function(m) { return m.index; });
    if (items.length < 2 || (items.length === 2 && !html.slice(0, open).trim())) return body;
    var at = items[items.length - 2];
    return html.slice(0, open) +
      (items.length > 2 ? list.slice(0, at) + '</ul>' : '') +
      '<ul class="hcol-last-pair">' + list.slice(at);
  }

  var pair = html.match(/<p[\s>](?:(?!<p[\s>])[\s\S])*<\/p>\s*<p[\s>](?:(?!<p[\s>])[\s\S])*<\/p>$/i);
  if (pair && /^<p[\s>](?:(?!<\/p>)[\s\S])*<\/p>\s*<p[\s>](?:(?!<\/p>)[\s\S])*<\/p>$/i.test(pair[0]) &&
      html.slice(0, pair.index).trim()) {
    return html.slice(0, pair.index) + '<div class="hcol-last-pair">' + pair[0] + '</div>';
  }
  return body;
}

module.exports = { splitColumns, pairLastItems };

if (typeof hexo !== 'undefined') {
  hexo.extend.helper.register('split_columns', splitColumns);
  hexo.extend.helper.register('pair_last_items', pairLastItems);
}
