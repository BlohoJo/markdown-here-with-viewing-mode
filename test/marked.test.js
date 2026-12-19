'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const marked = require('../src/common/marked.js');
const hljs = require('../src/common/highlightjs/highlight.js');
const { markdownRender } = require('../src/common/markdown-render.js');

const render = (text, prefs = {}, viewing = false) =>
  markdownRender(text, prefs, marked, hljs, viewing);
const math = {
  'math-enabled': true,
  'math-value': '<img src="https://math.example/{urlmathcode}" alt="{mathcode}">'
};

test('TeX support is local to an enabled draft and skips code and escaped dollars', () => {
  const draft = render('Math $x$ and $a+b$ plus `$c$` and \\$10', math);
  assert.equal(draft, '<p>Math <img src="https://math.example/x" alt="x"> and ' +
    '<img src="https://math.example/a%2Bb" alt="a+b"> plus <code>$c$</code> and $10</p>\n');
  assert.equal(render('$x$', math, true), '<p>$x$</p>\n');
  assert.equal(render('$x$'), '<p>$x$</p>\n');
  assert.equal(marked.parse('$x$'), '<p>$x$</p>\n');
});

test('embedded formulas cannot add HTML attributes or expand template placeholders twice', () => {
  const draft = render('$a" title="b&{urlmathcode}$', math);
  assert.equal(draft, '<p><img src="https://math.example/a%22%20title%3D%22b%26%7Burlmathcode%7D"' +
    ' alt="a&quot; title=&quot;b&amp;{urlmathcode}"></p>\n');
});

test('image descriptions and raw HTML are inert when reading Gmail', () => {
  const view = render('![<b>logo</b>](https://images.example/logo)\n\n' +
    '<img src="https://images.example/badge">', math, true);
  assert.ok(view.includes('&lt;b&gt;logo&lt;/b&gt;'));
  assert.ok(view.includes('&lt;img src='));
  assert.doesNotMatch(view, /<img|<b>|images\.example\/logo/);
});

test('draft links and legacy heading anchors still work alongside optional line breaks', () => {
  const prefs = {'header-anchors-enabled': true, 'gfm-line-breaks-enabled': true};
  assert.equal(render('# My Title\n\n[Jump](#My Title)\n[Example](example.org)', prefs),
    '<h1><a href="#" name="my-title"></a>My Title</h1>\n' +
    '<p><a href="#my-title">Jump</a><br><a href="https://example.org">Example</a></p>\n');
  assert.equal(render('one\ntwo'), '<p>one\ntwo</p>\n');
});

test('smart punctuation preserves literal code and fenced language highlighting', () => {
  assert.equal(render('Adam\'s "text" --> <-- <--> ==> <== <==> -- ... `a-->b`'),
    '<p>Adam’s “text” → ← ↔ ⇒ ⇐ ⇔ — … <code>a--&gt;b</code></p>\n');
  assert.match(render('```SQL\nSELECT 1\n```'), /class="hljs language-SQL"><span class="hljs-keyword">SELECT/);
  assert.match(render('```unknown\n<example>\n```'), /class="hljs language-unknown">&lt;example&gt;/);
});
