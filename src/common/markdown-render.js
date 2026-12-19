/*
 * Copyright Adam Pritchard 2013
 * MIT License : https://adampritchard.mit-license.org/
 */

// Keep all fork customizations outside the released Marked distribution.
// This also works in Chromium's background worker, where there is no DOM.
(function() {
'use strict';

function escapeHtml(value) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function anchorName(text) {
  return escapeHtml(text).toLowerCase().replace(/[^\w]+/g, '-');
}

// Apply typography only to prose, never code, URLs, or TeX.
function smartText(text) {
  return text
    .replace(/<-->/g, '↔').replace(/<--/g, '←').replace(/-->/g, '→')
    .replace(/<==>/g, '⇔').replace(/<==/g, '⇐').replace(/==>/g, '⇒')
    .replace(/--/g, '—')
    .replace(/(^|[-—/(\[{"\s])'/g, '$1‘').replace(/'/g, '’')
    .replace(/(^|[-—/(\[{‘\s])"/g, '$1“').replace(/"/g, '”')
    .replace(/\.\.\./g, '…');
}

function mathExtension(template) {
  return {
    name: 'inlineMath',
    level: 'inline',
    start(src) { return src.indexOf('$'); },
    tokenizer(src) {
      const match = /^\$([^\s$](?:[^$]*[^\s$])?)\$/.exec(src);
      if (match) return { type: 'inlineMath', raw: match[0], text: match[1] };
    },
    renderer({text}) {
      // Use one replacement pass so the formula cannot introduce placeholders
      // or break out of the template's quoted attributes.
      return template.replace(/\{(url)?mathcode\}/gi, (_, url) =>
        url ? encodeURIComponent(text).replace(/'/g, '%27') : escapeHtml(text));
    }
  };
}

function markdownRender(mdText, userprefs, marked, hljs, viewing = false) {
  // Marked keeps registered extensions on its instance. In particular, a draft
  // with TeX enabled must never turn it on for the next received message.
  const parser = new marked.Marked();
  const anchors = !viewing && userprefs['header-anchors-enabled'];
  if (!viewing && userprefs['math-enabled'] && userprefs['math-value']) {
    parser.use({ extensions: [mathExtension(userprefs['math-value'])] });
  }
  if (anchors) {
    // Support Markdown Here's legacy [label](#Heading with spaces) syntax.
    parser.use({ tokenizer: {
      link(src) {
        const match = /^\[([^\[\]\n]*)\]\((#[^()"'\n]+)\)/.exec(src);
        if (!match || !match[2].includes(' ')) return false;
        return { type: 'link', raw: match[0], href: match[2], text: match[1],
          tokens: this.lexer.inlineTokens(match[1]) };
      }
    } });
  }

  class Renderer extends marked.Renderer {
    text(token) {
      if (token.tokens || token.type === 'escape') return super.text(token);
      if (token.escaped) return viewing ? escapeHtml(token.text) : token.text;
      return super.text({ ...token, text: smartText(token.text) });
    }

    html(token) {
      return viewing ? escapeHtml(token.text) : super.html(token);
    }

    image(token) {
      return viewing ? escapeHtml(token.text || '[image]') : super.image(token);
    }

    heading(token) {
      if (viewing) return super.heading(token);
      const name = anchorName(token.text);
      const text = this.parser.parseInline(token.tokens);
      const tag = 'h' + token.depth;
      const start = anchors ? '<' + tag + '><a href="#" name="' + name + '"></a>'
                            : '<' + tag + ' id="' + name + '">';
      return start + text + '</' + tag + '>\n';
    }

    link(token) {
      let { href } = token;
      if (viewing) {
        // The content script also checks the decoded protocol after sanitizing.
        return /^(?:https?:\/\/|mailto:)/i.test(href)
          ? super.link(token) : this.parser.parseInline(token.tokens);
      }
      if (anchors && href.startsWith('#')) {
        href = '#' + anchorName(href.slice(1));
      }
      else if (href && !href.startsWith('#') && !href.includes(':')) {
        href = 'https://' + href;
      }
      return super.link({ ...token, href });
    }

    code(token) {
      const language = token.lang?.trim().split(/\s+/, 1)[0].toLowerCase();
      if (!language) return super.code(token).trimEnd();
      if (hljs.getLanguage(language)) {
        const text = hljs.highlight(token.text, {language, ignoreIllegals: true}).value;
        token = { ...token, text, escaped: true };
      }
      // Let Marked escape unknown code and the language attribute.
      return super.code(token).replace('<code class="language-', '<code class="hljs language-');
    }
  }

  return parser.parse(mdText, {
    renderer: new Renderer(),
    gfm: true,
    breaks: !!userprefs['gfm-line-breaks-enabled']
  });
}

const MarkdownRender = { markdownRender };
if (typeof module !== 'undefined') module.exports = MarkdownRender;
else globalThis.MarkdownRender = MarkdownRender;
})();
