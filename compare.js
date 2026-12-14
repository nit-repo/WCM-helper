/* compare.js — brief versus built page.
 *
 * Takes the brief and the HTML of the page that got built from it, and
 * reports where they differ across five categories: metadata, body text,
 * images, links and structure.
 *
 * Extraction is regex over the markup rather than a DOM parse, because the
 * same code has to run in the browser and under node in the tests, and
 * DOMParser does not exist in node. That handles well-formed markup and can
 * be fooled by exotic cases — a deviation it cannot see is worse than one it
 * invents, so where it is unsure it reports rather than stays quiet.
 *
 * Comparison is verbatim after normalising: whitespace collapsed, curly
 * quotes straightened, nbsp folded. Anything left over is a real difference
 * for a human to judge. Output always carries the original text, never the
 * normalised form.
 *
 * Runs in the browser (window.BriefCompare) and in Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./brief.js'));
  else root.BriefCompare = factory(root.BriefShared);
}(typeof self !== 'undefined' ? self : this, function (Brief) {
  'use strict';

  // ─── NORMALISING ─────────────────────────────────────────────────────────
  // Two strings mean the same thing if they differ only by the punctuation a
  // CMS rewrites on its way to the page. Case is NOT folded — a changed
  // capital in a heading is a real deviation.

  function decodeEntities(s) {
    return String(s)
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;|&apos;|&rsquo;|&lsquo;/gi, "'")
      .replace(/&ldquo;|&rdquo;/gi, '"')
      .replace(/&mdash;/gi, '—')
      .replace(/&ndash;/gi, '–')
      .replace(/&trade;/gi, '™')
      // &reg; was missing while &trade; was here, so a brief writing the
      // registered mark never matched a page rendering the entity.
      .replace(/&reg;/gi, '\u00AE')
      .replace(/&copy;/gi, '\u00A9')
      .replace(/&deg;/gi, '\u00B0')
      .replace(/&hellip;/gi, '\u2026')
      .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
      .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(+n); });
  }

  function normalise(s) {
    return decodeEntities(s)
      .replace(/[\u2018\u2019\u201B]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u00A0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function same(a, b) { return normalise(a) === normalise(b); }

  // Keywords are a set, not a sentence. A brief writes them one per bullet and
  // the page renders them comma-joined with no spaces, so comparing the two as
  // strings called a correct list a difference. Separator and order noise is
  // not a defect; a missing or extra keyword still is.
  function termsOf(v) {
    return normalise(v).split(',').map(function (t) { return t.trim(); })
      .filter(Boolean).sort().join('|');
  }
  function sameList(a, b) { return termsOf(a) === termsOf(b); }

  // ─── ROWS AND CELLS ──────────────────────────────────────────────────────
  // Quote-aware splitting, section grouping and provenance moved to brief.js
  // once engine.js and filler.js turned out to need the exact same parse —
  // see brief.js for why. Local aliases so the rest of this file reads the
  // same as before the move.

  var splitRows = Brief.splitRows;
  var sectionsByRow = Brief.sectionsByRow;
  var want = Brief.want;

  // ─── URL IDENTITY ────────────────────────────────────────────────────────
  // The same page has different URLs in every environment: preview vs www,
  // .aspx on Tridion vs extensionless on AEM. Comparing those raw makes every
  // link a false deviation, which buries the ones that matter. Reduce both
  // sides to a path and compare that; a difference that lives only in the
  // host or the extension is an environment difference, not a defect.

  function pathOf(url) {
    var s = String(url == null ? '' : url).trim();
    s = s.replace(/#.*$/, '');
    s = s.replace(/^https?:\/\//i, '');
    var slash = s.indexOf('/');
    var head = slash === -1 ? s : s.slice(0, slash);
    if (/^[^/]*\./.test(head)) s = slash === -1 ? '/' : s.slice(slash);
    s = s.replace(/\.(aspx|html?|jsp)(?=$|\?)/i, '');
    // Tridion serves a directory page as index.aspx where AEM serves it
    // extensionless — the same page, either side of the migration.
    s = s.replace(/\/(index|default)(?=$|\?)/i, '');
    s = s.replace(/\/+$/, '');
    return (s || '/').toLowerCase();
  }

  function samePath(a, b) { return pathOf(a) === pathOf(b); }

  // pathOf() above deliberately discards the host — that is what makes a
  // preview host and a live host the same page for path comparison. Picking
  // a brief needs the opposite: a localization brief declares a market, not
  // a path, so its evidence is the host a market's domain resolves to.
  function pageHost(url) {
    var s = String(url == null ? '' : url).trim().replace(/^https?:\/\//i, '');
    var slash = s.indexOf('/');
    var host = slash === -1 ? s : s.slice(0, slash);
    return host.toLowerCase().replace(/^www\./, '');
  }

  // A link into the CME editor rather than to a published page. The first
  // pattern this shipped with matched neither real CME URL: the new UI opens
  // web-cms.kone.com/ui/editor/page?activeItem=…, the old one
  // web-cms.kone.com/WebUI/item.aspx?tcm=…, so the defect it exists to catch
  // went unreported on both.
  var DEFAULT_EDITOR_LINK = 'web-cms\\.kone\\.com|/ui/editor/(item|page)\\?|/WebUI/item\\.aspx';

  function editorLinkRe(cfg) {
    return new RegExp((cfg && cfg.editorLinkPattern) || DEFAULT_EDITOR_LINK, 'i');
  }

  // ─── ASSET IDENTITY ──────────────────────────────────────────────────────
  // A brief names an asset ("KONE_Feat_Handrail_B_Landscape-004"); the page
  // carries a DAM or Scene7 embed URL that may be cropped, renamed with a
  // variant suffix, or hung with preset parameters. Match on the identity
  // underneath rather than the string.

  function assetIdentity(value, variantPattern) {
    var v = String(value == null ? '' : value).trim();
    v = v.replace(/[?#].*$/, '');
    v = v.split('/').pop();
    // A filename with a space in it arrives percent-encoded in the src and
    // plain in the brief, so "Graphic 1" resolved to graphic1 while the page's
    // own "Graphic%201.jpg" resolved to graphic201 and the two never matched.
    // Malformed encoding is left exactly as it came.
    try { v = decodeURIComponent(v); } catch (e) { /* not valid encoding: keep as-is */ }
    // Scene7 names the rendition after the asset, separated by a colon:
    // "Monospace100_img_1-1:760x428(16-9)". The preset is delivery, not
    // identity, and a brief names the asset without it.
    v = v.replace(/:.*$/, '');
    v = v.replace(/\.(jpe?g|png|webp|gif|svg|avif)$/i, '');
    v = v.replace(new RegExp(variantPattern || '[-_](\\d{1,2}|crop|thumb|small|large|mobile|desktop)$', 'i'), '');
    return v.toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  // ─── HTML EXTRACTION ─────────────────────────────────────────────────────

  var CHROME_RE = /<(nav|header|footer|script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi;

  // The leading (?:^|[\s]) matters: without it, a search for "src" happily
  // matches inside "data-src", which is how a lazy-loading placeholder and the
  // real image can swap places depending on attribute order.
  function attr(tag, name) {
    var m = new RegExp('[\\s]' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
    if (!m) return '';
    return decodeEntities(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
  }

  // A lazy-loaded image carries the placeholder in src and the real asset in
  // data-src. Prefer whichever actually names an asset.
  var PLACEHOLDER_RE = /ajax-loader|\bloader\b|\bblank\.|\bspacer\.|data:image\/gif|1x1\./i;

  function imageSrc(tag) {
    var src = attr(tag, 'src');
    var lazy = attr(tag, 'data-src') || attr(tag, 'data-original') || attr(tag, 'data-lazy-src');
    if (!src) return lazy;
    if (lazy && PLACEHOLDER_RE.test(src)) return lazy;
    return src;
  }

  function safeAnchor(attrs, label, cfg) {
    if (/\b(?:aria-expanded|aria-controls|data-toggle|data-bs-toggle|role\s*=\s*["']?(?:button|tab))/i.test(attrs)) return true;
    var patterns = (cfg && cfg.safeAnchorLabels) ||
      ['back to top', 'top of page', 'skip to', 'voltar ao topo', 'scroll to top'];
    var text = normalise(label).toLowerCase();
    if (!text) return false;
    return patterns.some(function (p) { return text.indexOf(String(p).toLowerCase()) !== -1; });
  }

  // ─── INTERNAL PATHS ──────────────────────────────────────────────────────
  // An AEM content path (/content/frontlines/…, /content/experience-fragments/…)
  // or an author-host URL on a published page: a visitor gets a 404, or a
  // sign-in page, and the link exposes the repository layout. Not every
  // /content/ path is one: the DAM serves real assets from /content/dam/,
  // client libraries come from /etc.clientlibs/, and a jcr:content or
  // _jcr_content path is a component's own endpoint (a form's action, a
  // model.json) rather than a page a visitor is sent to.
  function internalPath(url) {
    var s = String(url == null ? '' : url).trim();
    if (!s) return false;
    var host = /^(?:https?:)?\/\/([^/?#]*)/i.exec(s);
    if (host && /author|adobeaemcloud/i.test(host[1])) return true;
    var path = s.replace(/^(?:https?:)?\/\/[^/?#]*/i, '').replace(/[?#][\s\S]*$/, '');
    if (!/^\/content\//i.test(path)) return false;
    if (/^\/content\/dam\//i.test(path) || /\/etc\.clientlibs\//i.test(path) ||
        /jcr:content|_jcr_content/i.test(path) || path.indexOf(':') !== -1) return false;
    return true;
  }

  // ─── TEASER CARDS ────────────────────────────────────────────────────────
  // An AEM teaser card ends in a "Learn more" with an arrow. Published, it is
  // wrapped in a link:
  //
  //   <div class="cmp-teaser__more"><a class="cmp-teaser__link" href="/en-us/…">
  //     <div class="cmp-teaser__more--inner"><p>Learn more</p><span aria-hidden="true"><button …arrow-right…>
  //
  // When the page it pointed to is unpublished, AEM's link checker strips
  // the <a> on publish and keeps everything inside it: the card still says
  // "Learn more" and still shows the arrow, and nothing happens on a click.
  // No crawler sees it — there is no broken link, only a missing one. Read
  // by structure, not by the words, so it works in every language. Offsets
  // are into the whole page, header and footer included.

  // hasClass (a whole class token) is declared with the form readers below.

  function blankInert(html) {
    return String(html).replace(/<!--[\s\S]*?-->|<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi,
      function (m) { return m.replace(/[^\n]/g, ' '); });
  }

  function realHref(href) {
    return !!href && href !== '#' && !/^javascript:/i.test(href);
  }

  // Every element whose class list carries cls (as a whole token), with
  // where it opens and closes.
  function elementsWithClass(html, cls, from, to) {
    var out = [], re = /<([a-z][a-z0-9]*)\b[^>]*>/gi, m;
    re.lastIndex = from || 0;
    var stop = to == null ? html.length : to;
    while ((m = re.exec(html)) !== null && m.index < stop) {
      if (m[0].indexOf(cls) === -1 || !hasClass(m[0], cls)) continue;
      var name = m[1].toLowerCase();
      var end = VOID_TAG_RE.test(m[0]) ? m.index + m[0].length : elementEnd(html, name, m.index);
      out.push({ name: name, tag: m[0], start: m.index, innerStart: m.index + m[0].length, end: end });
    }
    return out;
  }

  function innerOf(html, el) {
    var close = html.lastIndexOf('</', el.end - 1);
    return html.slice(el.innerStart, close > el.innerStart ? close : el.end);
  }

  var ARROW_RE = /<button\b[^>]*\bkone-icon-button--icon-arrow-right\b[^>]*>/gi;
  var BLOCK_OPEN_RE = /<(div|p|span|li)\b[^>]*>/gi;

  function teasersIn(html) {
    var scan = blankInert(html);
    var anchors = [], am, are = /<a\b[^>]*>/gi;
    while ((am = are.exec(scan)) !== null) {
      var href = attr(am[0], 'href');
      anchors.push({ start: am.index, end: elementEnd(scan, 'a', am.index), href: href, real: realHref(href) });
    }
    function wrapping(pos) {
      return anchors.filter(function (a) { return a.real && a.start < pos && pos < a.end; })[0] || null;
    }
    function inside(from, to) {
      return anchors.filter(function (a) { return a.start >= from && a.start < to; });
    }

    var out = [], ranges = [];
    elementsWithClass(scan, 'cmp-teaser').forEach(function (t) {
      // A teaser inside a teaser is read with its outer card.
      if (ranges.some(function (r) { return t.start > r.start && t.start < r.end; })) return;
      ranges.push(t);
      var title = elementsWithClass(scan, 'cmp-teaser__title', t.innerStart, t.end)[0];
      var more = elementsWithClass(scan, 'cmp-teaser__more', t.innerStart, t.end)[0] || null;
      var label = more && (elementsWithClass(scan, 'cmp-teaser__more--inner', more.innerStart, more.end)[0] || more);
      // The arrow and its icon are decoration; the words are the label.
      var linkText = label ? stripTags(innerOf(scan, label)
        .replace(/<(button|svg)\b[\s\S]*?<\/\1>/gi, ' ')) : '';
      var arrow = false;
      if (more) { ARROW_RE.lastIndex = 0; arrow = ARROW_RE.test(innerOf(scan, more)); }
      var link = null, hrefless = false;
      if (more) {
        var own = inside(more.start, more.end);
        link = wrapping(more.start) || own.filter(function (a) { return a.real; })[0] || null;
        hrefless = !link && own.length > 0;
      }
      if (!link) {
        // A card linked from its title or image instead still goes somewhere.
        link = inside(t.start, t.end).filter(function (a) { return a.real; })[0] || wrapping(t.start);
      }
      out.push({
        kind: 'teaser',
        id: attr(t.tag, 'id') || null,
        heading: title ? stripTags(innerOf(scan, title)) || null : null,
        linkText: linkText || null,
        href: link ? link.href : null,
        // The card promises a destination — words or an arrow in its "more"
        // row — and nothing around or inside that row is a link.
        dead: !!more && (!!linkText || arrow) && !wrapping(more.start) &&
          !inside(more.start, more.end).some(function (a) { return a.real; }),
        hrefless: hrefless,
        at: t.start,
        moreAt: more ? more.start : null
      });
    });

    // The same arrow outside any card: decorative (tabindex -1, or inside an
    // aria-hidden wrapper), so it only ever meant "this is a link" — and
    // nothing around it is one.
    var m;
    ARROW_RE.lastIndex = 0;
    while ((m = ARROW_RE.exec(scan)) !== null) {
      var pos = m.index;
      if (ranges.some(function (r) { return pos > r.start && pos < r.end; }) || wrapping(pos)) continue;
      var decorative = /\btabindex\s*=\s*["']?-1\b/i.test(m[0]) ||
        /aria-hidden\s*=\s*["']true["'][^>]*>\s*$/i.test(scan.slice(Math.max(0, pos - 300), pos));
      if (!decorative) continue;
      out.push({ kind: 'arrow', id: null, heading: null, linkText: arrowLabel(scan, pos), href: null,
        dead: true, hrefless: false, at: pos, moreAt: pos });
    }
    return out.sort(function (a, b) { return a.at - b.at; });
  }

  // The words an orphaned arrow sits beside: the text of the nearest block
  // around it that has any.
  function arrowLabel(scan, pos) {
    var from = Math.max(0, pos - 3000), openers = [], m;
    BLOCK_OPEN_RE.lastIndex = 0;
    var before = scan.slice(from, pos);
    while ((m = BLOCK_OPEN_RE.exec(before)) !== null) openers.push({ name: m[1].toLowerCase(), at: from + m.index });
    for (var i = openers.length - 1, tried = 0; i >= 0 && tried < 8; i--) {
      var end = elementEnd(scan, openers[i].name, openers[i].at);
      if (end <= pos) continue;
      tried++;
      var text = stripTags(scan.slice(openers[i].at, end).replace(/<button\b[\s\S]*?<\/button>/gi, ' '));
      if (text) return text.length > 80 ? text.slice(0, 77).replace(/\s+\S*$/, '') + '…' : text;
    }
    return null;
  }

  // ─── COMPONENTS ──────────────────────────────────────────────────────────
  // Tridion prints what it authored. A content block is a <section> carrying a
  // module-<name> class and an item id, and every authored field inside it
  // carries its CMS field path in a comment, repeat index included:
  //
  //   <section class="module module-faq" id="item-142402">
  //     <!-- Start Component Field: {"XPath":"tcm:Content/custom:Accordion/custom:items[1]/custom:title"} -->
  //
  // So "the first item in the FAQ" is not something to infer from class-name
  // guessing or to count by hand — the page states it. Reading it is what lets
  // a finding say where it lives instead of quoting a brief row number back.

  function classesOf(tag) {
    var cls = attr(tag, 'class');
    return cls ? cls.split(/\s+/).filter(function (c) { return c; }) : [];
  }

  var VOID_TAG_RE = /^<(br|img|input|hr|meta|link|source|area|base|col|embed|param|track|wbr)\b/i;

  // The end of the element opening at openIndex, counting opens against closes
  // of the same tag rather than stopping at the first close. Modules are
  // <section> and do not nest today; a lazy [\s\S]*? would still be one
  // template change away from closing on the wrong tag.
  function elementEnd(html, tagName, openIndex) {
    var re = new RegExp('<(/?)' + tagName + '\\b', 'gi');
    re.lastIndex = openIndex;
    var depth = 0, m;
    while ((m = re.exec(html)) !== null) {
      if (m[1]) {
        depth--;
        if (depth === 0) {
          var close = html.indexOf('>', m.index);
          return close === -1 ? html.length : close + 1;
        }
      } else depth++;
    }
    return html.length;
  }

  var FIELD_RE = /<!--\s*Start Component Field:\s*\{[^}]*"XPath"\s*:\s*"([^"]+)"[^}]*\}\s*-->/gi;

  // tcm:Content/custom:Accordion/custom:items[1]/custom:title -> Accordion/items[1]/title
  function fieldPath(xpath) {
    return String(xpath)
      .replace(/^tcm:Content\//i, '')
      .split('/')
      .map(function (s) { return s.replace(/^custom:/i, ''); })
      .join('/');
  }

  // The value sits either side of the comment depending on the template: after
  // it for a heading or a rich-text block, before it for a button or link
  // label. Take what follows to the end of the enclosing element; when that is
  // empty, take what precedes back to the previous tag. Both shapes are on the
  // real page, which is why this reads both ways rather than picking one.
  function fieldValueAfter(html, from) {
    var depth = 0, i = from, out = '';
    while (i < html.length) {
      var lt = html.indexOf('<', i);
      if (lt === -1) { out += html.slice(i); break; }
      out += html.slice(i, lt);
      var isComment = html.substr(lt, 4) === '<!--';
      if (!isComment) {
        if (html.charAt(lt + 1) === '/') {
          if (depth === 0) break;
          depth--;
        } else if (!VOID_TAG_RE.test(html.slice(lt, lt + 12))) {
          var tagEnd = html.indexOf('>', lt);
          if (tagEnd === -1 || html.charAt(tagEnd - 1) !== '/') depth++;
        }
      }
      var gt = isComment ? html.indexOf('-->', lt) + 2 : html.indexOf('>', lt);
      if (gt === -1 || gt < lt) break;
      i = gt + 1;
    }
    return normalise(stripTags(out));
  }

  function fieldValueBefore(html, commentStart) {
    var prevGt = html.lastIndexOf('>', commentStart);
    if (prevGt === -1) return '';
    return normalise(html.slice(prevGt + 1, commentStart));
  }

  function fieldsIn(html, offset) {
    var out = [], m;
    FIELD_RE.lastIndex = 0;
    while ((m = FIELD_RE.exec(html)) !== null) {
      var after = fieldValueAfter(html, m.index + m[0].length);
      var value = after || fieldValueBefore(html, m.index);
      out.push({
        path: fieldPath(m[1]),
        value: value,
        at: offset + m.index
      });
    }
    return out;
  }

  // module-value-highlights -> "Value highlights"; module-faq -> "FAQ". Short
  // slugs are acronyms on this estate (faq, cta), so they stay uppercase.
  function humanise(name, prefix) {
    var slug = name.indexOf(prefix) === 0 ? name.slice(prefix.length) : name;
    var words = slug.split('-').filter(function (w) { return w; });
    return words.map(function (w, i) {
      if (w.length <= 3) return w.toUpperCase();
      return i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
    }).join(' ');
  }

  function firstHeading(html) {
    var m = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html);
    return m ? stripTags(m[1]) : null;
  }

  // The CME id of the component, which is what opens it in Tridion. It is not
  // always inside its own section — on the carousel the comment sits before
  // the opening tag — so this is read when it is there and never assumed.
  function componentIdIn(html) {
    var m = /<!--\s*Start Component Presentation:\s*\{[^}]*"ComponentID"\s*:\s*"([^"]+)"/i.exec(html);
    return m ? m[1] : null;
  }

  // The CSS classes a live production page renders are the only structural
  // signal it carries — the Component Presentation/Field comments a CMS
  // preview page has are stripped before publish. tridionComponents (see
  // tridion-component-taxonomy.md) maps a set of classes co-occurring on a
  // section to the canonical Tridion component type that renders them, so a
  // locator can still say "Accordion" rather than only the CSS-derived label.
  // The most specific match wins (most classes required), so a broad key
  // like "accordion" never shadows a narrower "module module-faq" match.
  function tridionComponentOf(tokens, cfg) {
    var map = (cfg && cfg.tridionComponents) || {};
    var best = null, bestCount = 0;
    Object.keys(map).forEach(function (key) {
      var need = key.split(/\s+/).filter(function (t) { return t; });
      var allPresent = need.every(function (t) { return tokens.indexOf(t) !== -1; });
      if (allPresent && need.length > bestCount) { best = map[key]; bestCount = need.length; }
    });
    return best;
  }

  function modulesIn(regionHtml, cfg) {
    var prefix = (cfg && cfg.modulePrefix) || 'module-';
    var extra = (cfg && cfg.moduleClasses) || ['hero-banner'];
    var out = [], re = /<section\b[^>]*>/gi, m;
    while ((m = re.exec(regionHtml)) !== null) {
      var tokens = classesOf(m[0]);
      var name = tokens.filter(function (c) {
        return c.indexOf(prefix) === 0 || extra.indexOf(c) !== -1;
      })[0];
      if (!name) continue;
      var end = elementEnd(regionHtml, 'section', m.index);
      var inner = regionHtml.slice(m.index, end);
      out.push({
        name: name,
        label: humanise(name, prefix),
        // The item id is this page's anchor and nothing more: the same
        // component is a different number on every page, and three sections
        // on the real page carry none at all. It is a reference, never a name.
        id: attr(m[0], 'id') || null,
        componentId: componentIdIn(inner),
        // The canonical Tridion component type, from CSS alone. Distinct
        // from componentId (this page's per-instance CME id, only present
        // with markers) — this is the type, derivable even without markers.
        component: tridionComponentOf(tokens, cfg),
        heading: firstHeading(inner),
        start: m.index,
        end: end,
        text: stripTags(inner),
        fields: fieldsIn(inner, m.index)
      });
      re.lastIndex = end;
    }

    // A page carries two content-rivers and two multi-CTAs. Type alone cannot
    // tell them apart, so a module of a repeated type takes its position.
    var counts = {};
    out.forEach(function (mod) { counts[mod.name] = (counts[mod.name] || 0) + 1; });
    var seen = {};
    out.forEach(function (mod) {
      seen[mod.name] = (seen[mod.name] || 0) + 1;
      mod.ordinal = seen[mod.name];
      mod.ofType = counts[mod.name];
    });
    return out;
  }

  // Every KONE country site stamps a `var digitalData = {...};` script on
  // every page, naming the FormAssembly form it carries
  // (digitalData.page.pageInfo.FormAssemblyId). Scoped to the one <script>
  // that actually declares digitalData, then read with a targeted regex for
  // the one field this tool needs — never parsed as JS and never executed:
  // a page's own script content is untrusted input, read as data the same
  // way a <meta> tag already is.
  function digitalDataIn(html) {
    var sm = /<script\b[^>]*>([\s\S]*?var\s+digitalData\s*=[\s\S]*?)<\/script>/i.exec(html);
    if (!sm) return null;
    function field(name) {
      var m = new RegExp(name + '["\']?\\s*:\\s*["\']([^"\']*)["\']', 'i').exec(sm[1]) ||
        new RegExp(name + '["\']?\\s*:\\s*([\\w.-]+)', 'i').exec(sm[1]);
      return m && m[1] !== '' ? m[1] : null;
    }
    // The same script also states the page's indexing intent, which QA
    // checks against the page's own <meta name="robots">. Every key may be
    // absent; a script with none of them is still reported as present.
    return {
      formAssemblyId: field('FormAssemblyId'),
      pageID: field('pageID'),
      pageType: field('pageType'),
      indexOptions: field('indexOptions'),
      followLinksOptions: field('followLinksOptions')
    };
  }

  // ─── FORMASSEMBLY FORMS ON THE PAGE ──────────────────────────────────────
  // A FormAssembly form reaches a KONE page three ways, and a page may show
  // any of them:
  //   - AEM's integration component: a wrapper naming the form in
  //     data-target-id, and a <script src=".../publish/<id>"> that injects
  //     the form when the page loads (the real kone.ae page: no form markup
  //     at all in the served HTML);
  //   - a bare embed: that script, or an <iframe src=".../<id>">;
  //   - the rendered form itself (a pasted outerHTML, or a site that serves
  //     it): <form action="…tfaforms…" id="752">, its hidden tfa_dbFormId,
  //     and the div.wForm wrapper "752-WRPR".
  // One entry per form, every id each source carries kept apart, so the id
  // can be read whichever way the form arrived and the sources compared.

  function tfaIdFromUrl(url) {
    var m = /^https?:\/\/[^\/?#]*\btfaforms\.(?:net|com)\/(?:publish\/|rest\/forms\/view\/|forms\/view\/)?(\d+)(?:[\/?#]|$)/i.exec(String(url || '').trim());
    return m ? m[1] : null;
  }

  function hasClass(tag, cls) {
    return (' ' + attr(tag, 'class').split(/\s+/).join(' ') + ' ').indexOf(' ' + cls + ' ') !== -1;
  }

  // AEM's form layout switch shows one form per topic: topic buttons open
  // panels (aria-labelledby names the button), and a nested switch is driven
  // by a <select> whose <option value="N"> opens panel data-panel-index="N".
  function layoutPanels(src) {
    var out = [], re = /<div\b[^>]*>/gi, m;
    while ((m = re.exec(src)) !== null) {
      if (!hasClass(m[0], 'kone-form-layout-switch__panel')) continue;
      out.push({ start: m.index, end: elementEnd(src, 'div', m.index),
        labelledBy: attr(m[0], 'aria-labelledby'), index: attr(m[0], 'data-panel-index') });
    }
    return out;
  }

  function idPattern(id) { return String(id).replace(/[^\w-]/g, ''); }
  function cleanText(s) { return stripTags(decodeEntities(String(s))).replace(/\s+/g, ' ').trim(); }

  function panelLabel(src, p) {
    if (!p.labelledBy) return null;
    var t = new RegExp('<([a-z][a-z0-9]*)\\b[^>]*\\sid\\s*=\\s*["\']' + idPattern(p.labelledBy) + '["\'][^>]*>', 'i').exec(src);
    if (!t) return null;
    var name = t[1].toLowerCase(), inner = src.slice(t.index + t[0].length, elementEnd(src, name, t.index));
    if (name === 'select') {
      var o = new RegExp('<option\\b[^>]*\\bvalue\\s*=\\s*["\']' + idPattern(p.index) + '["\'][^>]*>([\\s\\S]*?)</option>', 'i').exec(inner);
      return o ? cleanText(o[1]) || null : null;
    }
    return name === 'label' || name === 'input' ? null : cleanText(inner) || null;
  }

  // "Customer service › Invoices": every panel around the form, outermost first.
  function topicOf(src, panels, at) {
    var names = panels.filter(function (p) { return at >= p.start && at < p.end; })
      .sort(function (a, b) { return a.start - b.start; })
      .map(function (p) { return panelLabel(src, p); }).filter(Boolean);
    return names.length ? names.join(' \u203a ') : null;
  }

  // What a screen-reader user meets in the form: every field a visitor fills
  // in needs a name — a <label for>, a wrapping <label>, or aria-label(ledby)
  // — and a <legend> that is empty announces a group with no name. Hidden
  // fields, buttons and the spam honeypot are not fields a visitor fills in.
  function accessibility(f, region) {
    var unlabelled = [], seen = {}, m;
    var labelFor = {}, lre = /<label\b[^>]*\bfor\s*=\s*["']([^"']+)["'][^>]*>/gi;
    while ((m = lre.exec(region)) !== null) labelFor[m[1]] = true;
    var wraps = [], wre = /<label\b[^>]*>/gi;
    while ((m = wre.exec(region)) !== null) wraps.push({ start: m.index, end: elementEnd(region, 'label', m.index) });
    var fre = /<(input|select|textarea)\b[^>]*>/gi;
    while ((m = fre.exec(region)) !== null) {
      var tag = m[0], type = (attr(tag, 'type') || '').toLowerCase(), name = attr(tag, 'name') || attr(tag, 'id') || m[1];
      if (m[1].toLowerCase() === 'input' && /^(hidden|submit|button|reset|image)$/.test(type)) continue;
      if (/hptext/i.test(name)) continue;
      var id = attr(tag, 'id');
      var named = (id && labelFor[id]) || attr(tag, 'aria-label') || attr(tag, 'aria-labelledby') ||
        wraps.some(function (w) { return m.index > w.start && m.index < w.end; });
      if (!named && !seen[name]) { seen[name] = true; unlabelled.push(name); }
    }
    var empty = 0, gre = /<legend\b[^>]*>([\s\S]*?)<\/legend>/gi;
    while ((m = gre.exec(region)) !== null) if (!cleanText(m[1])) empty++;
    f.unlabelled = unlabelled;
    f.emptyLegends = empty;
  }

  function formsIn(html) {
    html = String(html == null ? '' : html);
    // Comments and script bodies blanked, offsets kept: a commented-out or
    // templated form is not on the page. Script tags themselves stay, for
    // their src.
    var src = html.replace(/<!--[\s\S]*?-->/g, function (m) { return m.replace(/[^\n]/g, ' '); })
      .replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, function (m, a, b, c) { return a + b.replace(/[^\n]/g, ' ') + c; });
    var forms = [], m;
    function inside(f, at) { return at >= f.start && at < f.end; }
    function holder(at) {
      for (var i = 0; i < forms.length; i++) if (forms[i].embed === 'aem-component' && inside(forms[i], at)) return forms[i];
      return null;
    }
    function blank(start, end, embed) {
      return { start: start, end: end, embed: embed, provider: embed === 'aem-form' ? 'AEM' : embed === 'other' ? null : 'FormAssembly',
        formId: null, idSource: null, ids: {},
        formElementId: null, wrapperId: null, postHost: null, action: null, version: null, title: null,
        language: null, localization: null, submit: null, captcha: null, anchor: null, rendered: false,
        formPath: null, aemSite: null, koneCountry: null, businessType: null, leadSource: null, sourceIdentifier: null,
        recordTypeId: null, errorRedirect: null, steps: null, honeypot: null, topic: null, method: null,
        unlabelled: null, emptyLegends: null };
    }

    // 1. AEM's integration component.
    var aemRe = /<([a-z][a-z0-9-]*)\b[^>]*>/gi;
    while ((m = aemRe.exec(src)) !== null) {
      var tag = m[0];
      if (!/data-nc\s*=\s*["']FormAssemblyIntegration["']/i.test(tag) && !hasClass(tag, 'FormAssemblyIntegration__wrapper')) continue;
      var f = blank(m.index, elementEnd(src, m[1], m.index), 'aem-component');
      var target = attr(tag, 'data-target-id');
      if (/^\d+$/.test(target)) f.ids.targetId = target;
      forms.push(f);
      aemRe.lastIndex = f.end;
    }

    // 2. Embed scripts and iframes. Inside a component (or pointed at an
    // element inside one by data-qp-target-id) they belong to it; anywhere
    // else they are a form of their own. FormAssembly's support scripts
    // carry no id and are not a form.
    var embedRe = /<(script|iframe)\b[^>]*>/gi;
    while ((m = embedRe.exec(src)) !== null) {
      var url = attr(m[0], 'src'), id = tfaIdFromUrl(url);
      if (!id) continue;
      var kind = m[1].toLowerCase();
      var owner = holder(m.index);
      var qp = attr(m[0], 'data-qp-target-id');
      if (!owner && qp) {
        var ti = src.search(new RegExp('\\sid\\s*=\\s*["\']' + qp.replace(/[^\w-]/g, '') + '["\']'));
        if (ti !== -1) owner = holder(ti);
      }
      if (!owner) {
        owner = blank(m.index, m.index + m[0].length, kind === 'iframe' ? 'iframe' : 'script');
        forms.push(owner);
      }
      if (!owner.ids.publish) { owner.ids.publish = id; owner.scriptUrl = url; }
    }

    // 3. The rendered form: its <form>, the hidden tfa_dbFormId inside it,
    // and the div.wForm "<id>-WRPR" around it (or, in an abridged paste,
    // inside it).
    var wforms = [], claimed = {};
    var wRe = /<div\b[^>]*>/gi;
    while ((m = wRe.exec(src)) !== null) if (hasClass(m[0], 'wForm')) wforms.push({ at: m.index, tag: m[0], used: false });
    var formRe = /<form\b[^>]*>/gi;
    while ((m = formRe.exec(src)) !== null) {
      var fs = m.index, close = src.toLowerCase().indexOf('</form', fs);
      var fe = close === -1 ? src.length : close;
      var body = src.slice(fs, fe);
      var action = attr(m[0], 'action');
      if (!/tfaforms/i.test(action) && !/name\s*=\s*["']tfa_dbFormId["']/i.test(body)) continue;
      var w = wforms.filter(function (x) { return !x.used && x.at > fs && x.at < fe; })[0] ||
        wforms.filter(function (x) { return !x.used && x.at < fs; }).pop() || null;
      if (w) w.used = true;
      var regionStart = w ? Math.min(w.at, fs) : fs, region = src.slice(regionStart, fe);
      var rf = holder(fs);
      if (!rf) { rf = blank(regionStart, fe, 'markup'); forms.push(rf); }
      rf.rendered = true;
      claimed[fs] = true;
      accessibility(rf, region);
      var input = function (name) {
        var t = new RegExp('<input\\b[^>]*\\b(?:name|id)\\s*=\\s*["\']' + name + '["\'][^>]*>', 'i').exec(region);
        return t ? attr(t[0], 'value') || null : null;
      };
      var dbId = input('tfa_dbFormId');
      if (dbId) rf.ids.dbFormId = dbId;
      var elId = attr(m[0], 'id');
      if (elId) rf.formElementId = elId;
      if (/^\d+$/.test(elId)) rf.ids.formElement = elId;
      if (w) {
        rf.wrapperId = attr(w.tag, 'id') || null;
        var wm = /^(\d+)-WRPR$/i.exec(rf.wrapperId || '');
        if (wm) rf.ids.wrapper = wm[1];
        rf.language = attr(w.tag, 'data-language') || null;
      }
      rf.action = action || null;
      var hm = /^https?:\/\/([^\/?#]+)/i.exec(action || '');
      rf.postHost = hm ? hm[1].toLowerCase() : null;
      rf.version = input('tfa_dbVersionId');
      var tm = /<h3\b[^>]*\bclass\s*=\s*["'][^"']*\bwFormTitle\b[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i.exec(region);
      rf.title = tm ? stripTags(decodeEntities(tm[1])) || null : null;
      rf.submit = /<(?:input|button)\b[^>]*\bid\s*=\s*["']submit_button["']/i.test(region);
      rf.captcha = /\bid\s*=\s*["'](?:g-recaptcha-render-div|tfa_captcha_text)["']/i.test(region);
    }

    // 4. AEM's own form component (kone.com/en-us): <form data-nc="Form"
    // class="cmp-form"> posting to the experience fragment that defines it,
    // /content/experience-fragments/frontlines/<country>/<lang>/forms/<path>/
    // _jcr_content/…koneformsubmit.json. There is no FormAssembly id: the
    // form is named by <path>, and the market it serves by <country>/<lang>
    // and the hidden koneCountry field it sends with every lead.
    var panels = null;
    var aemFormRe = /<form\b[^>]*>/gi;
    while ((m = aemFormRe.exec(src)) !== null) {
      if (claimed[m.index]) continue;
      var ftag = m[0], fact = attr(ftag, 'action');
      var fend = elementEnd(src, 'form', m.index);
      var fbody = src.slice(m.index, fend);
      var method = (attr(ftag, 'method') || 'get').toLowerCase();
      var isAem = (/data-nc\s*=\s*["']Form["']/i.test(ftag) || hasClass(ftag, 'cmp-form')) &&
        /\/content\/experience-fragments\/|\.koneformsubmit\.json(?:$|[?#])/i.test(fact);
      if (!isAem) {
        // 5. Any other form that sends data somewhere is reported, never
        // silently "No forms found". A GET form (the header search) is not.
        if (method !== 'post') continue;
        var of = blank(m.index, fend, 'other');
        of.action = fact || null;
        of.method = method;
        var oh = /^https?:\/\/([^\/?#]+)/i.exec(fact || '');
        of.postHost = oh ? oh[1].toLowerCase() : null;
        of.formElementId = attr(ftag, 'id') || null;
        accessibility(of, fbody);
        forms.push(of);
        continue;
      }
      var af = blank(m.index, fend, 'aem-form');
      af.rendered = true;
      af.action = fact;
      af.method = method;
      af.formElementId = attr(ftag, 'id') || null;
      var pm = /\/forms\/(.+?)\/_jcr_content\//i.exec(fact) || /\/experience-fragments\/(.+?)\/_jcr_content\//i.exec(fact);
      af.formPath = pm ? pm[1] : fact;
      af.formId = af.formPath;
      af.idSource = 'AEM form path';
      var sm2 = /\/frontlines\/([a-z]{2,3})\/([a-z]{2,3})(?:\/|$)/i.exec(fact);
      af.aemSite = sm2 ? (sm2[1] + '/' + sm2[2]).toLowerCase() : null;
      ['koneCountry', 'businessType', 'leadSource', 'sourceIdentifier', 'recordTypeId'].forEach(function (name) {
        var t = new RegExp('<input\\b[^>]*\\bname\\s*=\\s*["\']' + name + '["\'][^>]*>', 'i').exec(fbody);
        af[name] = t ? attr(t[0], 'value') || null : null;
      });
      af.errorRedirect = attr(ftag, 'data-error-redirect') || null;
      af.captcha = !!attr(ftag, 'data-recaptchav3-sitekey') || /recaptcha\/api\.js/i.test(fbody);
      af.submit = /<(?:button|input)\b[^>]*\btype\s*=\s*["']?submit\b/i.test(fbody);
      var steps = 0, sRe = /<div\b[^>]*>/gi, st;
      while ((st = sRe.exec(fbody)) !== null) if (hasClass(st[0], 'cmp-form__step')) steps++;
      af.steps = steps || null;
      af.honeypot = /\bname\s*=\s*["'][^"']*hptext["']/i.test(fbody);
      panels = panels || layoutPanels(src);
      af.topic = topicOf(src, panels, m.index);
      accessibility(af, fbody);
      forms.push(af);
    }

    // A tfa_dbFormId with no <form> around it — a fragment pasted on its own.
    if (!forms.some(function (f) { return f.rendered; })) {
      var lone = /<input\b[^>]*\b(?:name|id)\s*=\s*["']tfa_dbFormId["'][^>]*>/i.exec(src);
      if (lone && attr(lone[0], 'value')) {
        var lf = holder(lone.index) || (function () { var x = blank(lone.index, lone.index + lone[0].length, 'markup'); forms.push(x); return x; }());
        lf.rendered = true;
        lf.ids.dbFormId = attr(lone[0], 'value');
      }
    }

    // The language file FormAssembly loads, and the id of the nearest
    // ancestor — the in-page anchor a "contact us" link can point at.
    var loc = /localization-([a-z]{2,3}_[a-z]{2})\.js/i.exec(html);
    forms.sort(function (a, b) { return a.start - b.start; });
    forms.forEach(function (f) {
      if (loc && f.rendered) f.localization = loc[1];
      var before = src.slice(0, f.start), idRe = /<(div|section|article|aside)\b[^>]*\sid\s*=\s*["']([^"']+)["'][^>]*>/gi, a, seen = [];
      while ((a = idRe.exec(before)) !== null) seen.push({ at: a.index, name: a[1], id: a[2] });
      f.anchor = null;
      for (var k = seen.length - 1; k >= 0; k--) {
        if (elementEnd(src, seen[k].name, seen[k].at) > f.start) { f.anchor = seen[k].id; break; }
      }
      if (f.embed === 'aem-form' || f.embed === 'other') return;
      // The id, by the strongest source first: what FormAssembly itself
      // submits, then the form, its wrapper, the embed URL, the component.
      var order = [['dbFormId', 'tfa_dbFormId'], ['formElement', 'form id'], ['wrapper', 'wForm wrapper'],
        ['publish', f.embed === 'iframe' ? 'iframe URL' : 'embed script URL'], ['targetId', 'AEM data-target-id']];
      for (var i = 0; i < order.length; i++) {
        if (f.ids[order[i][0]]) { f.formId = f.ids[order[i][0]]; f.idSource = order[i][1]; break; }
      }
    });
    return forms;
  }

  // The one place a location string is built. What is stable lives in the
  // name — the component's type, its position when the type repeats, and the
  // field path, which is the component's schema and identical wherever it is
  // used. The per-page ids ride alongside as references.

  function moduleLabel(mod) {
    return mod.label + (mod.ofType > 1 ? ' #' + mod.ordinal : '');
  }

  // A module's own field markers, when it has any, already give the exact
  // slot a finding sits in \u2014 that always wins. Only when there are none (a
  // live page, stripped of markers) does the CSS-derived component name
  // stand in, and only then: a page that already has a precise field path
  // never needs the coarser fallback.
  function componentSuffix(mod) {
    return (!mod.fields || !mod.fields.length) && mod.component ? mod.component : null;
  }

  function placeOf(mod, fieldPath) {
    var suffix = fieldPath || componentSuffix(mod);
    return {
      where: moduleLabel(mod) + (suffix ? ' \u00b7 ' + suffix : ''),
      anchor: mod.id ? '#' + mod.id : null,
      componentId: mod.componentId || null,
      moduleHeading: mod.heading || null
    };
  }

  // Attach a place to a finding, leaving the finding untouched when the page
  // has no components to place it in.
  function at(finding, page, offset) {
    var loc = whereOf(page, offset);
    if (!loc) return finding;
    finding.where = loc.where;
    if (loc.anchor) finding.anchor = loc.anchor;
    if (loc.componentId) finding.componentId = loc.componentId;
    if (loc.moduleHeading) finding.moduleHeading = loc.moduleHeading;
    return finding;
  }

  // Where on the page a finding lives: the module containing it, and the
  // nearest authored field at or before it. "FAQ · Accordion/items[1]/title".
  function whereOf(page, offset) {
    if (offset == null || !page.modules) return null;
    var mod = page.modules.filter(function (m) { return offset >= m.start && offset < m.end; })[0];
    if (!mod) return null;
    var field = null;
    mod.fields.forEach(function (f) { if (f.at <= offset) field = f; });
    return placeOf(mod, field ? field.path : null);
  }

  // ─── SOURCE LANGUAGE ─────────────────────────────────────────────────────
  // A localization brief is written in the target language. When the page then
  // carries English prose in an authored field, that field was never
  // translated — the defect a "not found on the page" row can never name,
  // because the row is looking for text that was never written.

  var ENGLISH_WORDS = ['the', 'and', 'is', 'are', 'of', 'to', 'for', 'with', 'that',
    'this', 'from', 'have', 'has', 'will', 'can', 'your', 'you', 'our', 'we', 'it',
    'as', 'on', 'in', 'by', 'be', 'not', 'all', 'more', 'how', 'what', 'so', 'us'];

  function englishScore(text) {
    var s = ' ' + normalise(text).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ') + ' ';
    var hits = 0;
    ENGLISH_WORDS.forEach(function (w) { if (s.indexOf(' ' + w + ' ') !== -1) hits++; });
    return hits;
  }

  // Three distinct English function words, so a stray brand name — "KONE
  // 24/7 Connected Services", "Max Floors" — never trips it.
  function looksEnglish(text) { return englishScore(text) >= 3; }

  // Inline elements carry no whitespace of their own — a browser renders
  // "elevators</span></a>, also" with no gap before the comma, because span
  // and a are inline. Replacing every tag with a space invented one there
  // that no reader sees, and failed an exact match against a real page over
  // it. Block elements and <br> do separate content and still contribute a
  // space; an unknown tag defaults to block, which is today's behaviour.
  var INLINE_TAG_RE = /^(a|span|strong|b|em|i|u|sup|sub|small|code|mark|abbr|cite|q|s|del|ins|label|font)$/i;

  function stripTags(html) {
    var out = String(html)
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, function (m, tag) {
        return INLINE_TAG_RE.test(tag) ? '' : ' ';
      });
    return normalise(out);
  }

  // A recurring shape: find every element among a set of tags carrying one
  // of a configured set of class tokens, and read its text. A dead CTA and
  // an accordion question are the same extraction with a different tag list
  // and a different class list — this is that extraction written once. The
  // \1 backreference closes on the tag that actually opened, rather than any
  // tag in the list, which the first version of this (dead CTAs) did not do.
  function elementsByClass(html, tags, classList) {
    var out = [], m;
    var re = new RegExp('<(' + tags.join('|') + ')\\b[^>]*class\\s*=\\s*["\'][^"\']*\\b(?:' +
      classList.join('|') + ')\\b[^"\']*["\'][^>]*>([\\s\\S]*?)<\\/\\1>', 'gi');
    while ((m = re.exec(html)) !== null) {
      out.push({ text: stripTags(m[2]), inner: m[2], at: m.index });
    }
    return out;
  }

  // Nav, header and footer would otherwise fill the body-text report with
  // menu labels and cookie copy. Prefer an explicit main region; fall back to
  // the body with the chrome cut out.
  function mainRegion(html, selectors) {
    var i, m;
    for (i = 0; i < selectors.length; i++) {
      var sel = selectors[i];
      if (sel === 'main') {
        m = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html);
      } else if (sel.charAt(0) === '.') {
        m = new RegExp('<([a-z]+)[^>]*class\\s*=\\s*["\'][^"\']*\\b' +
          sel.slice(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
          '\\b[^"\']*["\'][^>]*>([\\s\\S]*?)<\\/\\1>', 'i').exec(html);
        if (m) m = [m[0], m[2]];
      } else if (sel.charAt(0) === '[') {
        m = /<[a-z]+\b[^>]*role\s*=\s*["']main["'][^>]*>([\s\S]*?)<\/[a-z]+>/i.exec(html);
      }
      if (m && m[1] && stripTags(m[1]).length > 0) {
        return { html: m[1], via: sel };
      }
    }
    var body = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html);
    return { html: String(body ? body[1] : html).replace(CHROME_RE, ' '), via: 'body minus nav, header and footer' };
  }

  function readPage(html, cfg) {
    html = String(html == null ? '' : html);
    var head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html);
    var headHtml = head ? head[1] : html;
    var region = mainRegion(html, (cfg && cfg.contentSelectors) || ['main', '[role=main]']);

    function meta(name) {
      var re = new RegExp('<meta\\b[^>]*name\\s*=\\s*["\']' + name + '["\'][^>]*>', 'i');
      var tag = re.exec(headHtml);
      if (!tag) {
        re = new RegExp('<meta\\b[^>]*content\\s*=\\s*["\'][^"\']*["\'][^>]*name\\s*=\\s*["\']' + name + '["\'][^>]*>', 'i');
        tag = re.exec(headHtml);
      }
      return tag ? attr(tag[0], 'content') : null;
    }

    // Open Graph uses property=, not name=, so meta() above cannot see it. That
    // is why og:title was never read: the brief's meta title was being compared
    // against the window title instead, which is a different field entirely.
    function og(name) {
      var re = new RegExp('<meta\\b[^>]*property\\s*=\\s*["\']og:' + name + '["\'][^>]*>', 'i');
      var tag = re.exec(headHtml);
      if (!tag) {
        re = new RegExp('<meta\\b[^>]*content\\s*=\\s*["\'][^"\']*["\'][^>]*property\\s*=\\s*["\']og:' + name + '["\'][^>]*>', 'i');
        tag = re.exec(headHtml);
      }
      return tag ? attr(tag[0], 'content') : null;
    }

    var title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(headHtml);
    var canonicalTag = /<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i.exec(headHtml);
    var canonicalHref = canonicalTag ? attr(canonicalTag[0], 'href') : null;

    // The page path is the last segment of the URL — the page's name in the
    // CMS tree, which is a different thing from either title.
    var segments = pathOf(canonicalHref || '').split('/').filter(function (s) { return s !== ''; });

    // The template injects the window title as a hidden H2 several times over.
    // Counting those as headings reported three duplicates on a page that
    // renders one, so a heading nobody can see is carried but marked.
    var headings = [], hm, hre = /<(h[1-3])\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    while ((hm = hre.exec(region.html)) !== null) {
      headings.push({
        level: hm[1].toLowerCase(),
        text: stripTags(hm[3]),
        hidden: /display\s*:\s*none/i.test(hm[2]),
        at: hm.index
      });
    }

    var images = [], im, ire = /<img\b[^>]*>/gi;
    while ((im = ire.exec(region.html)) !== null) {
      images.push({ src: imageSrc(im[0]), alt: attr(im[0], 'alt'), at: im.index });
    }

    // Body copy at paragraph granularity, with the offset each one sits at.
    // page.text is the whole region flattened, which is all the comparer ever
    // needed; a brief generated from the page needs to put each paragraph
    // under the heading it belongs to, and that takes offsets.
    var paragraphs = [], pm, pre = /<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    while ((pm = pre.exec(region.html)) !== null) {
      var para = stripTags(pm[2]);
      if (para) paragraphs.push({ tag: pm[1].toLowerCase(), text: para, at: pm.index });
    }

    // A teaser card's "more" row is read whole-page by teasersIn below; an
    // <a> there that lost its href is that card's finding, not a second one.
    var teaserMores = elementsWithClass(blankInert(region.html), 'cmp-teaser__more');
    var links = [], placeholders = [], lm, lre = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
    while ((lm = lre.exec(region.html)) !== null) {
      var href = attr('<a ' + lm[1] + '>', 'href');
      var label = stripTags(lm[2]);
      // href="#" and an empty href are placeholders someone meant to fill in.
      // An in-page anchor (#item-123) is a real destination and is not.
      // Some anchors are legitimately "#" — back-to-top, skip links, and the
      // toggles that drive accordions and tabs — so they are excluded by
      // label and by the ARIA attributes that give them away. "Back to top"
      // was reported as a defect on a page where it was working correctly.
      if (!href || href === '#') {
        var inMore = teaserMores.some(function (t) { return lm.index > t.start && lm.index < t.end; });
        if (!inMore && !safeAnchor(lm[1], label, cfg)) placeholders.push({ href: href, text: label, at: lm.index });
        continue;
      }
      if (href.charAt(0) === '#') continue;
      links.push({ href: href, text: label, at: lm.index });
    }

    // A call to action rendered as bare text: the label shipped, the link did
    // not. Matches a single-level container, which is how these are written.
    var deadCtas = elementsByClass(region.html, ['div', 'p', 'span'],
        (cfg && cfg.ctaContainers) || ['actions', 'cta', 'ctalink'])
      // Only a single-level container counts: the lazy match stops at the
      // first closing tag, so a CTA module wrapping nested blocks (heading,
      // details, then its own .actions div with the link) would otherwise be
      // cut short before the link and reported as bare text. Its .actions div
      // is matched on its own.
      .filter(function (el) { return el.text && el.inner.indexOf('<a') === -1 && !/<(?:div|p|section|article|ul|ol|h[1-6])\b/i.test(el.inner); })
      .map(function (el) { return { text: el.text, at: el.at }; });

    // An accordion question functions as a heading — it labels a block of
    // content a reader expands — whether or not the template wrapped it in
    // an h-tag. This one doesn't: the question is bare <button> text. Read
    // it the same way a CTA container is read, by a configurable class
    // token, so the structure check has something to find it with.
    var triggerHeadings = elementsByClass(region.html, ['button', 'a', 'div', 'span'],
        (cfg && cfg.accordionTriggers) || ['accordion-trigger'])
      .filter(function (el) { return el.text; })
      .map(function (el) { return { text: el.text, at: el.at }; });

    return {
      // Three distinct fields that were previously conflated: og:title is the
      // meta title, the window title is the page name, and the last URL
      // segment is the page path.
      metaTitle: og('title'),
      pageName: title ? stripTags(title[1]) : null,
      pagePath: segments.length ? segments[segments.length - 1] : null,
      description: meta('description') || og('description'),
      keywords: meta('keywords'),
      canonical: canonicalHref,
      h1: headings.filter(function (h) { return h.level === 'h1'; }).map(function (h) { return h.text; }),
      headings: headings,
      paragraphs: paragraphs,
      images: images,
      links: links,
      placeholderLinks: placeholders,
      deadCtas: deadCtas,
      triggerHeadings: triggerHeadings,
      // Every teaser card on the page, header to footer, and any decorative
      // "go" arrow left with no link around it. Offsets are into the whole
      // page, not the main region.
      teasers: teasersIn(html),
      text: stripTags(region.html),
      // The declared language of the page against the one the template stamps
      // on <body>. Both are on the real Slovenia page and they disagree.
      lang: (/<html\b[^>]*>/i.exec(html) ? attr(/<html\b[^>]*>/i.exec(html)[0], 'lang') : '') || null,
      dataLang: (/<body\b[^>]*>/i.exec(html) ? attr(/<body\b[^>]*>/i.exec(html)[0], 'data-lang') : '') || null,
      modules: modulesIn(region.html, cfg),
      regionVia: region.via,
      // Scoped to the whole page, not the main region above: the digitalData
      // script sits in <head> or just before </body>, never inside the
      // content region the rest of this function's extractions are scoped to.
      digitalData: digitalDataIn(html),
      // Whole page too: AEM puts the form in a container of its own.
      forms: formsIn(html)
    };
  }

  // ─── BRIEF EXPECTATIONS ──────────────────────────────────────────────────
  // A brief's shape follows its playbook, so each one is read differently:
  // a new-page brief is labelled lines and numbered sections, a localization
  // brief is a table whose third column is the copy that must appear.

  // A labelled brief opens with front matter — the rows that say what the page
  // is rather than what it says. Reading them by their exact spelling stopped
  // working the moment a real brief arrived: it wrote "Page Title/" wrapped
  // onto "Title Tag", "Meta Description/Meta Tag", and "Keywords" with its
  // four values on bullet rows underneath. None of it matched, so every
  // metadata field read "not defined in the brief" on a page that matched the
  // brief exactly, and the front matter fell through to the body catch-all
  // below and reported as eleven missing paragraphs.

  var BULLET_RE = /^[\u2022\u25CF\u25AA\u00B7*\u2013\u2014-]$/;

  var DEFAULT_BRIEF_LABELS = {
    title: ['meta title', 'page title', 'title tag', 'page title/title tag', 'seo title'],
    pageName: ['page name', 'window title'],
    description: ['meta description', 'meta tag', 'meta description/meta tag'],
    keywords: ['meta keywords', 'keywords'],
    canonical: ['url path', 'url', 'page url'],
    market: ['market'],
    topic: ['blog topic', 'blog topic/title', 'topic', 'h1'],
    image: ['cover image', 'image link', 'hero image'],
    links: ['internal links', 'links']
  };

  function labelKey(raw) {
    return normalise(raw).toLowerCase()
      .replace(/\s*\/\s*/g, '/')
      .replace(/[:\s]+$/, '')
      .trim();
  }

  // The whole label is tested before either half of a slashed one, and that
  // order carries weight: "Blog Topic /Title" has to resolve to the H1, not
  // to the meta title, and in the brief that surfaced this the two are
  // deliberately different sentences.
  function fieldFor(label, labels) {
    var key = labelKey(label);
    if (!key) return null;
    var tries = [key].concat(key.split('/').map(function (p) { return p.trim(); }));
    for (var t = 0; t < tries.length; t++) {
      for (var field in labels) {
        if (Object.prototype.hasOwnProperty.call(labels, field) && labels[field].indexOf(tries[t]) !== -1) return field;
      }
    }
    return null;
  }

  // Label-shaped, not prose: short, few words, and not ending in sentence
  // punctuation. Deliberately generous on length so an instruction line
  // ("Please publish blog under Modernisation tab") is recognised as a
  // declaration and kept out of the body copy.
  function labelShaped(s) {
    var v = String(s == null ? '' : s).trim();
    return v.length > 0 && v.length <= 60 && v.split(/\s+/).length <= 8 && !/[.!?]$/.test(v);
  }

  function frontMatter(rows, labels) {
    var fields = [], pending = '', i = 0;

    function push(label, values, row) {
      fields.push({ label: String(label).trim(), field: fieldFor(label, labels), values: values, row: row });
    }

    for (; i < rows.length; i++) {
      var cells = rows[i];
      var filled = cells.filter(function (c) { return c.trim() !== ''; });
      if (!filled.length) continue;

      // The copy block's own two idioms — a numbered section marker and an
      // AEM asset line — are short enough to read as labels. They are not:
      // they belong to the loop below, and a brief that opens straight into
      // "FAQs[8.0]" has no front matter at all.
      var joined = cells.join('\t').trim();
      if (/\[\d+\.\d+\]\s*$/.test(joined) || /^(?:HERO\s*:\s*)?AEM Assets\s*[-\u2013]/i.test(joined)) break;

      // A bullet row carries one more value for the row above it — how a
      // brief writes four keywords or three internal links.
      if (BULLET_RE.test(filled[0].trim()) && fields.length) {
        fields[fields.length - 1].values = fields[fields.length - 1].values.concat(
          filled.slice(1).map(function (c) { return c.trim(); }).filter(Boolean));
        continue;
      }

      var head = (cells[0] || '').trim();
      var values = cells.slice(1).map(function (c) { return c.trim(); })
        .filter(function (c) { return c && !BULLET_RE.test(c); });

      // Colon form in a single cell. Only a known label, a URL, or a value
      // short enough not to be prose counts — without that guard a line like
      // "In this article: how long lifts last, how they age, and when ..."
      // would be eaten as a declaration. 60 is the same bar brief.js already
      // uses to tell a section heading from a sentence.
      if (cells.length === 1 && head.indexOf(':') !== -1) {
        var at = head.indexOf(':');
        var lab = head.slice(0, at).trim(), val = head.slice(at + 1).trim();
        if (labelShaped(lab) &&
            (fieldFor(pending + lab, labels) || /^https?:\/\//i.test(val) || val.length <= 60)) {
          push(pending + lab, val ? [val] : [], i + 1);
          pending = '';
          continue;
        }
        break;
      }

      // A pasted label can wrap: "Page Title/" on its own row, "Title Tag"
      // carrying the value on the next. Hold the first half for the second.
      if (cells.length === 1 && !values.length && labelShaped(head) && /\/$/.test(head)) {
        pending = head;
        continue;
      }

      if (labelShaped(pending + head)) {
        push(pending + head, values, i + 1);
        pending = '';
        continue;
      }

      break;
    }

    // The first row that is none of those ends the front matter for good.
    // Everything below it is copy, read exactly as it always was.
    return { fields: fields, copyFrom: i };
  }

  function localisedRow(rows, label) {
    for (var i = 0; i < rows.length; i++) {
      var cells = rows[i];
      if (cells.length >= 3 && normalise(cells[0]).toLowerCase() === label.toLowerCase()) {
        var last = cells[cells.length - 1].trim();
        if (last) return last;
      }
    }
    return null;
  }

  var SECTION_ROLE_RE = /header|title|headline/i;
  var BODY_ROLE_RE = /\bbody\b|text|paragraph|description|content|copy/i;

  // A cell can hold more than one paragraph pasted into one spreadsheet cell
  // (Alt+Enter), the same shape a quoted multi-line .xlsx cell now produces
  // once readXlsx quotes it correctly. Splitting on the blank line between
  // paragraphs — rather than assuming one column is one paragraph — means
  // this reads correctly whether the sheet keeps each paragraph in its own
  // column or folds several into one cell.
  function paragraphsOf(text) {
    return String(text).split(/\n\s*\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  // Each row of a markets-by-field table is one market's own copy — a
  // header text and a body text, scoped to that market. The raw tab-join of
  // the whole row is never used as an expectation: that pollutes the body
  // text with the row's own identity columns (the country name, the
  // language name), which is exactly what made a genuinely correct
  // translation report as "not found on the page".
  function readMarketsByField(rows, shape) {
    var expect = { mode: 'markets-by-field', metadata: {}, sections: [], body: [], images: [], links: [], frontMatter: [], shapeNote: shape.reason };
    var header = shape.headerCells;
    var unclassified = [];

    var roles = header.map(function (label, i) {
      if (i === 0) return 'identity';
      if (SECTION_ROLE_RE.test(label)) return 'section';
      if (BODY_ROLE_RE.test(label)) return 'body';
      unclassified.push(label);
      return null;
    });
    if (unclassified.length) expect.unclassifiedColumns = unclassified;

    shape.dataRows.forEach(function (rowIndex) {
      var cells = rows[rowIndex];
      var market = (cells[0] || '').trim() || null;
      roles.forEach(function (role, i) {
        var v = (cells[i] || '').trim();
        if (!v || (role !== 'section' && role !== 'body')) return;
        paragraphsOf(v).forEach(function (p) {
          expect[role === 'section' ? 'sections' : 'body'].push(want(p, market, rowIndex + 1));
        });
      });
    });

    return expect;
  }

  function readBrief(text, workTypeId, config) {
    text = String(text == null ? '' : text);
    var expect = { mode: null, metadata: {}, sections: [], body: [], images: [], links: [], frontMatter: [] };
    var i, m;

    if (workTypeId === 'localization') {
      // Localization briefs arrive several ways: a table with one row per
      // content field and one column per market, a table transposed the
      // other way — one row per market, one column per field — or the
      // localized copy as prose. Read the table's own shape rather than
      // assuming which of the first two it is.
      var rows = splitRows(text);
      var shape = Brief.detectOrientation(rows, config);
      if (shape.orientation === 'markets-by-field') {
        return readMarketsByField(rows, shape);
      }
      var tabular = rows.filter(function (r) { return r.length >= 3; }).length;
      if (tabular < 2) {
        expect.mode = 'prose';
        // Prose asserts nothing about structure. A short line in a prose brief
        // is as likely to be a stat, a CTA label or a market name as a
        // heading, and calling every line under 80 characters a section put 39
        // findings in the structure category on a page that had none of them.
        rows.forEach(function (r, i) {
          var v = r.join(' ').trim();
          if (v.length >= 40) expect.body.push(want(v, null, i + 1));
        });
        return expect;
      }
      expect.mode = 'columns';
      expect.metadata.title = localisedRow(rows, 'Meta title');
      expect.metadata.pageName = localisedRow(rows, 'Page name');
      expect.metadata.description = localisedRow(rows, 'Meta description');
      expect.metadata.keywords = localisedRow(rows, 'Meta keywords');
      var sectionAt = sectionsByRow(rows);
      ['Headline', 'Subheading', 'Title', 'Body'].forEach(function (label) {
        rows.forEach(function (cells, i) {
          if (cells.length >= 3 && normalise(cells[0]).toLowerCase() === label.toLowerCase()) {
            var v = cells[cells.length - 1].trim();
            if (!v) return;
            var w = want(v, sectionAt[i], i + 1);
            if (label === 'Headline' || label === 'Title') expect.sections.push(w);
            else expect.body.push(w);
          }
        });
      });
      // A localization brief carries the CTA label and the CTA destination on
      // separate rows ("CTA / Learn more" then "CTA Link / /digital-services/").
      // Pairing them in order is what lets the comparer check where a button
      // actually points, not just what it says.
      var ctaLabels = [], hrefs = [];
      rows.forEach(function (cells, i) {
        if (cells.length < 3) return;
        var key = normalise(cells[0]);
        if (!/^cta\b/i.test(key)) return;
        var value = cells[cells.length - 1].trim();
        if (!value) return;
        if (/link/i.test(key)) hrefs.push(value);
        else ctaLabels.push({ value: value, section: sectionAt[i], row: i + 1 });
      });
      ctaLabels.forEach(function (label, i) {
        var href = hrefs[i];
        // Only treat it as a destination if it looks like one — these rows
        // sometimes hold prose ("Anchor link to the tech specs table").
        var looksLikeUrl = href && /^(https?:\/\/|\/)/.test(href);
        expect.links.push({
          text: label.value, href: looksLikeUrl ? href : null,
          section: label.section, row: label.row
        });
      });
      return expect;
    }

    if (workTypeId === 'keyword-update') {
      expect.mode = 'columns';
      var kwRows = splitRows(text);
      for (i = 0; i < kwRows.length; i++) {
        var cells = kwRows[i];
        if (cells.length >= 2 && /^https?:\/\//i.test(cells[0].trim())) {
          expect.metadata.keywords = cells[cells.length - 1].trim();
          break;
        }
      }
      return expect;
    }

    // new-page, and content-update briefs that carry replacement copy
    expect.mode = 'labelled';
    var briefRows = splitRows(text);
    var labels = (config && config.compare && config.compare.briefLabels) || DEFAULT_BRIEF_LABELS;
    var front = frontMatter(briefRows, labels);

    front.fields.forEach(function (f) {
      var value = f.values.join(', ');
      if (f.field === 'title' || f.field === 'pageName' ||
          f.field === 'description' || f.field === 'canonical') {
        if (value) expect.metadata[f.field] = value;
      } else if (f.field === 'keywords') {
        if (value) expect.metadata.keywords = value;
      } else if (f.field === 'market') {
        // Not a page-content assertion like the others above — metadataRows()
        // never reads this key, so it never turns into a false "not defined
        // on the page" row. It is the brief's own declared country, kept here
        // so the Form Assembly ID check (below) can resolve it without a
        // second, parallel read of the same front matter.
        if (value) expect.metadata.market = value;
      } else if (f.field === 'topic') {
        // The H1 the page has to carry as a heading, which is a different
        // assertion from the same words appearing somewhere in the copy.
        if (value) expect.sections.push(want(value, null, f.row));
      } else if (f.field === 'image') {
        f.values.forEach(function (v) { expect.images.push(want(v, null, f.row)); });
      } else if (f.field === 'links') {
        f.values.forEach(function (v) {
          expect.links.push({ text: v, href: /^(https?:\/\/|\/)/.test(v) ? v : null, section: null, row: f.row });
        });
      } else {
        // A label the vocabulary does not know is never silently dropped: it
        // is kept out of the body copy, and named on the Metadata block so an
        // author can see the tool read the row and made nothing of it.
        expect.frontMatter.push({ label: f.label, value: value || null, row: f.row });
      }
    });

    var lines = briefRows.map(function (r) { return r.join('\t'); });
    for (i = front.copyFrom; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;

      m = /^(.*?)\s*\[\d+\.\d+\]\s*$/.exec(line);
      if (m && m[1]) { expect.sections.push(want(m[1].trim(), null, i + 1)); continue; }

      m = /^(?:HERO\s*:\s*)?AEM Assets\s*[-–]\s*(.+)$/i.exec(line);
      if (m) { expect.images.push(want(m[1].trim(), null, i + 1)); continue; }

      if (line.length >= 40) expect.body.push(want(line, null, i + 1));
    }
    return expect;
  }

  // ─── BRIEF FROM A BUILT PAGE ─────────────────────────────────────────────
  // The inverse of readBrief: given the markup of a page somebody already
  // built, write the brief that describes it. Useful for re-briefing a page
  // into another market, for handing a translator a source of truth, and for
  // pages where the brief was never kept.
  //
  // It emits the vocabulary readBrief parses, which makes the whole thing a
  // round trip: generate a brief from a page, compare it back against that
  // same page, and the report should be empty. Where it is not, that is a gap
  // worth knowing about — so nothing here is trimmed to whatever happens to
  // compare clean.
  //
  // The one rule it never breaks: it does not invent. A field the page does
  // not carry produces no row at all, rather than an empty one that would
  // read as "the brief asked for nothing here".

  // What to call an asset in the brief. assetIdentity() is a match key —
  // lowercased and stripped of punctuation — which is unreadable in a
  // document, so the name keeps the file's own spelling and only has to
  // resolve back to the same key.
  function assetName(src) {
    var v = String(src == null ? '' : src).trim().replace(/[?#].*$/, '').split('/').pop();
    try { v = decodeURIComponent(v); } catch (e) { /* not valid encoding: keep as-is */ }
    return v.replace(/:.*$/, '').replace(/\.(jpe?g|png|webp|gif|svg|avif)$/i, '').trim();
  }

  function internalLinks(page, cfg) {
    var host = pageHost(page.canonical || '');
    var seen = {}, out = [];
    (page.links || []).forEach(function (l) {
      var href = String(l.href || '').trim();
      if (!href) return;
      // Relative hrefs are this site by definition; absolute ones only count
      // when they point at the page's own host, so the chrome's social and
      // partner links never arrive as internal links.
      var absolute = /^https?:\/\//i.test(href);
      if (absolute && (!host || pageHost(href) !== host)) return;
      if (!absolute && href.charAt(0) !== '/') return;
      // A link into the CME, or an unpublished author path, is a defect the
      // comparer reports on this very page. Briefing it would be asking the
      // next page to reproduce the bug.
      if (editorLinkRe(cfg).test(href)) return;
      if (/^https?:\/\/[^/]*author|\/content\//i.test(href)) return;
      var key = pathOf(href);
      if (!key || seen[key]) return;
      seen[key] = true;
      out.push(href);
    });
    return out;
  }

  function briefFrom(html, cfg) {
    var page = readPage(html, cfg);
    var lines = [], notes = {
      fields: [], sections: 0, paragraphs: 0, images: 0,
      links: 0, hiddenHeadings: 0, unnamedImages: [],
      regionVia: page.regionVia
    };

    function field(label, value) {
      if (value == null || String(value).trim() === '') return;
      lines.push(label + '\t' + String(value).trim());
      notes.fields.push(label);
    }

    field('Page Title/Title Tag', page.metaTitle || page.pageName);
    field('Page Name', page.pageName);
    field('Meta Description/Meta Tag', page.description);
    field('Meta Keywords', page.keywords);
    field('URL Path', page.canonical);

    var hrefs = internalLinks(page, cfg);
    notes.links = hrefs.length;
    hrefs.forEach(function (href, i) {
      lines.push((i === 0 ? 'Internal Links\t' : '') + '\u25CF\t' + href);
    });
    if (hrefs.length) notes.fields.push('Internal Links');

    // Headings, copy and images merged into one stream and read in the order
    // the page renders them, so every paragraph lands under its own heading.
    var stream = [];
    (page.headings || []).forEach(function (h) {
      // The template stamps the window title into several display:none H2s.
      // A brief must not ask for a heading nobody can see.
      if (h.hidden) { notes.hiddenHeadings++; return; }
      if (h.text) stream.push({ kind: 'heading', level: h.level, text: h.text, at: h.at });
    });
    (page.paragraphs || []).forEach(function (p) {
      stream.push({ kind: 'copy', text: p.text, at: p.at });
    });
    (page.images || []).forEach(function (img) {
      var name = assetName(img.src);
      // An asset whose name cannot be read out of its src is reported rather
      // than guessed at — a made-up name in a brief is worse than none.
      if (!name) { notes.unnamedImages.push(img.src); return; }
      stream.push({ kind: 'image', text: name, at: img.at });
    });
    stream.sort(function (a, b) { return a.at - b.at; });

    var major = 0, minor = 0;
    if (lines.length) lines.push('');
    stream.forEach(function (item) {
      if (item.kind === 'heading') {
        if (item.level === 'h3') minor++;
        else { major++; minor = 1; }
        lines.push(item.text + '[' + major + '.' + minor + ']');
        notes.sections++;
      } else if (item.kind === 'image') {
        lines.push('AEM Assets - ' + item.text);
        notes.images++;
      } else {
        lines.push(item.text);
        notes.paragraphs++;
      }
    });

    return { text: lines.join('\n'), notes: notes };
  }

  // A cell that arrived from a broken CSV split carries half a quote pair.
  // The pair is punctuation the page never renders, so it must not decide a
  // match — 35 paragraphs were reported missing over a single leading quote.

  function unwrapQuotes(s) {
    var v = String(s == null ? '' : s).trim();
    if ((v.match(/"/g) || []).length % 2 === 1) {
      if (v.charAt(0) === '"') v = v.slice(1);
      else if (v.charAt(v.length - 1) === '"') v = v.slice(0, -1);
    }
    return v.trim();
  }

  // A brief cell often holds two or three sentences that the page renders in
  // separate elements, so the paragraph never appears as one continuous
  // string however well it is normalised. Only descend to sentences when the
  // whole paragraph fails, so a fragment can never match by accident.

  // A terminator only ends a sentence when whitespace or the end of the text
  // follows it. Without that check every dot inside a URL was a sentence
  // boundary, and one brief row holding three internal links reported as four
  // missing paragraphs — "https://www.", "kone.", "com.", "au/blogs/x.".
  function sentencesOf(text) {
    var s = String(text == null ? '' : text), out = [], start = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch !== '.' && ch !== '!' && ch !== '?') continue;
      var next = s.charAt(i + 1);
      if (next && !/\s/.test(next)) continue;
      var part = s.slice(start, i + 1).trim();
      if (part.length >= 25) out.push(part);
      start = i + 1;
    }
    var tail = s.slice(start).trim();
    if (tail.length >= 25) out.push(tail);
    return out;
  }

  // ─── COMPARING ───────────────────────────────────────────────────────────

  // Presence is not enough. Every check here used to ask "does this appear at
  // all", so two brief rows carrying the same line both resolved against a
  // single occurrence on the page and a missing component reported as
  // complete. What the brief asks for twice, the page has to carry twice.

  function occurrences(haystack, needle) {
    if (!needle) return 0;
    var n = 0, at = 0;
    while ((at = haystack.indexOf(needle, at)) !== -1) { n++; at += needle.length; }
    return n;
  }

  function groupWants(items) {
    var groups = [], index = {};
    items.forEach(function (it) {
      var key = normalise(it.text).toLowerCase();
      if (!key) return;
      if (!index[key]) { index[key] = { key: key, text: it.text, wants: [] }; groups.push(index[key]); }
      index[key].wants.push(it);
    });
    return groups;
  }

  // "Proof point, row 34; Sustentabilidade, row 51" — so an author can open
  // both places the brief asked for it rather than guessing which one is short.
  function whereFrom(wants) {
    var seen = {}, parts = [];
    wants.forEach(function (w) {
      var s = w.section && w.row ? w.section + ', row ' + w.row
            : w.row ? 'row ' + w.row
            : w.section || '';
      if (s && !seen[s]) { seen[s] = 1; parts.push(s); }
    });
    return parts.join('; ');
  }

  function countFindings(group, pageCount, out) {
    var briefCount = group.wants.length;
    var where = whereFrom(group.wants);

    if (pageCount < briefCount) {
      out.push({
        expected: group.text,
        note: 'the brief asks for this ' + briefCount + ' times and the page carries it ' +
              pageCount + (where ? ' — ' + where : ''),
        severity: 'break',
        fromBrief: true,
        missing: briefCount - pageCount
      });
      return;
    }
    if (pageCount > briefCount) {
      // The reverse question, and a noisier one: templates repeat copy in
      // teasers and related-content rails. Worth a look, not a defect.
      out.push({
        expected: group.text,
        note: 'the page carries this ' + pageCount + ' times and the brief asks for it ' + briefCount,
        severity: 'check',
        fromBrief: false
      });
    }
  }


  // Metadata is compared word for word — normalise() folds only the punctuation
  // a CMS rewrites on its way to the page, and never case. What matters as much
  // as the comparison is saying when there was nothing to compare: a brief that
  // defines no metadata used to render identically to one that matched, which
  // is how an English <title> shipped on a Portuguese page unreported.

  // These are three different fields and were being treated as one. og:title is
  // the meta title, the window title is the page name, and the last URL segment
  // is the page path. Every row is returned whether or not the brief mentions
  // it, so an author can always see what the page is actually carrying — the
  // Metadata block used to be blank unless the brief defined something.

  function metadataRows(expect, page) {
    // Not every template ships Open Graph. Rather than call the meta title
    // missing on every such page, fall back to the window title for the
    // comparison and say that is what happened — the absence is worth a
    // glance, but it is not the same defect as a wrong title.
    var ogMissing = page.metaTitle == null || page.metaTitle === '';
    var metaTitleValue = ogMissing ? page.pageName : page.metaTitle;

    return [
      { field: 'Meta title', source: ogMissing ? 'window title (page carries no og:title)' : 'og:title',
        want: expect.metadata.title, got: metaTitleValue, matches: same, soft: ogMissing },
      { field: 'Page name', source: 'window title',
        want: expect.metadata.pageName, got: page.pageName, matches: same },
      // Displayed as the last segment, compared as a whole path so that a
      // preview host or an .aspx extension never registers as a difference.
      { field: 'Page path', source: 'last URL segment',
        want: expect.metadata.canonical, got: page.pagePath, compareAgainst: page.canonical, matches: samePath },
      { field: 'Meta description', source: null,
        want: expect.metadata.description, got: page.description, matches: same },
      { field: 'Meta keywords', source: null,
        want: expect.metadata.keywords, got: page.keywords, matches: sameList }
    ].map(function (row) {
      var want = row.want, got = row.got, state;
      var against = row.compareAgainst !== undefined ? row.compareAgainst : got;

      if (want == null || want === '') state = 'not-in-brief';
      else if (against == null || against === '') state = 'missing';
      else state = row.matches(want, against) ? 'matches' : 'differs';

      return {
        field: row.field,
        source: row.source,
        expected: want || null,
        found: got || null,
        state: state,
        soft: !!row.soft,
        basis: 'brief'
      };
    });
  }

  function metadataDefined(expect, page) {
    return metadataRows(expect, page).filter(function (r) { return r.state !== 'not-in-brief'; })
      .map(function (r) { return r.field; });
  }

  function metadataDeviations(expect, page) {
    var out = [];
    metadataRows(expect, page).forEach(function (row) {
      // A field the brief never mentioned is shown for information, not judged.
      if (row.state === 'not-in-brief') return;
      if (row.state === 'matches') {
        // Matched, but against the fallback rather than the field the brief
        // means. Worth a look, not a defect.
        if (row.soft) {
          out.push({
            field: row.field, expected: row.expected, found: row.found,
            note: 'the page carries no og:title, so this was compared against the window title',
            severity: 'check', fromBrief: true
          });
        }
        return;
      }
      out.push({
        field: row.field,
        expected: row.expected,
        found: row.found,
        note: row.state === 'missing' ? 'missing from the page' : 'differs',
        severity: 'break',
        fromBrief: true
      });
    });

    // Neither of these needs the brief: the page contradicts itself.
    if (page.lang && page.dataLang && page.lang.toLowerCase().slice(0, 2) !== page.dataLang.toLowerCase().slice(0, 2)) {
      out.push({
        field: 'Page language', expected: page.lang, found: page.dataLang,
        note: 'the page is served as lang="' + page.lang + '" but the template carries data-lang="' +
              page.dataLang + '" — the two disagree, and analytics and search read the second',
        severity: 'break'
      });
    }

    if (page.h1.length === 0) out.push({ field: 'H1', expected: null, found: null, note: 'the page has no H1', severity: 'break' });
    else if (page.h1.length > 1) {
      out.push({ field: 'H1', expected: 'one H1', found: page.h1.join(' / '), note: page.h1.length + ' H1 tags on the page', severity: 'break' });
    }
    return out;
  }

  // Which component a piece of brief copy landed in. The whole-region count
  // stays the authority on found-or-missing: a page built without module
  // sections has no components to search, and summing per module would report
  // every row missing. This only answers "where".

  function bodyMatches(expect, page) {
    var pageText = normalise(page.text);
    var mods = (page.modules || []).map(function (m) {
      var suffix = componentSuffix(m);
      return { label: moduleLabel(m) + (suffix ? ' · ' + suffix : ''), text: normalise(m.text) };
    });
    function locate(needle) {
      var hit = mods.filter(function (m) { return m.text.indexOf(needle) !== -1; })[0];
      return hit ? hit.label : null;
    }

    var cleaned = expect.body.map(function (w) {
      return { text: unwrapQuotes(w.text), section: w.section, row: w.row };
    }).filter(function (w) { return w.text; });

    var groups = groupWants(cleaned).map(function (group) {
      var needle = normalise(group.text);
      var pageCount = occurrences(pageText, needle);
      var parts = [], absent = [], where = null, status;

      if (pageCount > 0) {
        status = 'found';
        where = locate(needle);
      } else {
        // Not there in one piece. That is usually the page splitting a
        // paragraph across elements rather than copy going missing, so descend
        // and report only the sentences that are genuinely absent.
        parts = sentencesOf(group.text);
        absent = parts.filter(function (part) { return occurrences(pageText, normalise(part)) === 0; });
        if (parts.length && !absent.length) {
          status = 'found';
          pageCount = 1;
          where = locate(normalise(parts[0]));
        } else if (parts.length && absent.length < parts.length) {
          // Some sentences are genuinely on the page, some are not — neither
          // a clean pass nor a total miss. Reported as its own status so it
          // never reads identically to a row that is 100% absent.
          status = 'partial';
          where = locate(normalise(parts.filter(function (p) { return absent.indexOf(p) === -1; })[0]));
        } else {
          status = 'missing';
        }
      }
      return { group: group, status: status, in: where, pageCount: pageCount, parts: parts, absent: absent };
    });

    var index = {};
    groups.forEach(function (g) { index[g.group.key] = g; });

    // One entry per brief row, in the brief's own order, whether it matched or
    // not — the passing side of the comparison, which the report has never
    // shown. An author could see that a row failed but never that it was
    // checked, or where it landed.
    var ledger = cleaned.map(function (w) {
      var g = index[normalise(w.text).toLowerCase()];
      var entry = {
        row: w.row, section: w.section, text: w.text,
        status: g ? g.status : 'missing',
        in: g ? g.in : null,
        between: null
      };
      // Only meaningful for 'partial' — how many sentences this row split
      // into and how many of them are genuinely on the page, so a partial
      // row can say what's actually missing rather than just "partial".
      if (g && g.status === 'partial') { entry.partsTotal = g.parts.length; entry.partsFound = g.parts.length - g.absent.length; }
      return entry;
    });
    bracket(ledger);

    return { groups: groups, ledger: ledger };
  }

  // A missing row is placed by the rows around it that did match: the nearest
  // located row above and below name the span it belongs in. Derived from the
  // matches, never guessed — with nothing either side, it says nothing.
  function bracket(ledger) {
    ledger.forEach(function (entry, i) {
      if (entry.status !== 'missing') return;
      var before = null, after = null, j;
      for (j = i - 1; j >= 0; j--) { if (ledger[j].in) { before = ledger[j].in; break; } }
      for (j = i + 1; j < ledger.length; j++) { if (ledger[j].in) { after = ledger[j].in; break; } }
      if (before || after) entry.between = [before, after];
    });
  }

  function bodyDeviations(expect, page, matches) {
    matches = matches || bodyMatches(expect, page);
    var out = [];

    matches.groups.forEach(function (g) {
      var group = g.group;
      var where = whereFrom(group.wants);

      if (g.status === 'found') { countFindings(group, g.pageCount, out); return; }

      if (!g.parts.length) {
        out.push({
          expected: group.text,
          note: 'not found on the page' + (where ? ' — ' + where : ''),
          severity: 'break', fromBrief: true, missing: group.wants.length
        });
        return;
      }
      // Each genuinely absent fragment is still reported on its own — an
      // author needs to see every one — but a row counts once against
      // coverage however many fragments it splits into. This was pushing
      // group.wants.length on every fragment, so a row that split into 3
      // absent sentences over-counted coverage by 3x.
      g.absent.forEach(function (part, idx) {
        out.push({
          expected: part,
          note: 'not found on the page' + (where ? ' — ' + where : ''),
          severity: 'break', fromBrief: true, missing: idx === 0 ? group.wants.length : 0
        });
      });
    });

    return out.concat(fieldDeviations(expect, page));
  }

  // What the page carries, read field by field rather than as one blob of
  // text. Both of these name the CMS field an author has to open, because the
  // page states it — neither can be expressed as a brief row number.

  var ASSET_FIELD_RE = /image|url|dam|src|asset/i;

  function fieldDeviations(expect, page) {
    var out = [];
    var briefText = expect.body.concat(expect.sections)
      .map(function (w) { return w.text; }).join(' ');
    // Only a brief written in something other than English can tell us that
    // English on the page is untranslated. An English brief says nothing.
    var localizing = briefText.length > 0 && !looksEnglish(briefText);

    (page.modules || []).forEach(function (mod) {
      mod.fields.forEach(function (field) {
        // Same builder the offset-based findings use, so a field finding and a
        // link finding in the same component read identically.
        var place = placeOf(mod, field.path);

        function report(finding) {
          finding.where = place.where;
          if (place.anchor) finding.anchor = place.anchor;
          if (place.componentId) finding.componentId = place.componentId;
          if (place.moduleHeading) finding.moduleHeading = place.moduleHeading;
          out.push(finding);
        }

        if (!field.value) {
          // An asset field holds a URL the image checks already cover; an
          // empty text field is a component shipped with a hole in it.
          if (ASSET_FIELD_RE.test(field.path)) return;
          report({
            expected: null, found: null,
            note: 'this field is empty on the page — the component was published without it',
            severity: 'break'
          });
          return;
        }

        if (localizing && looksEnglish(field.value)) {
          report({
            expected: null, found: field.value,
            note: 'this field reads as English on a page the brief localizes — it was never translated',
            severity: 'break'
          });
        }
      });
    });
    return out;
  }

  function imageDeviations(expect, page, variantPattern) {
    var out = [];
    var onPage = page.images.map(function (img) { return assetIdentity(img.src, variantPattern); })
      .filter(function (id) { return id.length > 0; });

    expect.images.forEach(function (w) {
      var name = w && w.text !== undefined ? w.text : w;
      var wanted = assetIdentity(name, variantPattern);
      if (!wanted) return;
      var found = onPage.some(function (id) {
        return id === wanted || id.indexOf(wanted) !== -1 || wanted.indexOf(id) !== -1;
      });
      if (found) return;
      // Deliberately not a failure. A DAM or Scene7 embed URL frequently
      // carries none of the brief's asset name, so this fires on correct
      // pages — treat it as something to glance at, not something broken.
      out.push({
        expected: name,
        note: 'no image on the page resolves to this asset — DAM embed URLs often do not carry the brief\'s asset name, so check by eye',
        severity: 'check',
        fromBrief: true
      });
    });

    page.images.forEach(function (img) {
      if (!img.src) out.push(at({ expected: null, found: img.alt || '(no alt)', note: 'image tag with no src', severity: 'break' }, page, img.at));
      else if (!img.alt) out.push(at({ expected: null, found: img.src, note: 'image has no alt text', severity: 'break' }, page, img.at));
    });
    return out;
  }

  // Every link the brief asks for, matched or not, in the brief's own order —
  // the same passing side of the comparison the body text has had since the
  // ledger was added. A links block that said "No deviations" could not show
  // that three internal links had actually been found, or where they landed.

  function linkMatches(expect, page) {
    var out = [], ledger = [], claimed = [];

    expect.links.forEach(function (want) {
      // A brief that declares a bare URL has no anchor text to match on, and
      // the page's own anchor reads "KONE elevator modernisation". Matching
      // those by label reported three present links as missing; a want with
      // no label of its own is matched by where it points instead.
      var hrefOnly = !!want.href && same(want.text, want.href);
      var byText = page.links.filter(function (l, idx) {
        return claimed.indexOf(idx) === -1 &&
          (hrefOnly ? samePath(l.href, want.href) : same(l.text, want.text));
      })[0];
      if (byText) claimed.push(page.links.indexOf(byText));

      var entry = {
        row: want.row, section: want.section,
        text: want.text + (want.href && !hrefOnly ? ' → ' + want.href : ''),
        status: byText ? 'found' : 'missing', in: null, where: null, between: null
      };
      ledger.push(entry);

      if (!byText) {
        // The anchor may be on the page but held back as a placeholder. That
        // is one defect, and it is already reported below — saying the link is
        // also missing would report the same anchor twice.
        var asPlaceholder = (page.placeholderLinks || []).filter(function (l) { return same(l.text, want.text); })[0];
        entry.where = asPlaceholder
          ? 'on the page, but as a placeholder that goes nowhere'
          : 'no anchor on the page ' + (hrefOnly ? 'points here' : 'carries this label');
        if (!asPlaceholder) {
          var where = whereFrom([want]);
          out.push({
            expected: want.text, found: null,
            note: 'link not found on the page' + (where ? ' — ' + where : ''),
            severity: 'break', fromBrief: true, missing: 1
          });
        }
        return;
      }

      entry.in = byText.text || byText.href;
      entry.where = hrefOnly
        ? 'found as “' + byText.text + '”'
        : 'found, pointing at ' + (byText.href || 'nothing');

      if (want.href && !hrefOnly && !samePath(byText.href, want.href)) {
        entry.status = 'missing';
        entry.where = 'found, but pointing at ' + byText.href;
        out.push({ expected: want.text + ' → ' + want.href, found: byText.href, note: 'points somewhere else', severity: 'break', fromBrief: true });
      }
    });

    return { deviations: out, ledger: ledger };
  }

  function linkDeviations(expect, page, cfg, linkMatch) {
    var out = (linkMatch || linkMatches(expect, page)).deviations.slice();
    page.links.forEach(function (l) {
      if (internalPath(l.href)) {
        out.push(at({
          expected: null, found: l.href,
          note: 'author or /content/ path published to the live page', severity: 'break', rule: 'internal-path'
        }, page, l.at));
      }
      // The Tridion twin of the same defect: a link into the CME editor,
      // authored into body copy where a document link belongs.
      if (editorLinkRe(cfg).test(l.href)) {
        out.push(at({
          expected: null, found: l.href,
          note: 'this links into the CMS editor, not to a published page — an author pasted a CME URL',
          severity: 'break'
        }, page, l.at));
      }
    });

    // Neither of these needs the brief to be right about them.
    (page.placeholderLinks || []).forEach(function (l) {
      out.push(at({
        expected: null,
        found: l.text || '(no label)',
        note: l.href === '#' ? 'link still points at the placeholder href="#"' : 'link has no destination',
        severity: 'break'
      }, page, l.at));
    });
    (page.deadCtas || []).forEach(function (cta) {
      out.push(at({
        expected: null, found: cta.text,
        note: 'call to action is bare text with no link', severity: 'break'
      }, page, cta.at));
    });
    return out;
  }

  function structureDeviations(expect, page) {
    var out = [];

    // A heading that appears twice is a structural fault and needs no brief to
    // be one, so it is reported whether or not the brief listed any sections.
    // A heading nobody can see is not a duplicate anyone can read. The KONE
    // template stamps the window title into several display:none H2s, which
    // reported as three duplicates on a page that renders one.
    var seen = {};
    page.headings.filter(function (h) { return !h.hidden; }).forEach(function (h) {
      var k = normalise(h.text).toLowerCase();
      if (!k) return;
      if (seen[k]) {
        if (seen[k] === 1) {
          out.push(at({
            expected: h.text,
            note: 'this heading appears more than once on the page', severity: 'break'
          }, page, h.at));
        }
        seen[k]++;
      } else seen[k] = 1;
    });

    if (!expect.sections.length) return out;

    // A brief's numbered section marker (Emergency Braking Systems[2.1]) is
    // the same shape whether the page renders it as a real h1-h3 or as an
    // accordion question with no heading tag at all — a KONE AEM template
    // does the latter. Both count as "a heading the brief asked for exists
    // here", so the presence and order checks read a pool of both, merged
    // back into document order by offset. The duplicate-heading check above
    // is untouched: that one is about real HTML structure, and an accordion
    // legitimately reuses the same button markup for every question.
    var pageHeadings = page.headings
      .concat(page.triggerHeadings || [])
      .sort(function (a, b) { return a.at - b.at; })
      .map(function (h) { return normalise(h.text).toLowerCase(); });

    groupWants(expect.sections).forEach(function (group) {
      var pageCount = pageHeadings.filter(function (h) { return h === group.key; }).length;
      var where = whereFrom(group.wants);
      if (pageCount === 0) {
        out.push({
          expected: group.text,
          note: 'section heading missing from the page' + (where ? ' — ' + where : ''),
          severity: 'break', fromBrief: true, missing: group.wants.length
        });
        return;
      }
      countFindings(group, pageCount, out);
    });

    // Order is checked on the brief's sequence, independently of the counts.
    var cursor = -1;
    expect.sections.forEach(function (w) {
      var at = pageHeadings.indexOf(normalise(w.text).toLowerCase());
      if (at === -1) return;
      if (at < cursor) {
        out.push({ expected: w.text, note: 'section appears out of the brief\'s order', severity: 'break', fromBrief: true });
      }
      cursor = Math.max(cursor, at);
    });
    return out;
  }

  // Real defects first, things to glance at second — a reviewer should never
  // have to read past a low-priority check to find a break.
  function ordered(list) {
    return list.slice().sort(function (a, b) {
      var rank = { 'break': 0, 'check': 1 };
      return (rank[a.severity] || 0) - (rank[b.severity] || 0);
    });
  }

  // The one place the five categories are built, in their final order. Both
  // the normal comparison and the two guards that fall back to page-only
  // checks call this, so a reorder or a new category is one array to
  // change — not two that have to be kept in sync by hand, which is exactly
  // how Structure could have ended up before Body Text in one path and
  // after it in the other.
  function buildCategories(expect, page, cfg) {
    var bodyMatch = bodyMatches(expect, page);
    var linkMatch = linkMatches(expect, page);
    return [
      { id: 'metadata', label: 'Metadata', deviations: ordered(metadataDeviations(expect, page)) },
      { id: 'structure', label: 'Structure', deviations: ordered(structureDeviations(expect, page)) },
      { id: 'body', label: 'Body Text', ledger: bodyMatch.ledger,
        deviations: ordered(bodyDeviations(expect, page, bodyMatch)) },
      { id: 'images', label: 'Images', deviations: ordered(imageDeviations(expect, page, cfg.assetVariantPattern)) },
      { id: 'links', label: 'Hyperlinks / CTAs', ledger: linkMatch.ledger,
        deviations: ordered(linkDeviations(expect, page, cfg, linkMatch)) }
    ];
  }

  // The five categories with every brief-derived finding removed — what the
  // page says about itself. Used by both guards: a brief that could not be
  // read and a brief that was read wrongly should still surface these.

  function pageOnlyCategories(page, cfg) {
    var expect = { mode: null, metadata: {}, sections: [], body: [], images: [], links: [], frontMatter: [] };
    var categories = buildCategories(expect, page, cfg);
    var breaks = 0, checks = 0;
    categories.forEach(function (c) {
      c.deviations = c.deviations.filter(function (d) { return !d.fromBrief; });
      c.deviations.forEach(function (d) { if (d.severity === 'check') checks++; else breaks++; });
    });
    // An empty category here would render as "No deviations", and nothing in
    // it was checked — that is the false pass these guards exist to prevent.
    // Only categories that actually found something are shown.
    return {
      categories: categories.filter(function (c) { return c.deviations.length > 0; }),
      breaks: breaks,
      checks: checks
    };
  }

  // ─── FORM ASSEMBLY ID ────────────────────────────────────────────────────
  // Every KONE country site is expected to carry one FormAssembly id (a
  // campaign/landing page can carry its own instead) — config/sites.json
  // is the authoritative table, supplied by the user; this is its in-code
  // mirror, read only when the file fails to load (DEFAULT_COMPONENTS in
  // page-model.js is the precedent for this exact fallback shape).

  var DEFAULT_SITES = {
    countries: {
      'Germany': { domain: 'kone.de', formAssemblyId: '924', siteNames: [], siteNamesDraft: ['Deutschland'] },
      'Austria': { domain: 'kone.at', formAssemblyId: '770', siteNames: [], siteNamesDraft: ['Österreich'] },
      'Switzerland (DE)': { domain: 'kone.ch', langPath: 'de', formAssemblyId: '925', siteNames: [], siteNamesDraft: ['Schweiz'] },
      'Switzerland (FR)': { domain: 'kone.ch', langPath: 'fr', formAssemblyId: '926', siteNames: [], siteNamesDraft: ['Suisse'] },
      'Poland': { domain: 'kone.pl', formAssemblyId: '1145', siteNames: [], siteNamesDraft: ['Polska'] },
      'Czech Republic': { domain: 'kone.cz', formAssemblyId: '1148', siteNames: [], siteNamesDraft: ['Česká republika'] },
      'Slovakia': { domain: 'kone.sk', formAssemblyId: '1147', siteNames: [], siteNamesDraft: ['Slovensko'] },
      'France': { domain: 'kone.fr', formAssemblyId: '1489', siteNames: [], siteNamesDraft: ['France'] },
      'Belgium (FR)': { domain: 'kone.be', langPath: 'fr', formAssemblyId: '754', siteNames: [], siteNamesDraft: ['Belgique'] },
      'Belgium (NL)': { domain: 'kone.be', langPath: 'nl', formAssemblyId: '753', siteNames: [], siteNamesDraft: ['België'] },
      'Great Britain': { domain: 'kone.co.uk', formAssemblyId: '739', siteNames: [], siteNamesDraft: ['UK', 'United Kingdom'] },
      'Ireland': { domain: 'kone.ie', formAssemblyId: '794', siteNames: [], siteNamesDraft: ['Ireland'] },
      'Netherlands': { domain: 'kone.nl', formAssemblyId: '810', siteNames: [], siteNamesDraft: ['Nederland'] },
      'Spain': { domain: 'kone.es', formAssemblyId: '758', siteNames: ['España'], siteNamesDraft: [] },
      'Portugal': { domain: 'kone.pt', formAssemblyId: '777', siteNames: [], siteNamesDraft: ['Portugal'] },
      'Italy': { domain: 'kone.it', formAssemblyId: '733', siteNames: [], siteNamesDraft: ['Italia'] },
      'Sweden': { domain: 'kone.se', formAssemblyId: '695', siteNames: [], siteNamesDraft: ['Sverige'] },
      'Finland': { domain: 'kone.fi', formAssemblyId: '761', siteNames: [], siteNamesDraft: ['Suomi'] },
      'Denmark': { domain: 'kone.dk', formAssemblyId: '780', siteNames: [], siteNamesDraft: ['Danmark'] },
      'Norway': { domain: 'kone.no', formAssemblyId: '782', siteNames: [], siteNamesDraft: ['Norge'] },
      'Estonia': { domain: 'kone.ee', formAssemblyId: '877', siteNames: [], siteNamesDraft: ['Eesti'] },
      'Latvia': { domain: 'kone.lv', formAssemblyId: '874', siteNames: [], siteNamesDraft: ['Latvija'] },
      'Lithuania': { domain: 'kone.lt', formAssemblyId: '878', siteNames: [], siteNamesDraft: ['Lietuva'] },
      'Iceland': { domain: 'kone.is', formAssemblyId: '17', siteNames: [], siteNamesDraft: ['Ísland'] },
      'United States': { domain: 'kone.com', langPath: 'en-us', sitemap: 'https://www.kone.com/en-us/sitemap.xml',
        aemContentRoot: '/content/frontlines/us-temp/en', formAssemblyId: '1488', aemSite: 'us/en', koneCountry: 'USA',
        corporateTitle: false, titleSeparator: '|', siteNames: ['US'], siteNamesDraft: [] },
      'Canada (EN)': { domain: 'kone.ca', langPath: 'en', formAssemblyId: '779', siteNames: [], siteNamesDraft: ['Canada'] },
      'Canada (FR)': { domain: 'kone.ca', langPath: 'fr', formAssemblyId: '778', siteNames: [], siteNamesDraft: ['Canada'] },
      'India': { domain: 'kone.com', langPath: 'en-in', sitemap: 'https://www.kone.com/en-in/sitemap.xml',
        aemContentRoot: '/content/frontlines/in-temp/en', formerDomains: ['kone.in'],
        formAssemblyId: '1490', aemSite: 'in/en', koneCountry: 'India', corporateTitle: false, siteNames: ['India'], siteNamesDraft: [] },
      'UAE': { domain: 'kone.com', langPath: 'en-ae', sitemap: 'https://www.kone.com/en-ae/sitemap.xml', formerDomains: ['kone.ae'], formAssemblyId: '752', siteNames: [], siteNamesDraft: ['UAE', 'United Arab Emirates'] },
      'Bahrain': { domain: 'kone.bh', formAssemblyId: '821', siteNames: [], siteNamesDraft: ['Bahrain'] },
      'Egypt (EN)': { domain: 'kone.eg', langPath: 'en', formAssemblyId: '818', siteNames: [], siteNamesDraft: ['Egypt'] },
      'Egypt (AR)': { domain: 'kone.eg', langPath: 'ar', formAssemblyId: '818', siteNames: [], siteNamesDraft: ['Egypt'] },
      'Kuwait': { domain: 'kone.com.kw', formAssemblyId: '1143', siteNames: [], siteNamesDraft: ['Kuwait'] },
      'Oman': { domain: 'kone.om', formAssemblyId: '820', siteNames: [], siteNamesDraft: ['Oman'] },
      'Qatar': { domain: 'kone.qa', formAssemblyId: '819', siteNames: [], siteNamesDraft: ['Qatar'] },
      'Saudi Arabia': { domain: 'kone.sa', formAssemblyId: '817', siteNames: [], siteNamesDraft: ['Saudi Arabia'] },
      'Turkey': { domain: 'kone.com.tr', formAssemblyId: '786', siteNames: [], siteNamesDraft: ['Türkiye'] },
      'Kenya': { domain: 'kone.co.ke', formAssemblyId: '846', siteNames: [], siteNamesDraft: ['Kenya'] },
      'Morocco': { domain: 'kone.ma', formAssemblyId: '845', siteNames: [], siteNamesDraft: ['Maroc'] },
      'South Africa': { domain: 'kone.co.za', formAssemblyId: '791', siteNames: [], siteNamesDraft: ['South Africa'] },
      'Tunisia': { domain: 'kone.tn', formAssemblyId: '1054', siteNames: [], siteNamesDraft: ['Tunisie'] },
      'Uganda': { domain: 'kone.ug', formAssemblyId: '847', siteNames: [], siteNamesDraft: ['Uganda'] },
      'Singapore': { domain: 'kone.sg', formAssemblyId: '784', siteNames: [], siteNamesDraft: ['Singapore'] },
      'Indonesia (ID)': { domain: 'kone.co.id', langPath: 'id', formAssemblyId: '814', siteNames: [], siteNamesDraft: ['Indonesia'] },
      'Indonesia (EN)': { domain: 'kone.co.id', langPath: 'en', formAssemblyId: '814', siteNames: [], siteNamesDraft: ['Indonesia'] },
      'Vietnam (VI)': { domain: 'kone.vn', langPath: 'vi', formAssemblyId: '788', siteNames: [], siteNamesDraft: ['Việt Nam', 'Vietnam'] },
      'Vietnam (EN)': { domain: 'kone.vn', langPath: 'en', formAssemblyId: '788', siteNames: [], siteNamesDraft: ['Việt Nam', 'Vietnam'] },
      'Malaysia': { domain: 'kone.my', formAssemblyId: '830', siteNames: [], siteNamesDraft: ['Malaysia'] },
      'Thailand (EN)': { domain: 'kone.co.th', langPath: 'en', formAssemblyId: '832', siteNames: [], siteNamesDraft: ['Thailand'] },
      'Thailand (TH)': { domain: 'kone.co.th', langPath: 'th', formAssemblyId: '832', siteNames: [], siteNamesDraft: ['Thailand'] },
      // On kone.com since 2026-12: titles end " | KONE Philippines" (SEO agency, 2026-12-14).
      'Philippines': { domain: 'kone.com', langPath: 'en-ph', sitemap: 'https://www.kone.com/en-ph/sitemap.xml', formerDomains: ['kone.ph'],
        formAssemblyId: '785', corporateTitle: false, titleSeparator: '|', siteNames: ['Philippines'], siteNamesDraft: [] },
      'Slovenia': { domain: 'kone.si', siteNames: ['Slovenija'], siteNamesDraft: [] },
      'Australia': { domain: 'kone.com.au', siteNames: [], siteNamesDraft: ['Australia'] },
      'New Zealand': { domain: 'kone.co.nz', siteNames: [], siteNamesDraft: ['New Zealand'] },
      // From the country selector (2026-12-11): no form id or site name until the team supplies them.
      'China (ZH)': { domain: 'kone.cn', langPath: 'zh', siteNames: [], siteNamesDraft: [] },
      'China (EN)': { domain: 'kone.cn', langPath: 'en', siteNames: [], siteNamesDraft: [] },
      'Hong Kong (ZH)': { domain: 'kone.hk', langPath: 'zh', siteNames: [], siteNamesDraft: [] },
      'Hong Kong (EN)': { domain: 'kone.hk', langPath: 'en', siteNames: [], siteNamesDraft: [] },
      'Macao (ZH)': { domain: 'kone.hk', langPath: 'zh/macao', siteNames: [], siteNamesDraft: [] },
      // Macao's new English site went live on kone.com/en-mo (2026-12-14).
      'Macao (EN)': { domain: 'kone.com', langPath: 'en-mo', sitemap: 'https://www.kone.com/en-mo/sitemap.xml',
        corporateTitle: false, titleSeparator: '|', siteNames: ['Macao'], siteNamesDraft: [], siteNamesWrong: ['Macau'] },
      'Kazakhstan': { domain: 'kone.kz', siteNames: [], siteNamesDraft: [] },
      'Taiwan': { domain: 'kone.tw', siteNames: [], siteNamesDraft: [] },
      'Bosnia-Herzegovina': { domain: 'kone.ba', siteNames: [], siteNamesDraft: [] },
      'Bulgaria (EN)': { domain: 'kone.bg', langPath: 'en', siteNames: [], siteNamesDraft: [] },
      'Bulgaria (BG)': { domain: 'kone.bg', langPath: 'bg', siteNames: [], siteNamesDraft: [] },
      'Croatia (HR)': { domain: 'kone.hr', langPath: 'hr', siteNames: [], siteNamesDraft: [] },
      'Croatia (EN)': { domain: 'kone.hr', langPath: 'en', siteNames: [], siteNamesDraft: [] },
      'Cyprus (EL)': { domain: 'kone.com.cy', langPath: 'el', siteNames: [], siteNamesDraft: [] },
      'Cyprus (EN)': { domain: 'kone.com.cy', langPath: 'en', siteNames: [], siteNamesDraft: [] },
      'Greece (EL)': { domain: 'kone.gr', langPath: 'el', siteNames: [], siteNamesDraft: [] },
      'Greece (EN)': { domain: 'kone.gr', langPath: 'en', siteNames: [], siteNamesDraft: [] },
      'Hungary': { domain: 'kone.hu', siteNames: [], siteNamesDraft: [] },
      'Israel': { domain: 'kone.co.il', siteNames: [], siteNamesDraft: [] },
      'Macedonia': { domain: 'kone.mk', siteNames: [], siteNamesDraft: [] },
      'Montenegro': { domain: 'kone.me', siteNames: [], siteNamesDraft: [] },
      'Romania (RO)': { domain: 'kone.com.ro', langPath: 'ro', siteNames: [], siteNamesDraft: [] },
      'Romania (EN)': { domain: 'kone.com.ro', langPath: 'en', siteNames: [], siteNamesDraft: [] },
      'Serbia (SR)': { domain: 'kone.rs', langPath: 'sr', siteNames: [], siteNamesDraft: [] },
      'Serbia (EN)': { domain: 'kone.rs', langPath: 'en', siteNames: [], siteNamesDraft: [] },
      'Ukraine': { domain: 'kone.ua', siteNames: [], siteNamesDraft: [] },
      'Mexico': { domain: 'kone.mx', siteNames: [], siteNamesDraft: [] }
    },
    pageOverrides: []
  };

  function siteEntries(sitesCfg) {
    var countries = (sitesCfg && sitesCfg.countries) || {};
    return Object.keys(countries).map(function (name) {
      var c = countries[name] || {};
      return {
        name: name,
        base: name.replace(/\s*\([^)]*\)\s*$/, ''),
        domain: String(c.domain || '').toLowerCase(),
        langPath: c.langPath || null,
        formAssemblyId: c.formAssemblyId != null ? String(c.formAssemblyId) : null,
        siteNames: c.siteNames || [],
        siteNamesDraft: c.siteNamesDraft || [],
        siteNamesWrong: c.siteNamesWrong || [],
        aemSite: c.aemSite ? String(c.aemSite).toLowerCase() : null,
        koneCountry: c.koneCountry || null,
        corporateTitle: c.corporateTitle !== false,
        sitemap: c.sitemap || null,
        aemContentRoot: c.aemContentRoot ? String(c.aemContentRoot).replace(/\/+$/, '') : null,
        titleSeparator: c.titleSeparator || null,
        formerDomains: (c.formerDomains || []).map(function (x) { return String(x).toLowerCase(); })
      };
    });
  }

  // A market's place on its domain is its langPath: one segment on kone.be,
  // kone.ch and kone.ca (two languages each), possibly several (au/de), and
  // on kone.com a whole market (en-us) beside the corporate site. A page
  // belongs to a langPath when its path is that path or sits under it —
  // whole segments only, so /en-usa is not /en-us.
  function underLangPath(path, langPath) {
    var p = '/' + String(langPath || '').replace(/^\/+|\/+$/g, '').toLowerCase();
    return p !== '/' && (path === p || path.indexOf(p + '/') === 0);
  }

  // Picks the entry a page belongs to among those sharing its domain. The
  // longest matching langPath wins. With none matching: a domain whose
  // entries are one market's languages (kone.be) is ambiguous between them;
  // a domain shared by different markets (kone.com: KONE US beside the
  // corporate site) places the page in none of them, never in a guess.
  // Returns one entry, an { ambiguous: true, ... } marker, or null.
  function disambiguateByPath(hits, page) {
    var path = page && page.canonical ? pathOf(page.canonical) : null;
    var scoped = hits.filter(function (e) { return e.langPath; });
    var onPath = path ? scoped.filter(function (e) { return underLangPath(path, e.langPath); }) : [];
    if (onPath.length) {
      return onPath.sort(function (a, b) { return b.langPath.length - a.langPath.length; })[0];
    }
    var whole = hits.filter(function (e) { return !e.langPath; });
    if (whole.length === 1) return whole[0];
    var pool = whole.length ? whole : scoped;
    var oneMarket = pool.length > 1 && pool.every(function (e) { return e.base === pool[0].base; });
    return oneMarket ? { ambiguous: true, base: pool[0].base, candidates: pool } : null;
  }

  // Resolved from the brief's own declared Market row (e.g. "Italy") — the
  // literal, unambiguous value every real Tridion content brief carries.
  function countryByMarketName(name, sitesCfg, page) {
    var wanted = String(name || '').trim().toLowerCase();
    if (!wanted) return null;
    var hits = siteEntries(sitesCfg).filter(function (e) { return e.base.toLowerCase() === wanted; });
    // The brief names the market outright: its path only chooses a language.
    if (hits.length === 1) return hits[0];
    return hits.length ? disambiguateByPath(hits, page) : null;
  }

  // Resolved from the page's own canonical URL — the only signal available
  // when no brief is present (Brief mode) or the brief carries no Market row.
  function countryByDomain(page, sitesCfg) {
    if (!page || !page.canonical) return null;
    // A preview host is the same market as its live one: QA runs on
    // preview.kone.es before kone.es exists, and it is still a Spain page.
    var host = pageHost(page.canonical).replace(/^preview(-[a-z]+)?\./, '');
    var entries = siteEntries(sitesCfg);
    var hits = entries.filter(function (e) { return e.domain === host; });
    if (hits.length) return disambiguateByPath(hits, page);
    // A domain the market has moved from (kone.in → kone.com/en-in): its
    // pages are still that market's while they are live.
    return entries.filter(function (e) { return e.formerDomains.indexOf(host) !== -1; })[0] || null;
  }

  function resolveFormIdCountry(expect, page, sitesCfg) {
    var declared = expect && expect.metadata && expect.metadata.market;
    if (declared) {
      var byMarket = countryByMarketName(declared, sitesCfg, page);
      if (byMarket) return byMarket;
    }
    return countryByDomain(page, sitesCfg);
  }

  function formIdOverride(page, sitesCfg) {
    if (!page || !page.canonical) return null;
    var p = pathOf(page.canonical);
    var overrides = (sitesCfg && sitesCfg.pageOverrides) || [];
    for (var i = 0; i < overrides.length; i++) {
      var mp = pathOf(overrides[i].match);
      if (p === mp || p.indexOf(mp + '/') === 0) return overrides[i];
    }
    return null;
  }

  // The one check, shared by Compare, Brief and (later) a bulk QA mode —
  // each caller supplies whatever it has (a brief's expectations, or null;
  // a read page, or null) and gets back one of three outcomes, never
  // conflated: checked-and-clean (no severity), checked-and-wrong
  // (severity + expected/found), or not checked at all (its own note, so a
  // skip can never read like a pass).
  // "No deviations" alone was never enough — a check whose outcome is never
  // shown reads identically to a check that never ran. Every path below
  // carries a ready-made `row`, in the exact shape metadataRows() already
  // established ({field, source, expected, found, state, soft}), so the
  // found id and the country it was checked against are always on screen,
  // clean or not — app.js's existing renderRows() needs no changes at all.
  function formIdRow(source, expected, found, state) {
    return { field: 'Form Assembly ID', source: source || null, expected: expected || null,
      found: found || null, state: state, soft: false, basis: 'expected' };
  }

  // The form ids the page carries: the FormAssembly forms embedded in it
  // when there are any (AEM pages carry no digitalData at all), otherwise
  // the id its digitalData names (Tridion). AEM's own forms carry no
  // FormAssembly id — they are kept apart, named by their form path.
  // Returns { ids, source, forms, aem, paths, other }.
  function carriedFormIds(page) {
    var all = (page && page.forms) || [];
    var forms = all.filter(function (f) { return f.embed !== 'aem-form' && f.embed !== 'other'; });
    var aem = all.filter(function (f) { return f.embed === 'aem-form'; });
    var paths = [];
    aem.forEach(function (f) { if (f.formPath && paths.indexOf(f.formPath) === -1) paths.push(f.formPath); });
    var other = all.filter(function (f) { return f.embed === 'other'; });
    var ids = [];
    forms.forEach(function (f) { if (f.formId && ids.indexOf(f.formId) === -1) ids.push(f.formId); });
    if (forms.length) return { ids: ids, source: 'embedded', forms: forms, aem: aem, paths: paths, other: other };
    var dd = page && page.digitalData && page.digitalData.formAssemblyId;
    return { ids: dd ? [String(dd)] : [], source: dd ? 'digitalData' : null, forms: forms, aem: aem, paths: paths, other: other };
  }

  function aemFormsText(paths) { return 'AEM forms (' + paths.length + '): ' + paths.join(', '); }
  function sameFormPath(a, b) {
    function k(x) { return String(x || '').trim().toLowerCase().replace(/^\/+|\/+$/g, ''); }
    return k(a) === k(b);
  }

  function formIdFinding(expect, page, sitesCfg, opts) {
    sitesCfg = sitesCfg || DEFAULT_SITES;
    opts = opts || {};
    var carried = carriedFormIds(page);
    var aemOnly = !carried.ids.length && carried.paths.length > 0;
    var foundAll = carried.ids.length ? carried.ids.join(', ') : aemOnly ? aemFormsText(carried.paths) : null;
    var expectedId = null, label = null, override = null, country = null;
    // A crawl list may name an AEM form by its path rather than a number.
    if (opts.expectedFormId && !/^\d+$/.test(String(opts.expectedFormId))) {
      var wantPath = String(opts.expectedFormId);
      var hasPath = carried.paths.some(function (pth) { return sameFormPath(pth, wantPath); });
      if (hasPath) {
        return { checked: true, severity: null, country: 'expected for this URL', expected: wantPath, found: foundAll,
          row: formIdRow('expected for this URL', wantPath, foundAll, 'matches') };
      }
      return { checked: true, severity: 'break', country: 'expected for this URL', expected: wantPath, found: foundAll,
        note: 'AEM form ' + wantPath + ' was expected on this URL, but ' +
          (carried.paths.length ? 'the page carries ' + carried.paths.join(', ') : 'no AEM form was found on the page') + '.',
        row: formIdRow('expected for this URL', wantPath, foundAll, 'missing') };
    }
    // Only AEM forms: there is no FormAssembly id to compare. Which market
    // they belong to is the Form market check's question.
    if (aemOnly && !opts.expectedFormId) {
      country = resolveFormIdCountry(expect, page, sitesCfg);
      var market = country && !country.ambiguous ? country : null;
      var faId = market && market.formAssemblyId;
      var noteA = 'This page carries AEM forms only (' + carried.paths.length + ' distinct, ' + carried.aem.length +
        ' on the page)' + (faId ? ', so FormAssembly ' + faId + ' is not applicable' : '') +
        ' — the Form market check covers them.';
      return { checked: true, severity: null, aem: true, country: market ? market.name : null, expected: null, found: foundAll,
        note: noteA, row: Object.assign(formIdRow(market ? market.name : null, null, foundAll, 'aem'),
          { stateLabel: faId ? 'FormAssembly ' + faId + ' not applicable' : null }) };
    }
    if (opts.expectedFormId) {
      // Named for this very URL (a crawl list's expected_form_id): it wins
      // over the market's id, and needs no market at all.
      expectedId = String(opts.expectedFormId);
      label = 'expected for this URL';
    } else {
      country = resolveFormIdCountry(expect, page, sitesCfg);
      if (!country) {
        var note1 = 'This page’s market could not be determined (no Market row in the ' +
          'brief, and its domain is not one of the configured country sites), so its Form Assembly ID was not checked.';
        return { checked: false, country: null, note: note1, row: formIdRow(null, null, foundAll, 'not-checked') };
      }
      if (country.ambiguous) {
        var note2 = country.base + ' has more than one language variant configured, and ' +
          'nothing here (brief or page path) says which one this page is, so its Form Assembly ID was not checked.';
        return { checked: false, country: null, note: note2, row: formIdRow(country.base, null, foundAll, 'not-checked') };
      }
      override = formIdOverride(page, sitesCfg);
      expectedId = override ? String(override.formAssemblyId) : country.formAssemblyId;
      label = override ? (override.label || country.name + ' (page override)') : country.name;
      if (!expectedId) {
        var note3 = 'No expected Form Assembly ID is configured for ' + country.name + ' yet.';
        return { checked: false, country: label, note: note3, row: formIdRow(label, null, foundAll, 'not-checked') };
      }
    }
    // A form is there but no id could be read from it by any source.
    if (carried.forms.length && !carried.ids.length) {
      var noteU = 'This page carries a FormAssembly form, but no form id could be read from it ' +
        '(no tfa_dbFormId, form id, -WRPR wrapper, embed URL or data-target-id).';
      return { checked: true, severity: 'break', country: label, note: noteU,
        expected: expectedId, found: null, row: formIdRow(label, expectedId, null, 'missing') };
    }
    if (!carried.ids.length) {
      // No form at all is a fact about the page, not a failure — unless this
      // URL was named as carrying one.
      if (opts.expectedFormId) {
        return { checked: true, severity: 'break', country: label,
          note: 'Form ' + expectedId + ' was expected on this URL, but ' +
            (carried.paths.length ? 'the page carries AEM forms only (' + carried.paths.join(', ') + ').' : 'no form was found on the page.'),
          expected: expectedId, found: null, row: formIdRow(label, expectedId, null, 'missing') };
      }
      return { checked: true, severity: null, country: label, expected: expectedId, found: null, noForm: true,
        note: 'No forms found on this page.', row: formIdRow(label, expectedId, null, 'no-form') };
    }
    var wrong = carried.ids.filter(function (id) { return id !== expectedId; });
    if (wrong.length) {
      var how = carried.source === 'digitalData' ? 'carries Form Assembly ID ' + wrong.join(', ')
        : 'embeds FormAssembly form ' + wrong.map(function (id) {
          var f = carried.forms.filter(function (x) { return x.formId === id; })[0];
          return id + (f && f.scriptUrl ? ' (' + f.scriptUrl.replace(/^https?:\/\//, '') + ')' : f && f.idSource ? ' (' + f.idSource + ')' : '');
        }).join(', ');
      var note5 = 'This page ' + how + ', but ' + (opts.expectedFormId ? 'form ' + expectedId + ' was expected on this URL'
        : label + ' pages are expected to use ' + expectedId) + '.' +
        (!opts.expectedFormId && !override ? ' If this page is meant to carry its own form, add it to pageOverrides in config/sites.json.' : '');
      return { checked: true, severity: 'break', country: label, note: note5,
        expected: expectedId, found: foundAll, row: formIdRow(label, expectedId, foundAll, 'differs') };
    }
    return { checked: true, severity: null, country: label, expected: expectedId, found: foundAll,
      row: formIdRow(label, expectedId, foundAll, 'matches') };
  }

  // ─── FORM MARKET (AEM) ───────────────────────────────────────────────────
  // An AEM form says which market it serves twice: the experience fragment it
  // posts to (/content/experience-fragments/frontlines/<country>/<lang>/…)
  // and the koneCountry it sends with the lead. Both must be the page's own
  // market's: a form copied from another market's site sends its leads
  // there. A form with no koneCountry at all is not wrong on its face, but
  // nothing in it says where its leads go — a check for the team.
  // Returns null (no AEM forms), or { checked, findings[], row, note }.
  function aemMarketFinding(expect, page, sitesCfg) {
    sitesCfg = sitesCfg || DEFAULT_SITES;
    var aem = carriedFormIds(page).aem;
    if (!aem.length) return null;
    var groups = [], byPath = {};
    aem.forEach(function (f) {
      var g = byPath[f.formPath];
      if (!g) { g = byPath[f.formPath] = { path: f.formPath, site: f.aemSite, countries: [], topics: [], count: 0, missing: 0, where: f.where || null }; groups.push(g); }
      g.count++;
      if (f.topic && g.topics.indexOf(f.topic) === -1) g.topics.push(f.topic);
      if (f.koneCountry) { if (g.countries.indexOf(f.koneCountry) === -1) g.countries.push(f.koneCountry); } else g.missing++;
    });
    function named(g) { return g.path + (g.count > 1 ? ' (' + g.count + ' topics)' : ''); }
    function list(xs) { return xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }
    var sites = [];
    groups.forEach(function (g) { if (g.site && sites.indexOf(g.site) === -1) sites.push(g.site); });
    var kcs = [];
    groups.forEach(function (g) { g.countries.forEach(function (c) { if (kcs.indexOf(c) === -1) kcs.push(c); }); });
    var found = (sites.length ? 'frontlines/' + sites.join(', frontlines/') : 'no AEM site') +
      ' · koneCountry ' + (kcs.length ? kcs.join(', ') : 'none');
    var findings = [];
    if (sites.length > 1) {
      findings.push({ severity: 'break', found: found,
        note: 'the forms on this page post to more than one market\'s AEM site — ' + sites.map(function (st) {
          return 'frontlines/' + st + ': ' + groups.filter(function (g) { return g.site === st; }).map(named).join(', ');
        }).join('; ') + ' — every form on a page should belong to the same market' });
    }
    var country = resolveFormIdCountry(expect, page, sitesCfg);
    var market = country && !country.ambiguous ? country : null;
    if (!market || !market.aemSite) {
      var why = !country ? 'the page\'s market could not be determined'
        : country.ambiguous ? country.base + '\'s language version could not be determined'
        : 'no AEM site is configured for ' + country.name + ' (aemSite in config/sites.json)';
      return { checked: false, findings: findings, note: 'Form market not checked — ' + why + '.',
        row: { field: 'Form market', source: market ? market.name : null, expected: null, found: found,
          state: 'not-checked', stateLabel: why, soft: false, basis: 'expected' } };
    }
    var want = market.aemSite;
    groups.forEach(function (g) {
      if (!g.site) {
        findings.push({ severity: 'check', found: g.path, where: g.where,
          note: 'form ' + named(g) + ' posts to no frontlines/<country>/<language> site, so which market it serves could not be read' });
      } else if (g.site !== want) {
        findings.push({ severity: 'break', found: 'frontlines/' + g.site, expected: 'frontlines/' + want, where: g.where,
          note: 'form ' + named(g) + ' posts to frontlines/' + g.site + ' — another market\'s form — on a ' + market.name +
            ' page (expected frontlines/' + want + ')' });
      }
      if (market.koneCountry) {
        g.countries.filter(function (c) { return c !== market.koneCountry; }).forEach(function (c) {
          findings.push({ severity: 'break', found: 'koneCountry ' + c, expected: 'koneCountry ' + market.koneCountry, where: g.where,
            note: 'form ' + named(g) + ' sends koneCountry ' + c + '; ' + market.name + ' leads need ' + market.koneCountry });
        });
      }
    });
    var silent = groups.filter(function (g) { return g.missing > 0; });
    if (silent.length) {
      findings.push({ severity: 'check', found: list(silent.map(named)),
        note: list(silent.map(named)) + (silent.length === 1 ? ' carries' : ' carry') + ' no koneCountry — confirm ' +
          (silent.length === 1 ? 'its' : 'their') + ' leads route to ' + market.name +
          (silent.some(function (g) { return g.topics.length; }) ? ' (topics: ' + list(silent.reduce(function (all, g) { return all.concat(g.topics); }, [])) + ')' : '') });
    }
    var worst = findings.some(function (f) { return f.severity === 'break'; }) ? 'differs' : 'matches';
    var label = 'frontlines/' + want + (market.koneCountry ? ' · koneCountry ' + market.koneCountry : '');
    return { checked: true, findings: findings, country: market.name,
      row: { field: 'Form market', source: market.name, expected: label, found: found, state: worst,
        stateLabel: silent.length && worst === 'matches' ? 'koneCountry missing on ' + silent.length + ' form' + (silent.length === 1 ? '' : 's') : null,
        soft: false, basis: 'expected' } };
  }

  // Analyse mode has no page at all — only the question "what should this
  // market's pages carry." Resolves the country only and never looks at a
  // real page, so it can only ever be a suggestion, never a mismatch.
  function suggestFormId(marketName, sitesCfg) {
    sitesCfg = sitesCfg || DEFAULT_SITES;
    if (!marketName) return null;
    var country = countryByMarketName(marketName, sitesCfg, null);
    if (!country || country.ambiguous || !country.formAssemblyId) return null;
    return { market: country.name, formAssemblyId: country.formAssemblyId };
  }

  function formIdCategory(expect, page, sitesCfg) {
    var f = formIdFinding(expect, page, sitesCfg);
    // rows renders in both of renderCategory()'s branches (clean and not) —
    // the same mechanism categories[0].rows already uses for Metadata — so
    // the found id and its country are on screen whether this is clean,
    // wrong, or never checked at all.
    var cat = { id: 'formId', label: 'Form Assembly ID', deviations: [], rows: [f.row] };
    if (!f.checked) { cat.note = f.note; return cat; }
    if (f.severity) cat.deviations.push({ severity: f.severity, note: f.note, expected: f.expected, found: f.found });
    return cat;
  }

  // ─── PICKING A BRIEF ─────────────────────────────────────────────────────
  // Compare has always assumed one brief matches one page. This answers
  // "which of several candidate briefs actually goes with this page" —
  // a ranking step that runs before the ordinary compare() above, not a new
  // mode of it: compare()'s one-brief-one-page contract is untouched.

  // What a brief itself declares about which page it targets: an explicit
  // URL Path if it has one (new-page/content-update briefs), else a
  // declared target market resolved to a domain (localization briefs).
  // Null when the brief declares neither — it isn't disqualified, it just
  // carries no fast-path evidence and falls to coverage scoring below.
  function declaredSignal(text, workTypeId, marketConfig) {
    var expect = readBrief(text, workTypeId, marketConfig);
    if (expect.metadata.canonical) {
      return { kind: 'url', path: pathOf(expect.metadata.canonical),
        label: 'declares URL Path ' + expect.metadata.canonical };
    }
    var model = Brief.parse(text, marketConfig);
    var market = model.targetMarket && Brief.marketOf(model, model.targetMarket);
    if (market) {
      return { kind: 'market', domain: market.domain.toLowerCase(),
        label: 'declares market ' + model.targetMarket + ' (' + market.domain + ')' };
    }
    return null;
  }

  function create(config) {
    var cfg = (config && config['work-types'] && config['work-types'].compare) || {};
    var supported = cfg.workTypes || ['new-page', 'localization', 'content-update', 'keyword-update'];
    var workTypesConfig = (config && config['work-types']) || {};
    var sitesCfg = (config && config['sites']) || DEFAULT_SITES;

    function compare(briefText, html, options) {
      options = options || {};
      var workTypeId = options.workTypeId || 'new-page';

      if (supported.indexOf(workTypeId) === -1) {
        return {
          generatedAt: new Date().toISOString(),
          supported: false,
          workTypeId: workTypeId,
          note: 'There is no built page to read for this kind of job — check it by following the URL instead.',
          categories: []
        };
      }

      var page = readPage(html, cfg);
      var expect = readBrief(briefText, workTypeId, workTypesConfig);

      // The bug this exists to prevent: zero expectations compared against any
      // page yields zero deviations, and five empty categories read exactly
      // like a pass. A comparison that never happened must never look like one
      // that succeeded.
      var expectationCount =
        Object.keys(expect.metadata).filter(function (k) { return expect.metadata[k]; }).length +
        expect.sections.length + expect.body.length + expect.images.length + expect.links.length;

      if (expectationCount === 0) {
        // Nothing to compare against does not mean nothing to say. The checks
        // that read the page alone — placeholder links, dead CTAs, a figure
        // that contradicts its caption, a heading used twice — are as true
        // without a brief as with one, so they are still reported here.
        var pageOnly = pageOnlyCategories(page, cfg);
        return {
          generatedAt: new Date().toISOString(),
          supported: true,
          unreadable: true,
          workTypeId: workTypeId,
          mode: expect.mode,
          regionVia: page.regionVia,
          note: 'Nothing could be read out of this brief, so there was nothing to compare the page against — ' +
                'this is not a pass. A localization brief needs either tab-separated columns or the localized ' +
                'copy as text; a new-page brief needs its Meta Title, Meta Description and URL Path lines. ' +
                'The findings below come from the page alone and need no brief to be right.',
          breaks: pageOnly.breaks,
          checks: pageOnly.checks,
          categories: pageOnly.categories
        };
      }

      var categories = buildCategories(expect, page, cfg);
      // A sixth, independent category — not "does the page match this brief"
      // like the five above, but "does this page carry the form its country
      // is supposed to." Kept out of coverage/briefFailures below (it never
      // sets d.fromBrief) so it cannot quietly inflate or dilute that number.
      categories.push(formIdCategory(expect, page, sitesCfg));

      // The question the tool exists to answer is not "what is different" but
      // "is everything the brief asked for actually on the page". Counting that
      // is what makes the two failure modes legible without a heuristic: zero
      // of zero is a brief that did not parse, and two of seventy-four is a
      // brief that parsed wrongly. Both used to need a special guard to read.
      // Count the occurrences that are short, not the findings — one finding can
      // stand for a line the brief asked for twice and the page carries once.
      var briefFailures = 0;
      categories.forEach(function (c) {
        c.deviations.forEach(function (d) {
          // A deviation with no missing count at all defaults to 1 — most
          // deviations never set it. An explicit 0 must stay 0: that's how
          // a row's second and later absent fragments say "already counted
          // by the first one", and `d.missing || 1` was silently turning
          // that 0 back into a 1, over-counting a multi-sentence miss.
          if (d.fromBrief) briefFailures += (d.missing != null ? d.missing : 1);
        });
      });
      var coverage = {
        total: expectationCount,
        found: Math.max(0, expectationCount - briefFailures),
        missing: briefFailures,
        complete: briefFailures === 0
      };
      var missRate = expectationCount > 0 ? briefFailures / expectationCount : 0;

      // A near-total miss still says the brief was probably misread rather than
      // the page badly built — but with the count on screen, suppressing the
      // findings would hide the very thing that explains it. Warn, and show.
      var suspectParse = expectationCount >= 8 && missRate >= 0.9;

      // Metadata is always shown, brief or no brief, so the author can see what
      // the page carries. The rows carry their own state.
      var defined = metadataDefined(expect, page);
      categories[0].rows = metadataRows(expect, page);
      if (!defined.length) {
        categories[0].note = 'The brief defines no metadata, so none of it was checked — this is not a pass. ' +
          'What the page carries is listed below for reference.';
      }
      // A front-matter row whose label the tool does not recognise is kept out
      // of the body copy, which means it is also never compared against
      // anything. Saying so is the difference between a row that was checked
      // and a row that was quietly ignored.
      if (expect.frontMatter && expect.frontMatter.length) {
        var unread = expect.frontMatter.map(function (f) { return f.label; }).join(', ');
        categories[0].note = (categories[0].note ? categories[0].note + ' ' : '') +
          'The brief also declares ' + unread + ' — not a field this tool knows how to check, so ' +
          (expect.frontMatter.length === 1 ? 'it was' : 'they were') + ' read as front matter and left alone.';
      }

      var breaks = 0, checks = 0;
      categories.forEach(function (c) {
        c.deviations.forEach(function (d) { if (d.severity === 'check') checks++; else breaks++; });
      });

      return {
        generatedAt: new Date().toISOString(),
        supported: true,
        unreadable: false,
        workTypeId: workTypeId,
        mode: expect.mode,
        expectations: expectationCount,
        coverage: coverage,
        suspectParse: suspectParse,
        parseNote: suspectParse
          ? coverage.found + ' of ' + coverage.total + ' items from the brief were found on the page. ' +
            'Failing nearly everything usually means the brief was read wrongly rather than the page built ' +
            'wrongly — the brief was read as ' + (expect.mode === 'columns' ? 'a table, so check the column ' +
            'order and that no row has been torn in half.' : 'prose, so check that its table columns survived ' +
            'the paste — upload an Excel or Word brief rather than pasting it.')
          : null,
        metadataChecked: defined,
        regionVia: page.regionVia,
        breaks: breaks,
        checks: checks,
        categories: categories
      };
    }

    // candidates: [{id, label, text, workTypeId}] — workTypeId supplied by
    // the caller, which already classifies each brief via engine.analyse()
    // before calling compare() today; this stays engine-agnostic, the same
    // boundary compare.js already keeps.
    //
    // Never picks silently, the same shape filler.js's find() already
    // established: how names which signal decided, candidates always carry
    // every candidate's evidence, picked is null whenever it isn't sure.
    // "Confident" reuses engine.js's classify() rule — the winner beats the
    // runner-up outright, or there is no runner-up — rather than inventing
    // a margin to defend later.
    function pickBrief(candidates, html) {
      var page = readPage(html, cfg);
      var pagePath = pathOf(page.canonical || '');
      var host = pageHost(page.canonical);

      var declared = candidates.map(function (c) {
        var sig = declaredSignal(c.text, c.workTypeId, workTypesConfig);
        var matches = !!sig && !!page.canonical &&
          (sig.kind === 'url' ? sig.path === pagePath : host === sig.domain);
        return { candidate: c, signal: sig, matches: matches };
      });
      var urlHits = declared.filter(function (d) { return d.matches; });

      if (urlHits.length === 1) {
        return {
          how: 'declared-url', picked: urlHits[0].candidate,
          reason: urlHits[0].candidate.label + ' ' + urlHits[0].signal.label + ', which matches the page.',
          candidates: declared.map(function (d) {
            return { id: d.candidate.id, label: d.candidate.label, declared: d.signal, matches: d.matches, coverage: null };
          })
        };
      }

      // No declared match, or more than one — content coverage decides.
      // Both of compare()'s early-return shapes (unsupported work type,
      // unreadable brief) carry no coverage field at all, which scores 0
      // here — exactly right: a candidate this can't even read loses the
      // ranking on its own.
      var scored = candidates.map(function (c) {
        var result = compare(c.text, html, { workTypeId: c.workTypeId });
        var score = (result.coverage && result.coverage.total) ? result.coverage.found / result.coverage.total : 0;
        return {
          candidate: c, score: score,
          declared: (declared.filter(function (d) { return d.candidate === c; })[0] || {}).signal || null
        };
      }).sort(function (a, b) { return b.score - a.score; });

      if (!scored.length) return { how: 'none', picked: null, reason: 'No candidate briefs given.', candidates: [] };

      var top = scored[0], runnerUp = scored[1];
      var confident = top.score > 0 && (!runnerUp || top.score > runnerUp.score);
      var candOut = scored.map(function (s) {
        return { id: s.candidate.id, label: s.candidate.label, declared: s.declared, matches: false, coverage: s.score };
      });

      if (confident) {
        return {
          how: 'coverage', picked: top.candidate,
          reason: top.candidate.label + ' covers ' + Math.round(top.score * 100) + '% of the page, ahead of the rest.',
          candidates: candOut
        };
      }
      return {
        how: 'ambiguous', picked: null,
        reason: urlHits.length > 1
          ? urlHits.length + ' briefs all declare a URL that matches this page, and content coverage does not separate them either.'
          : 'No brief declares a URL or market that matches this page, and content coverage does not separate them clearly.',
        candidates: candOut
      };
    }

    return {
      compare: compare,
      pickBrief: pickBrief,
      readPage: function (h) { return readPage(h, cfg); },
      // Exposed so a caller reading raw markup for something readPage does
      // not extract on its own (page-model.js's <details>/<summary> scan)
      // can still work in the same substring readPage's own offsets are
      // relative to, rather than guessing where the main region starts.
      mainRegion: function (h) { return mainRegion(h, (cfg && cfg.contentSelectors) || ['main', '[role=main]']); },
      readBrief: readBrief,
      briefFrom: function (h) { return briefFrom(h, cfg); },
      // Exposed so Brief mode (no brief text at all — only a page) and a
      // future bulk QA mode can run the same check compare() uses above,
      // without a brief: pass expect: null to resolve the country from the
      // page's own domain alone.
      formIdFinding: function (expect, page, opts) { return formIdFinding(expect, page, sitesCfg, opts); },
      aemMarketFinding: function (expect, page) { return aemMarketFinding(expect, page, sitesCfg); },
      // Every finding the page carries about itself, with no brief at all —
      // QA starts from these rather than re-implementing any of them.
      pageOnlyCategories: function (page) { return pageOnlyCategories(page, cfg); },
      // Analyse mode's equivalent, with no page to check against at all —
      // see suggestFormId's own comment for why it is a separate function.
      suggestFormId: function (marketName) { return suggestFormId(marketName, sitesCfg); },
      // The page's market from the site registry — the brief's Market row
      // first, else the canonical host and language path. One entry, an
      // { ambiguous } marker, or null; never a guess.
      marketOf: function (expect, page) { return resolveFormIdCountry(expect, page, sitesCfg); },
      siteEntries: function () { return siteEntries(sitesCfg); },
      // Exposed so a test can assert a location without a defect to hang it
      // on — the id-less carousel ships no defect on the real page.
      placeIn: placeOf,
      // The page's components over the whole document (not only the content
      // region), with the label a finding uses — for placing links that sit
      // in the header or footer as well as in the content.
      modules: function (h) { return modulesIn(String(h == null ? '' : h), cfg); },
      forms: formsIn,
      moduleLabel: moduleLabel,
      splitRows: splitRows,
      normalise: normalise,
      pathOf: pathOf,
      internalPath: internalPath,
      teasers: teasersIn,
      assetIdentity: function (v) { return assetIdentity(v, cfg.assetVariantPattern); }
    };
  }

  return { create: create, DEFAULT_SITES: DEFAULT_SITES };
}));
