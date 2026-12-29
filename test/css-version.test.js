'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { versionCss } = require('../scripts/css-version.js');

test('the URL carries a version that changes with the file', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'css-version-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));

  const version = content => {
    fs.writeFileSync(path.join(dir, 'a.css'), content);
    const html = versionCss('<link rel="stylesheet" href="/css/a.css">', 'a.css', [dir]);
    return html.match(/^<link rel="stylesheet" href="\/css\/a\.css\?v=([0-9a-f]{8})">$/)[1];
  };
  assert.equal(version('a{}'), version('a{}'));
  assert.notEqual(version('a{}'), version('b{}'));
});
