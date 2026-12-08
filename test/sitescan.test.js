// test/sitescan.test.js — the Site scan report: a scan file judged page by
// page with QA's own checks, then grouped across the site.
// Run: npm test
//
// The scan files here are MADE UP around the real Macao card
// (fixtures/kone-mo-test-dead-card.html); the browser test runs the real
// scanner (site-scan-snippet.js) against a stand-in test site.

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var BriefQA = require('../qa.js');
var SiteScan = require('../sitescan.js');

function load(name) { return fs.readFileSync(path.join(__dirname, name), 'utf8'); }

var qa = BriefQA.create({
  'work-types': JSON.parse(load('../config/work-types.json')),
  'sites': JSON.parse(load('../config/sites.json')),
  'link-rulings': JSON.parse(load('../config/link-rulings.json')),
  'proofreading': JSON.parse(load('../config/proofreading.json'))
});

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}

var O = 'https://prod-corp-publish.kone.com';
var MO = O + '/content/frontlines/mo/en';
var DEAD = load('fixtures/kone-mo-test-dead-card.html');

function withLinks(html, links) {
  return html.replace('<h1>Elevator upgrades</h1>', '<h1>Elevator upgrades</h1><p>' + links + '</p>');
}

// MADE UP: two pages carrying the same dead card, one linking to a removed
// page, one to an experience fragment; a third page that did not answer.
function scanFile() {
  var a = withLinks(DEAD, '<a href="/en-mo/maintenance-service/elevator-maintenance.html">Elevator maintenance</a> ' +
    '<a href="/en-mo/contact.html">Contact</a>');
  var b = withLinks(DEAD, '<a href="/content/experience-fragments/frontlines/mo/en/header.html">MO - EN</a>')
    .replace('elevator-upgrades.html">', 'escalator-upgrades.html">');
  return {
    type: 'wcm-site-scan', format: 1, origin: O, sitemap: MO + '.sitemap.xml',
    sitemapUrls: [MO + '/modernization/elevator-upgrades.html', MO + '/modernization/escalator-upgrades.html', MO + '/contact.html', MO + '/gone.html'],
    startedAt: '2026-12-04T10:00:00.000Z', finishedAt: '2026-12-04T10:05:00.000Z', partial: false, notes: [],
    pages: [
      { url: MO + '/modernization/elevator-upgrades.html', finalUrl: O + '/en-mo/modernization/elevator-upgrades.html', status: 200, title: 'A', html: a },
      { url: MO + '/modernization/escalator-upgrades.html', finalUrl: O + '/en-mo/modernization/escalator-upgrades.html', status: 200, title: 'B', html: b },
      { url: MO + '/gone.html', finalUrl: MO + '/gone.html', status: 404, title: null, html: null }
    ],
    links: [
      { url: O + '/en-mo/maintenance-service/elevator-maintenance.html', status: 404 },
      { url: O + '/en-mo/contact.html', status: 200 },
      { url: O + '/content/experience-fragments/frontlines/mo/en/header.html', status: 404 }
    ]
  };
}

function group(report, id) { return report.groups.filter(function (g) { return g.id === id; })[0]; }

console.log('Site scan');

test('a scan file is recognised, and anything else is refused with a reason', function () {
  assert.strictEqual(SiteScan.parse(JSON.stringify(scanFile())).pages.length, 3);
  assert.throws(function () { SiteScan.parse('not json'); }, /not JSON/);
  assert.throws(function () { SiteScan.parse('{"findings":[]}'); }, /not a WCM Helper site scan file/);
  assert.throws(function () { SiteScan.parse(JSON.stringify(Object.assign(scanFile(), { format: 2 }))); }, /newer/);
});

test('linked-page statuses read as the link check does: 404 and 410 gone, sign-in and server errors unverified', function () {
  assert.strictEqual(SiteScan.verdictOf({ status: 404 }).verdict, 'dead');
  assert.strictEqual(SiteScan.verdictOf({ status: 410 }).verdict, 'dead');
  assert.strictEqual(SiteScan.verdictOf({ status: 200 }).verdict, 'ok');
  assert.strictEqual(SiteScan.verdictOf({ status: 403 }).verdict, 'unverified');
  assert.strictEqual(SiteScan.verdictOf({ status: 503 }).verdict, 'unverified');
  assert.strictEqual(SiteScan.verdictOf({ status: 0, error: 'Failed to fetch' }).reason, 'Failed to fetch');
});

var report = SiteScan.judge(SiteScan.parse(JSON.stringify(scanFile())), qa);

test('the same dead card on two pages is one group with both pages, area and teaser ID', function () {
  var dead = group(report, 'dead');
  assert.strictEqual(dead.items.length, 1, JSON.stringify(dead.items.map(function (i) { return i.label; })));
  assert.strictEqual(dead.items[0].label, '"Learn more" on the card "Full transparency"');
  assert.strictEqual(dead.items[0].pageCount, 2);
  assert.ok(dead.items[0].rows.every(function (r) { return r.area === 'body' && r.teaserId === 'kone-teaser-7ffd379404'; }));
});

test('a link to a page that answers 404 is grouped by where it points, and not also as missing from the sitemap', function () {
  var broken = group(report, 'broken');
  assert.deepStrictEqual(broken.items.map(function (i) { return i.label; }), ['/en-mo/maintenance-service/elevator-maintenance.html']);
  assert.strictEqual(broken.items[0].rows[0].pagePath, '/content/frontlines/mo/en/modernization/elevator-upgrades.html');
  assert.strictEqual(group(report, 'sitemap').total, 0, JSON.stringify(group(report, 'sitemap').items));
});

test('an internal path that also answers 404 is reported once, as the internal path', function () {
  var internal = group(report, 'internal');
  assert.deepStrictEqual(internal.items.map(function (i) { return i.label; }), ['/content/experience-fragments/frontlines/mo/en/header.html']);
  assert.ok(!group(report, 'broken').items.some(function (i) { return /experience-fragments/.test(i.label); }));
});

test('a page that did not answer 200 is listed as not read, never judged', function () {
  assert.deepStrictEqual([report.totals.pages, report.totals.read, report.totals.notRead], [3, 2, 1]);
  var gone = report.pages.filter(function (p) { return !p.read; })[0];
  assert.strictEqual(gone.status, 404);
  assert.strictEqual(gone.fix + gone.check, 0);
  assert.deepStrictEqual([report.totals.links, report.totals.dead], [3, 2]);
  assert.strictEqual(report.totals.fix, 2 + 1 + 1, 'two dead cards, one broken link, one internal path');
});

test('the page report is the page\'s full QA report, read where the scan read it', function () {
  var r = SiteScan.pageReport(scanFile(), 0, qa);
  var links = r.categories.filter(function (c) { return c.id === 'links'; })[0].deviations;
  assert.ok(links.some(function (d) { return d.field === 'Dead CTA'; }));
  assert.ok(links.some(function (d) { return d.field === 'Broken link (KONE)' && /elevator-maintenance/.test(d.found); }));
  assert.strictEqual(r.facts.environment.id, 'aem-publish-test');
  assert.strictEqual(SiteScan.pageReport(scanFile(), 2, qa), null, 'a page with no HTML has no report');
});

test('a clean site is "no deviations": every group empty', function () {
  var clean = scanFile();
  clean.pages = [{ url: O + '/en-mo/contact.html', finalUrl: O + '/en-mo/contact.html', status: 200,
    html: '<!DOCTYPE html><html lang="en"><head><title>Contact | KONE Macao</title></head><body><main><h1>Contact</h1></main></body></html>' }];
  clean.links = [];
  var r = SiteScan.judge(clean, qa);
  assert.ok(r.groups.every(function (g) { return g.total === 0; }));
  assert.strictEqual(r.totals.fix + r.totals.check, 0);
});

test('the CSV has a row per finding; the JSON export carries the groups and no page HTML', function () {
  var lines = SiteScan.csv(report).replace(/^\ufeff/, '').split('\r\n');
  assert.strictEqual(lines[0], 'Group,Severity,Item,Page,Area,Where,Card heading,Link text,Teaser ID,Note');
  assert.strictEqual(lines.length, 1 + 4);
  var json = JSON.parse(SiteScan.json(report, '2026-12-04a'));
  assert.strictEqual(json.build, '2026-12-04a');
  assert.strictEqual(json.groups.length, 4);
  assert.deepStrictEqual(json.pagesNotRead, [{ page: MO + '/gone.html', status: 404 }]);
  assert.ok(JSON.stringify(json).indexOf('<main>') === -1);
});

test('as a crawl: a row per page with every QA check, the same-site link statuses, and the groups from the same run', function () {
  var c = SiteScan.toCrawl(scanFile(), qa);
  assert.strictEqual(c.rows.length, 3);
  var a = c.rows[0];
  assert.strictEqual(a.verdict, 'ok');
  assert.ok(a.result && a.result.categories.length === 5, 'the full QA report rides on the row');
  assert.strictEqual(a.breaks, a.result.breaks);
  assert.strictEqual(a.brokenLinks, 1, 'the link to the removed page');
  assert.strictEqual(a.site, 'prod-corp-publish.kone.com');
  assert.strictEqual(a.environment, 'AEM publish (test site)');
  var gone = c.rows[2];
  assert.deepStrictEqual([gone.verdict, gone.status, gone.result], ['dead', 404, undefined]);
  assert.ok(/not checked/.test(gone.reason));
  assert.strictEqual(c.links.total, 3);
  assert.strictEqual(c.links.statuses[O + '/en-mo/maintenance-service/elevator-maintenance.html'].verdict, 'dead');
  assert.deepStrictEqual(c.links.sources[O + '/en-mo/contact.html'], [MO + '/modernization/elevator-upgrades.html']);
  assert.deepStrictEqual(JSON.stringify(c.report.totals), JSON.stringify(report.totals), 'the groups match a separate judge');
});

test('as a crawl: a Tridion preview page keeps its form checks from the scripts the script kept', function () {
  var builders = load('fixtures/kone-bh-builders.html').split('https://www.kone.bh/').join('https://preview.kone.bh/');
  var c = SiteScan.toCrawl(SiteScan.parse(JSON.stringify({ type: 'wcm-site-scan', format: 1, origin: 'https://preview.kone.bh',
    sitemap: 'https://preview.kone.bh/sitemap.xml', sitemapUrls: ['https://www.kone.bh/en/new-buildings/elevators/builders/'],
    pages: [{ url: 'https://preview.kone.bh/en/new-buildings/elevators/builders/', finalUrl: 'https://preview.kone.bh/en/new-buildings/elevators/builders/',
      status: 200, ms: 420, html: builders }], links: [] })), qa);
  var row = c.rows[0];
  assert.strictEqual(row.environment, 'Tridion preview');
  assert.strictEqual(row.market, 'Bahrain');
  assert.deepStrictEqual([row.formId, row.formIdFound], ['matches', '821']);
  assert.strictEqual(row.loadMs, 420);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);
