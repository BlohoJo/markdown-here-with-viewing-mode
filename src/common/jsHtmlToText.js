// Markdown Here with Viewing Mode — editor text extraction (MIT).
// MdhHtmlToText handles editor-specific markup, links and quoted replies first.
/* global DOMPurify */
(function() {
  'use strict';

  const paragraphs = new Set([
    'address', 'article', 'aside', 'blockquote', 'center', 'dd', 'dir', 'div',
    'dl', 'dt', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'ol', 'p',
    'pre', 'section', 'table', 'textarea', 'ul'
  ]);
  const lines = new Set(['br', 'caption', 'fieldset', 'legend', 'li', 'tr']);
  const layout = [...paragraphs, ...lines, 'tbody', 'tfoot', 'thead', 'th', 'td'];

  function htmlToText(html, {allowTrailingWhitespace = false} = {}) {
    // Only the structural elements affect line breaks. Decode entities in a
    // detached fragment, discard resource elements and never attach it.
    const fragment = DOMPurify.sanitize(html, {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS: layout,
      ALLOWED_ATTR: [],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false
    });
    const parts = [];

    function read(parent) {
      for (const node of parent.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          // Editors also use nonbreaking spaces for literal indentation.
          // Line boundaries are represented by tags in the normalized input.
          parts.push(node.data.replace(/[\r\n\u00a0]/g, ' '));
        }
        else if (node.nodeType === Node.ELEMENT_NODE) {
          const name = node.localName;
          const paragraph = paragraphs.has(name);
          if (paragraph) parts.push('\n\n');
          else if (lines.has(name)) parts.push('\n');
          else if ((name === 'td' || name === 'th') && node.previousElementSibling) parts.push('\t');
          read(node);
          if (paragraph) parts.push('\n\n');
        }
      }
    }

    read(fragment);
    // Preserve leading indentation and Markdown's two-space hard line breaks.
    const text = parts.join('').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
    return allowTrailingWhitespace ? text : text.split('\n').map(line => line.trimEnd()).join('\n');
  }

  if (typeof module !== 'undefined') module.exports = htmlToText;
  else globalThis.htmlToText = htmlToText;
}());
