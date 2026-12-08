/* sitescan.js — a site script's file (site-scan-snippet.js, run in the
 * user's signed-in tab on the AEM test site or a Tridion preview site),
 * judged page by page with QA's own checks, for QA → Site script.
 *
 * The script only collects (each page's HTML, and the status of every
 * same-site page they link to); every rule lives in qa.js, so a page reads
 * the same here as it does pasted into QA on its own. toCrawl() shapes the
 * pages as crawl rows, so the crawl's table, filters, CSV and per-page
 * reports show them; judge() adds the link-integrity view across the site:
 *
 *   Dead CTAs        by card (heading + link text), then the pages it is on.
 *                    The test site has dropped the card's link, so the page
 *                    it pointed to cannot be read from there — pasting that
 *                    page's author HTML into QA names it.
 *   Broken links     by the page they point to (404 or 410), then source page.
 *   Internal paths   by URL, then source page.
 *   Not in sitemap   by the path the sitemap does not list.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WcmSiteScan = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var GROUPS = [
    ['dead', 'Cards that link nowhere', 'fix'],
    ['broken', 'Links to pages that are gone', 'fix'],
    ['internal', 'Internal paths', 'fix'],
    ['sitemap', 'Links the sitemap does not list', 'check']
  ];

  function parse(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('this file is not JSON'); }
    if (!data || data.type !== 'wcm-site-scan' || !Array.isArray(data.pages)) {
      throw new Error('this is not a WCM Helper site scan file');
    }
    if (data.format > 1) throw new Error('this scan file is newer than this WCM Helper — reload it and import again');
    data.links = Array.isArray(data.links) ? data.links : [];
    data.sitemapUrls = Array.isArray(data.sitemapUrls) ? data.sitemapUrls : [];
    data.notes = Array.isArray(data.notes) ? data.notes : [];
    return data;
  }

  // A linked page's status as the link check reports it.
  function verdictOf(l) {
    var s = l.status;
    if (s === 404 || s === 410) return { verdict: 'dead', reason: 'answered ' + s };
    if (!s) return { verdict: 'unverified', reason: l.error || 'no answer' };
    if (s === 401 || s === 403 || s >= 500) return { verdict: 'unverified', reason: 'answered ' + s };
    if (s >= 400) return { verdict: 'dead', reason: 'answered ' + s };
    return { verdict: 'ok', reason: null };
  }

  function pathOf(url) {
    try { var u = new URL(url); return u.pathname + u.search; } catch (e) { return String(url || ''); }
  }

  function groupOf(d) {
    if (d.field === 'Dead CTA' || d.field === 'Link dropped on publish') return 'dead';
    if (/^Broken link/.test(d.field)) return 'broken';
    if (d.field === 'Internal path') return 'internal';
    if (d.field === 'Not in sitemap') return 'sitemap';
    return null;
  }

  function statusIndex(scan) {
    var byUrl = {};
    scan.links.forEach(function (l) { if (l && l.url) byUrl[l.url] = l; });
    return byUrl;
  }
  function sitemapOf(scan) { return scan.sitemapUrls.length ? { urls: scan.sitemapUrls, source: 'scan' } : null; }

  // One page's full QA report, read where the scan read it, with the
  // statuses of its same-site links and the scan's own sitemap.
  function runPage(p, qa, statusByUrl, sitemap) {
    var base = p.finalUrl || p.url;
    var links = qa.linksToCheck(p.html, base).map(function (u) { return statusByUrl[u]; }).filter(Boolean)
      .map(function (l) { var v = verdictOf(l); return { url: l.url, status: l.status, verdict: v.verdict, reason: v.reason }; });
    return qa.run(p.html, { baseUrl: base, sitemap: sitemap, links: links });
  }

  function pageReport(scan, index, qa) {
    var p = scan.pages[index];
    if (!p || !p.html) return null;
    return runPage(p, qa, statusIndex(scan), sitemapOf(scan));
  }

  // One page's QA result, keeping the link-integrity findings.
  function judgePage(p, r) {
    var base = p.finalUrl || p.url;
    var cat = r.categories.filter(function (c) { return c.id === 'links'; })[0];
    var found = (cat ? cat.deviations : []).filter(function (d) { return groupOf(d); });
    // One URL, one row: an internal path that also answers 404 is reported
    // as the internal path; a link that answers 404 is also missing from the
    // sitemap, and is reported as the broken link.
    function abs(u) { try { return new URL(u, base).href; } catch (e) { return u; } }
    var internal = {}, gone = {};
    found.forEach(function (d) { if (groupOf(d) === 'internal') internal[pathOf(abs(d.found))] = true; });
    found = found.filter(function (d) { return groupOf(d) !== 'broken' || !internal[pathOf(d.found)]; });
    found.forEach(function (d) { if (groupOf(d) === 'broken') gone[pathOf(d.found)] = true; });
    found = found.filter(function (d) {
      var g = groupOf(d), key = pathOf(abs(d.found));
      return g !== 'sitemap' || (!gone[key] && !internal[key]);
    });
    return { findings: found, environment: r.facts.environment.label };
  }

  // Each page that was read, through QA once. Null where a page was not read.
  function results(scan, qa) {
    var statusByUrl = statusIndex(scan);
    var sitemap = sitemapOf(scan);
    return scan.pages.map(function (p) {
      return p.html && p.status === 200 ? runPage(p, qa, statusByUrl, sitemap) : null;
    });
  }

  // The link-integrity groups across the site. Pass the pages' QA results
  // when they were already run, so no page is judged twice.
  function judge(scan, qa, ran) {
    ran = ran || results(scan, qa);
    var groups = {};
    GROUPS.forEach(function (g) { groups[g[0]] = {}; });
    var pages = scan.pages.map(function (p, i) {
      var row = { index: i, url: p.url, path: pathOf(p.url), status: p.status, title: p.title || null,
        fix: 0, check: 0, read: !!(p.html && p.status === 200) };
      if (!row.read) return row;
      var judged = judgePage(p, ran[i]);
      judged.findings.forEach(function (d) {
        var g = groupOf(d);
        if (d.severity === 'check') row.check++; else row.fix++;
        var key, label;
        if (g === 'dead') {
          key = (d.heading || '') + '|' + (d.linkText || '');
          label = d.heading ? '"' + (d.linkText || 'An arrow') + '" on the card "' + d.heading + '"' : d.found;
        } else if (g === 'broken') {
          key = pathOf(d.found); label = key;
        } else if (g === 'sitemap') {
          var abs;
          try { abs = new URL(d.found, p.finalUrl || p.url).href; } catch (e) { abs = d.found; }
          key = pathOf(abs); label = key;
        } else {
          key = d.found; label = d.found;
        }
        var group = groups[g][key] = groups[g][key] || { key: key, label: label, rows: [], pages: {} };
        group.pages[p.url] = true;
        group.rows.push({ page: p.url, pagePath: row.path, pageIndex: i, area: d.area || null, where: d.where || null,
          teaserId: d.teaserId || null, linkText: d.linkText || null, heading: d.heading || null,
          found: d.found || null, note: d.note || null, severity: d.severity === 'check' ? 'check' : 'fix' });
      });
      return row;
    });

    var out = [];
    GROUPS.forEach(function (g) {
      var list = Object.keys(groups[g[0]]).map(function (k) {
        var x = groups[g[0]][k];
        return { key: x.key, label: x.label, pageCount: Object.keys(x.pages).length, rows: x.rows };
      }).sort(function (a, b) { return b.pageCount - a.pageCount || b.rows.length - a.rows.length || (a.label < b.label ? -1 : 1); });
      out.push({ id: g[0], label: g[1], severity: g[2], items: list,
        total: list.reduce(function (n, x) { return n + x.rows.length; }, 0) });
    });

    var read = pages.filter(function (p) { return p.read; }).length;
    var verdicts = scan.links.map(verdictOf);
    return {
      origin: scan.origin, sitemap: scan.sitemap, startedAt: scan.startedAt, finishedAt: scan.finishedAt,
      partial: !!scan.partial, notes: scan.notes,
      totals: {
        pages: pages.length, read: read, notRead: pages.length - read,
        links: scan.links.length,
        dead: verdicts.filter(function (v) { return v.verdict === 'dead'; }).length,
        unverified: verdicts.filter(function (v) { return v.verdict === 'unverified'; }).length,
        fix: pages.reduce(function (n, p) { return n + p.fix; }, 0),
        check: pages.reduce(function (n, p) { return n + p.check; }, 0)
      },
      groups: out,
      pages: pages
    };
  }

  // The scan as a crawl: one row per page in the shape qa.crawlRow gives a
  // crawled page, so the crawl's table, filters, CSV and per-page reports
  // all work on it; the same-site link statuses as the crawl's link pass;
  // and the link-integrity groups, from the same QA results.
  function toCrawl(scan, qa) {
    var ran = results(scan, qa);
    var site = String(scan.origin || '').replace(/^https?:\/\//, '');
    var statuses = {}, sources = {};
    scan.links.forEach(function (l) {
      if (!l || !l.url) return;
      var v = verdictOf(l);
      statuses[l.url] = { url: l.url, status: l.status || null, verdict: v.verdict, reason: v.reason || ('answered ' + l.status) };
    });
    var rows = scan.pages.map(function (p, i) {
      var r = ran[i];
      if (!r) {
        var v = p.status === 200 ? { verdict: 'unverified', reason: 'not an HTML page' } : verdictOf(p);
        return { url: p.url, finalUrl: p.finalUrl || null, status: p.status || null,
          verdict: v.verdict === 'ok' ? 'unverified' : v.verdict, reason: (v.reason || 'not read') + ' — not checked',
          breaks: 0, checks: 0, known: 0, redirects: 0, site: site, index: i };
      }
      var live = { url: p.url, finalUrl: p.finalUrl || p.url, status: p.status, verdict: 'ok', redirects: [],
        ms: p.ms == null ? null : p.ms, ttfbMs: null, redirectMs: 0, bytes: p.bytes || null };
      var row = qa.crawlRow(r, live);
      row.result = r;
      row.site = site;
      row.index = i;
      var mine = qa.linksToCheck(p.html, p.finalUrl || p.url).filter(function (u) { return statuses[u]; });
      mine.forEach(function (u) { (sources[u] = sources[u] || []).push(p.url); });
      row.brokenLinks = mine.filter(function (u) { return statuses[u].verdict === 'dead'; }).length;
      return row;
    });
    var n = Object.keys(statuses).length;
    return { rows: rows, links: { total: n, done: n, statuses: statuses, sources: sources }, report: judge(scan, qa, ran) };
  }

  function csvCell(v) {
    var s = v == null ? '' : String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  // One line per finding, grouped as the report shows them.
  function csv(report) {
    var lines = [['Group', 'Severity', 'Item', 'Page', 'Area', 'Where', 'Card heading', 'Link text', 'Teaser ID', 'Note'].join(',')];
    report.groups.forEach(function (g) {
      g.items.forEach(function (item) {
        item.rows.forEach(function (r) {
          lines.push([g.label, r.severity, item.label, r.page, r.area, r.where, r.heading, r.linkText, r.teaserId, r.note].map(csvCell).join(','));
        });
      });
    });
    return '\ufeff' + lines.join('\r\n');
  }

  // The grouped report as JSON, without the per-page HTML.
  function json(report, build) {
    return JSON.stringify({
      tool: 'WCM Helper', build: build || null, exportedAt: new Date().toISOString(),
      origin: report.origin, sitemap: report.sitemap, scannedAt: report.finishedAt, partial: report.partial,
      totals: report.totals,
      groups: report.groups.map(function (g) {
        return { id: g.id, label: g.label, severity: g.severity, total: g.total,
          items: g.items.map(function (i) {
            return { item: i.label, pages: i.pageCount, rows: i.rows.map(function (r) {
              return { page: r.page, area: r.area, where: r.where, cardHeading: r.heading, linkText: r.linkText,
                teaserId: r.teaserId, found: r.found, note: r.note };
            }) };
          }) };
      }),
      pagesNotRead: report.pages.filter(function (p) { return !p.read; }).map(function (p) { return { page: p.url, status: p.status }; })
    }, null, 2);
  }

  return { parse: parse, judge: judge, toCrawl: toCrawl, pageReport: pageReport, csv: csv, json: json, verdictOf: verdictOf, GROUPS: GROUPS };
}));
