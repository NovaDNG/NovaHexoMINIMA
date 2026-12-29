'use strict';

// css() puts a hash of the file in its URL. Browsers keep /css/ for a year
// (source/_headers), so a changed file needs a new URL. font.css changes once
// more after the pages are rendered: cjk-font-subset.js puts that hash in.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function versionCss(html, file, dirs) {
  const source = dirs.map(dir => path.join(dir, file)).find(candidate => fs.existsSync(candidate));
  const version = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex').slice(0, 8);
  return html.replace('.css"', `.css?v=${version}"`);
}

module.exports = { versionCss };

if (typeof hexo !== 'undefined') {
  const css = hexo.extend.helper.get('css');
  hexo.extend.helper.register('css', function (file) {
    return versionCss(css.call(this, file), file, [hexo.source_dir, path.join(hexo.theme_dir, 'source')]);
  });
}
