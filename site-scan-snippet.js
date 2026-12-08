/* site-scan-snippet.js — WCM Helper's site script, run on a site behind sign-in.
 *
 * The AEM test site sits behind Microsoft sign-in, so neither WCM Helper nor
 * its backend can fetch it. This runs inside your own signed-in tab on that
 * site instead (as a bookmarklet, or pasted into the console — see
 * site-scan.html), and only reads:
 *
 *   1. the site's sitemap. It asks which, and suggests one: on an AEM page
 *      the path gives it (/en-mo/… → /content/frontlines/mo/en.sitemap.xml);
 *      elsewhere — a Tridion preview site — it reads the Sitemap: lines of
 *      the site's robots.txt, then tries /sitemap.xml. A list of page URLs
 *      on the site can be given instead;
 *   2. every page the sitemap lists, two at a time;
 *   3. every distinct page on the same site those pages link to, once, for
 *      its status — so a link to an unpublished page that was not stripped
 *      shows up as the 404 it is.
 *
 * GET only, on this site's own origin, with your own sign-in. Nothing is
 * sent anywhere: the result is one JSON file, downloaded, which WCM Helper
 * imports under QA → Site script and judges with every check a single
 * pasted page gets.
 * The checks themselves are not in here — this file only collects.
 *
 * Each page is kept slimmed for size: no styles, SVG, comments or image
 * srcset, and only the scripts QA reads — every <script src> (a form's
 * embed or publish script), the digitalData object, JSON-LD. A few hundred
 * pages make a file of a few megabytes, and every QA check runs on them.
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

  var AUTO = 'find it (robots.txt, then /sitemap.xml)';

  // An AEM page names its own sitemap by its path; anything else is found.
  function guessSitemap() {
    var p = location.pathname;
    var short = /^\/([a-z]{2})-([a-z]{2})(?=[\/.]|$)/i.exec(p);
    if (short) return '/content/frontlines/' + short[2].toLowerCase() + '/' + short[1].toLowerCase() + '.sitemap.xml';
    var raw = /^\/content\/frontlines\/([^\/]+)\/([a-z]{2})(?=[\/.]|$)/i.exec(p);
    if (raw) return '/content/frontlines/' + raw[1] + '/' + raw[2] + '.sitemap.xml';
    return AUTO;
  }

  var answer = window.prompt('WCM Helper site scan — read-only, GET requests on ' + origin + ' only.\n\n' +
    'Sitemap to read — or paste the page URLs to check instead, separated by spaces:', guessSitemap());
  if (answer === null) { run.running = false; return; }
  answer = String(answer).trim();
  var tokens = answer && answer !== AUTO ? answer.split(/[\s,]+/).filter(Boolean) : [];
  // One address that names a sitemap is a sitemap; anything else is a list of pages.
  var isList = tokens.length > 1 || (tokens.length === 1 && !/sitemap|\.xml(\?|$)/i.test(tokens[0]));
  var sitemapUrl = null, pageList = null;
  try {
    if (isList) pageList = tokens.map(function (t) { return new URL(t, origin); });
    else if (tokens.length) sitemapUrl = new URL(tokens[0], origin);
  } catch (e) { pageList = null; sitemapUrl = null; tokens = ['bad']; }
  var offSite = (sitemapUrl && sitemapUrl.origin !== origin) ||
    (pageList && pageList.some(function (u) { return u.origin !== origin; })) || (tokens.length && !sitemapUrl && !pageList);
  if (offSite) {
    run.running = false;
    window.alert('Every address has to be on this site (' + origin + ') — the scan reads this site only.');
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

  // A request the site answers by redirecting to another site — on the AEM
  // test site, Microsoft sign-in — cannot be read: the browser blocks it
  // (and logs a CORS error in the console). fetch() then fails without
  // saying why, so it is recorded as what it almost always is.
  var SENT_AWAY = 'sent to sign-in — the site redirected the request off the site, usually to Microsoft login (or the network failed)';
  var LOST_SIGNIN = 'the site sent the script\'s requests to Microsoft sign-in, so your sign-in is not reaching them. ' +
    'Reload this page (sign in again if it asks), then run the script straight away';
  var sentAway = 0, sentAwayInARow = 0;

  function get(url) {
    return fetch(url, { method: 'GET', credentials: 'same-origin', redirect: 'follow', cache: 'no-store' })
      .then(function (res) {
        var type = res.headers.get('content-type') || '';
        return res.text().then(function (text) {
          sentAwayInARow = 0;
          return { status: res.status, finalUrl: res.url || url, type: type, text: text };
        });
      }, function () {
        sentAway++; sentAwayInARow++;
        return { status: 0, finalUrl: url, type: '', text: '', error: SENT_AWAY };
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
      // The scripts QA reads stay: an embed or publish script (src), the
      // digitalData object, JSON-LD. Other inline scripts are dropped.
      .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, function (m, attrs, body) {
        if (/\ssrc\s*=/i.test(attrs)) return '<script' + attrs + '></script>';
        if (body.length < 200000 && (/application\/ld\+json/i.test(attrs) || /digitalData|tfa_|formassembly/i.test(body))) return m;
        return '';
      })
      .replace(/<(style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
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
  var result = { type: 'wcm-site-scan', format: FORMAT, origin: origin, sitemap: sitemapUrl ? sitemapUrl.href : null,
    sitemapUrls: [], startedAt: started, finishedAt: null, partial: false, notes: [], pages: [], links: [] };

  // A sitemap, or a sitemap index, read to the page URLs it lists.
  function readSitemap(url) {
    return get(url).then(function (res) {
      if (res.status !== 200) throw new Error('the sitemap ' + url + ' answered ' + (res.status || res.error || 'nothing'));
      var locs = locsIn(res.text);
      if (!/<sitemapindex\b/i.test(res.text)) return locs;
      var all = [];
      var children = locs.map(here).filter(Boolean).slice(0, 50);
      return pool(children, AT_ONCE, function (child) {
        return get(child).then(function (r) { if (r.status === 200) all = all.concat(locsIn(r.text)); });
      }, function (n) { say('Reading the sitemap index…', n + ' of ' + children.length + ' sitemaps'); }).then(function () { return all; });
    });
  }

  // Where the pages come from: the list given, the sitemap given, or the
  // sitemaps the site's robots.txt names, else /sitemap.xml.
  function pagesToRead() {
    if (pageList) {
      result.sitemap = null;
      result.notes.push('Pages from a list of ' + pageList.length + ' URL' + (pageList.length === 1 ? '' : 's') + ', not a sitemap.');
      return Promise.resolve(pageList.map(function (u) { return u.href; }));
    }
    if (sitemapUrl) { say('Reading the sitemap…', sitemapUrl.href); return readSitemap(sitemapUrl.href); }
    say('Finding the sitemap…', origin + '/robots.txt');
    return get(origin + '/robots.txt').then(function (r) {
      var named = [], m, re = /^\s*sitemap\s*:\s*(\S+)/gim;
      if (r.status === 200) while ((m = re.exec(r.text)) !== null) { var u = here(m[1]); if (u && named.indexOf(u) === -1) named.push(u); }
      if (!named.length) named = [origin + '/sitemap.xml'];
      result.sitemap = named.join(' ');
      var all = [];
      return named.reduce(function (chain, u) {
        return chain.then(function () {
          say('Reading the sitemap…', u);
          return readSitemap(u).then(function (locs) { all = all.concat(locs); }, function (err) { result.notes.push(err.message); });
        });
      }, Promise.resolve()).then(function () { return all; });
    });
  }

  // First, this very page: the user just loaded it, so if the script's own
  // request for it is sent to sign-in, the sign-in is not reaching the
  // script, and every other request would go the same way.
  function checkSignIn() {
    say('Checking your sign-in reaches the script…', location.href);
    return get(location.href.replace(/#.*$/, '')).then(function (r) {
      if (!r.status) throw new Error(LOST_SIGNIN);
      sentAway = 0;
    });
  }

  checkSignIn().then(pagesToRead).then(function (locs) {
    // A list of pages is not a sitemap: nothing is "not in the sitemap" then.
    result.sitemapUrls = pageList ? [] : locs;
    var seen = {}, pages = [];
    locs.forEach(function (loc) {
      var u = here(loc);
      if (u && !seen[u]) { seen[u] = true; pages.push(u); }
    });
    if (!pages.length) throw new Error(pageList ? 'no pages were given' : 'the sitemap lists no pages' + (result.notes.length ? ' (' + result.notes.join('; ') + ')' : ''));
    if (pages.length > MAX_PAGES) {
      result.notes.push('The sitemap lists ' + pages.length + ' pages; the first ' + MAX_PAGES + ' were read.');
      pages = pages.slice(0, MAX_PAGES);
    }
    var byUrl = {};
    return pool(pages, AT_ONCE, function (url) {
      var t0 = Date.now();
      return get(url).then(function (r) {
        var isHtml = /html/i.test(r.type) || /^\s*<(!doctype|html)/i.test(r.text);
        var p = { url: url, finalUrl: r.finalUrl, status: r.status, ms: Date.now() - t0, bytes: r.text.length,
          title: isHtml ? titleOf(r.text) : null, html: isHtml ? slim(r.text) : null };
        if (r.error) p.error = r.error;
        result.pages.push(p);
        byUrl[url] = byUrl[r.finalUrl] = p;
        // Ten in a row sent to sign-in: the sign-in has lapsed mid-scan.
        if (sentAwayInARow >= 10 && !run.stop) { run.stop = true; run.lapsed = true; }
      });
    }, function (n) {
      say('Reading pages… ' + n + ' of ' + pages.length, 'Two at a time, GET only. Stop keeps what was read.' +
        (sentAway ? ' ' + sentAway + ' sent to sign-in so far.' : ''));
    }).then(function () {
      var read = result.pages.filter(function (p) { return p.status; }).length;
      if (run.lapsed && !read) throw new Error(LOST_SIGNIN);
      if (run.lapsed) result.notes.push('The site began sending the script\'s requests to sign-in after ' + read + ' pages, ' +
        'so the scan stopped there — your sign-in probably expired. Reload the site and run the script again for the rest.');
      return byUrl;
    });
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
      name + ' (' + mb + ' MB) is downloading. Import it in WCM Helper: QA → Site script → Import results.' +
      (sentAway ? ' ' + sentAway + ' request' + (sentAway === 1 ? ' was' : 's were') + ' sent to sign-in; the report marks them' +
        ' (the console\'s CORS errors are those).' : '') +
      (run.lapsed ? ' It stopped early: your sign-in expired.' : '') +
      (json.length > 25 * 1048576 ? ' It is large; the import may take a while.' : ''));
  }
}());
