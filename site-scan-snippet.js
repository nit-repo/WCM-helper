/* site-scan-snippet.js — WCM Helper's Site scan, run on a site behind sign-in.
 *
 * The AEM test site sits behind Microsoft sign-in, so neither WCM Helper nor
 * its backend can fetch it. This runs inside your own signed-in tab on that
 * site instead (as a bookmarklet, or pasted into the console — see
 * site-scan.html), and only reads:
 *
 *   1. the site's sitemap (it asks which, and guesses from the page's path:
 *      /en-mo/… → /content/frontlines/mo/en.sitemap.xml);
 *   2. every page the sitemap lists, two at a time;
 *   3. every distinct page on the same site those pages link to, once, for
 *      its status — so a link to an unpublished page that was not stripped
 *      shows up as the 404 it is.
 *
 * GET only, on this site's own origin, with your own sign-in. Nothing is
 * sent anywhere: the result is one JSON file, downloaded, which WCM Helper's
 * Site scan tab imports and judges with the same checks as a single page.
 * The checks themselves are not in here — this file only collects.
 *
 * Each page is kept slimmed: no scripts, styles, SVG or comments, and no
 * image srcset, so a few hundred pages make a file of a few megabytes.
 */
(function () {
  'use strict';

  var FORMAT = 1;
  var MAX_PAGES = 3000;
  var MAX_LINKS = 3000;
  var AT_ONCE = 2;

  if (window.__wcmScan && window.__wcmScan.running) {
    window.alert('A WCM Helper site scan is already running in this tab.');
    return;
  }
  var run = window.__wcmScan = { running: true, stop: false };
  var origin = location.origin;

  function guessSitemap() {
    var p = location.pathname;
    var short = /^\/([a-z]{2})-([a-z]{2})(?=[\/.]|$)/i.exec(p);
    if (short) return '/content/frontlines/' + short[2].toLowerCase() + '/' + short[1].toLowerCase() + '.sitemap.xml';
    var raw = /^\/content\/frontlines\/([^\/]+)\/([a-z]{2})(?=[\/.]|$)/i.exec(p);
    if (raw) return '/content/frontlines/' + raw[1] + '/' + raw[2] + '.sitemap.xml';
    return '/sitemap.xml';
  }

  var answer = window.prompt('WCM Helper site scan — read-only, GET requests on ' + origin + ' only.\n\nSitemap to read:', guessSitemap());
  if (answer === null) { run.running = false; return; }
  var sitemapUrl;
  try { sitemapUrl = new URL(String(answer).trim() || guessSitemap(), origin); } catch (e) { sitemapUrl = null; }
  if (!sitemapUrl || sitemapUrl.origin !== origin) {
    run.running = false;
    window.alert('The sitemap has to be on this site (' + origin + ') — the scan reads this site only.');
    return;
  }

  // ─── THE OVERLAY ───────────────────────────────────────────────────────
  // Built with DOM calls, never innerHTML: page titles and URLs go in as text.
  var box = document.createElement('div');
  box.id = '__wcmscan__';
  box.setAttribute('style', 'position:fixed;right:16px;bottom:16px;z-index:2147483647;width:360px;max-width:calc(100% - 32px);' +
    'background:#FFFFFF;color:#141414;border:1px solid #E6E6E6;border-top:4px solid #1450F5;border-radius:8px;padding:16px 18px;' +
    'font:13px/1.5 Inter,system-ui,-apple-system,Arial,sans-serif;text-align:left;box-sizing:border-box');
  var kicker = document.createElement('div');
  kicker.setAttribute('style', 'font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#1450F5;margin-bottom:6px');
  kicker.textContent = 'WCM Helper site scan';
  var line = document.createElement('div');
  line.setAttribute('style', 'font-size:14px;font-weight:600;margin-bottom:4px');
  var detail = document.createElement('div');
  detail.setAttribute('style', 'color:#727272;word-break:break-word');
  var button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('style', 'margin-top:10px;font:inherit;font-weight:600;background:#FFFFFF;color:#1450F5;border:1px solid #1450F5;border-radius:8px;padding:5px 14px;cursor:pointer');
  button.textContent = 'Stop and save what was read';
  button.addEventListener('click', function () {
    if (run.running) { run.stop = true; button.disabled = true; button.textContent = 'Stopping…'; }
    else if (box.parentNode) box.parentNode.removeChild(box);
  });
  box.appendChild(kicker); box.appendChild(line); box.appendChild(detail); box.appendChild(button);
  document.body.appendChild(box);
  function say(head, more) { line.textContent = head; detail.textContent = more || ''; }

  // ─── READING ───────────────────────────────────────────────────────────

  function get(url) {
    return fetch(url, { method: 'GET', credentials: 'same-origin', redirect: 'follow', cache: 'no-store' })
      .then(function (res) {
        var type = res.headers.get('content-type') || '';
        return res.text().then(function (text) {
          return { status: res.status, finalUrl: res.url || url, type: type, text: text };
        });
      }, function (err) {
        return { status: 0, finalUrl: url, type: '', text: '', error: String((err && err.message) || err) };
      });
  }

  function decode(s) {
    return String(s).replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
  }

  function locsIn(xml) {
    var out = [], m, re = /<loc>([\s\S]*?)<\/loc>/gi;
    while ((m = re.exec(xml)) !== null) out.push(decode(m[1]));
    return out;
  }

  // A sitemap can name its pages on the live host or by content path; the
  // scan reads each one here, on this site, by the same path.
  function here(url) {
    try {
      var u = new URL(url, origin);
      return origin + u.pathname + u.search;
    } catch (e) { return null; }
  }

  function slim(html) {
    return String(html)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|noscript|template|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/\s(srcset|sizes|data-srcset)\s*=\s*("[^"]*"|'[^']*')/gi, '')
      .replace(/[ \t]*\n\s*/g, '\n')
      .replace(/[ \t]{2,}/g, ' ');
  }

  function titleOf(html) {
    var m = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    return m ? decode(m[1].replace(/\s+/g, ' ')) : null;
  }

  // The same-site pages a page links to: absolute, no #fragment, no assets.
  function linkTargets(html, base) {
    var out = [], m, re = /<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    while ((m = re.exec(html)) !== null) {
      var href = decode(m[1] !== undefined ? m[1] : m[2]);
      if (!href || /^(#|mailto:|tel:|javascript:|data:)/i.test(href)) continue;
      var u;
      try { u = new URL(href, base); } catch (e) { continue; }
      if (u.origin !== origin) continue;
      if (/^\/content\/dam\//i.test(u.pathname) || /\.(pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|pptx?|mp4|mp3)$/i.test(u.pathname)) continue;
      out.push(u.origin + u.pathname + u.search);
    }
    return out;
  }

  // n requests at a time, until the list is done or Stop is pressed.
  function pool(items, n, work, progress) {
    return new Promise(function (resolve) {
      var next = 0, active = 0, done = 0;
      function pump() {
        if ((run.stop || next >= items.length) && active === 0) { resolve(); return; }
        while (!run.stop && active < n && next < items.length) {
          var item = items[next++];
          active++;
          work(item).then(null, function () {}).then(function () {
            active--; done++;
            progress(done);
            pump();
          });
        }
      }
      pump();
    });
  }

  var started = new Date().toISOString();
  var result = { type: 'wcm-site-scan', format: FORMAT, origin: origin, sitemap: sitemapUrl.href,
    sitemapUrls: [], startedAt: started, finishedAt: null, partial: false, notes: [], pages: [], links: [] };

  say('Reading the sitemap…', sitemapUrl.href);
  get(sitemapUrl.href).then(function (res) {
    if (res.status !== 200) throw new Error('the sitemap answered ' + (res.status || res.error || 'nothing'));
    var locs = locsIn(res.text);
    if (!/<sitemapindex\b/i.test(res.text)) return locs;
    // A sitemap index: read each sitemap it names, on this site.
    var all = [];
    var children = locs.map(here).filter(Boolean).slice(0, 50);
    return pool(children, AT_ONCE, function (child) {
      return get(child).then(function (r) { if (r.status === 200) all = all.concat(locsIn(r.text)); });
    }, function (n) { say('Reading the sitemap index…', n + ' of ' + children.length + ' sitemaps'); }).then(function () { return all; });
  }).then(function (locs) {
    result.sitemapUrls = locs;
    var seen = {}, pages = [];
    locs.forEach(function (loc) {
      var u = here(loc);
      if (u && !seen[u]) { seen[u] = true; pages.push(u); }
    });
    if (!pages.length) throw new Error('the sitemap lists no pages');
    if (pages.length > MAX_PAGES) {
      result.notes.push('The sitemap lists ' + pages.length + ' pages; the first ' + MAX_PAGES + ' were read.');
      pages = pages.slice(0, MAX_PAGES);
    }
    var byUrl = {};
    return pool(pages, AT_ONCE, function (url) {
      return get(url).then(function (r) {
        var isHtml = /html/i.test(r.type) || /^\s*<(!doctype|html)/i.test(r.text);
        var p = { url: url, finalUrl: r.finalUrl, status: r.status, title: isHtml ? titleOf(r.text) : null,
          html: isHtml ? slim(r.text) : null };
        if (r.error) p.error = r.error;
        result.pages.push(p);
        byUrl[url] = byUrl[r.finalUrl] = p;
      });
    }, function (n) { say('Reading pages… ' + n + ' of ' + pages.length, 'Two at a time, GET only. Stop keeps what was read.'); })
      .then(function () { return byUrl; });
  }).then(function (byUrl) {
    if (run.stop) { result.partial = true; return null; }
    // Every same-site page the pages link to, once.
    var seen = {}, targets = [];
    result.pages.forEach(function (p) {
      if (!p.html) return;
      linkTargets(p.html, p.finalUrl).forEach(function (u) {
        if (seen[u]) return;
        seen[u] = true;
        if (byUrl[u]) result.links.push({ url: u, status: byUrl[u].status, finalUrl: byUrl[u].finalUrl });
        else targets.push(u);
      });
    });
    if (targets.length > MAX_LINKS) {
      result.notes.push(targets.length + ' linked pages were not in the sitemap; the first ' + MAX_LINKS + ' were checked.');
      targets = targets.slice(0, MAX_LINKS);
    }
    return pool(targets, AT_ONCE, function (url) {
      return get(url).then(function (r) {
        var l = { url: url, status: r.status, finalUrl: r.finalUrl };
        if (r.error) l.error = r.error;
        result.links.push(l);
      });
    }, function (n) { say('Checking linked pages… ' + n + ' of ' + targets.length, 'Pages the site links to that its sitemap does not list.'); });
  }).then(function () {
    if (run.stop) result.partial = true;
    finish();
  }, function (err) {
    run.running = false;
    button.disabled = false;
    button.textContent = 'Close';
    say('The scan stopped', 'Could not continue: ' + (err && err.message ? err.message : err) + '. Nothing was saved.');
  });

  function finish() {
    result.finishedAt = new Date().toISOString();
    var json = JSON.stringify(result);
    var name = 'wcm-site-scan-' + location.hostname + '-' + result.finishedAt.slice(0, 16).replace(/[:T]/g, '-') + '.json';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); if (a.parentNode) a.parentNode.removeChild(a); }, 1000);
    run.running = false;
    button.disabled = false;
    button.textContent = 'Close';
    var mb = (json.length / 1048576).toFixed(1);
    say((result.partial ? 'Stopped — saved ' : 'Done — ') + result.pages.length + ' pages, ' + result.links.length + ' links',
      name + ' (' + mb + ' MB) is downloading. Import it in WCM Helper → Site scan.' +
      (json.length > 25 * 1048576 ? ' It is large; the import may take a while.' : ''));
  }
}());
