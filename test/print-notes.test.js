'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { addPrintNotes } = require('../scripts/print-notes.js');

const PAGE = 'https://example.com/2026-01/Post/';
const notes = html => [...html.matchAll(/print-notes__url">([^<]*)</g)].map(m => m[1]);

test('numbers links in order, same URL same number, resolves relative ones', () => {
  const html = addPrintNotes('<p><a href="/a">A</a> <a href= "b/">B</a> <a href=/a>again</a></p>', PAGE);
  assert.deepEqual([...html.matchAll(/<\/a><sup class="print-note-ref">(\d+)<\/sup>/g)].map(m => m[1]), ['1', '2', '1']);
  assert.deepEqual(notes(html), ['https://example.com/a', 'https://example.com/2026-01/Post/b/']);
});

test('skips anchors, mail, icons, photo links, EXIF, navs and URLs as text', () => {
  const html = '<a href="#x">x</a><a href="mailto:a@b.c">m</a><a href="/i" class="icon">i</a>' +
    '<a href="/p"><img src="p.avif"></a><small class="exif exif-left"><a href="/e">e</a></small>' +
    '<nav><a href="/n">n</a></nav><a href="https://example.com/u">https://example.com/u</a>';
  assert.equal(addPrintNotes(html, PAGE), html);
});

test('citations take the number themselves; titles are listed', () => {
  const html = addPrintNotes('<a href="/a" title="T &amp; U">A</a><sup><a href="/c">1</a>,<a href="/d">3</a></sup>', PAGE);
  assert.match(html, /<sup><a href="\/c"><span class="print-note-cite">1<\/span><span class="print-note-ref">2<\/span><\/a>,<a href="\/d">3<\/a><\/sup>/);
  assert.match(html, /<span class="print-notes__title">T &amp; U<\/span> /);
});

test('the list goes before the post meta, breadcrumb or comments', () => {
  const html = addPrintNotes('<p><a href="/a">A</a></p><p class="post-meta"><a href="/tags/x">x</a></p>', PAGE);
  assert.match(html, /<\/section><p class="post-meta"><a href="\/tags\/x">/);
});
