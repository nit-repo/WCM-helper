// test/link-integrity.test.js — what unpublishing leaves behind on the pages
// that linked to it: cards whose "Learn more" goes nowhere, links dropped on
// publish, AEM content paths on a published page, and links the sitemap
// does not list.
// Run: npm test
//
// The Macao card in kone-mo-test-dead-card.html is real (pasted from the AEM
// test site). Everything marked MADE UP below is invented, because the real
// markup has not been shared yet: the author card, the header link, the
// language selector's data-locales, and the Macao sitemap. Replace them when
// the real ones arrive.

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var BriefQA = require('../qa.js');
var BriefCompare = require('../compare.js');
var BriefLinks = require('../linkmatch.js');

function load(name) { return fs.readFileSync(path.join(__dirname, name), 'utf8'); }

var config = {
  'work-types': JSON.parse(load('../config/work-types.json')),
  'sites': JSON.parse(load('../config/sites.json')),
  'link-rulings': JSON.parse(load('../config/link-rulings.json')),
  'proofreading': JSON.parse(load('../config/proofreading.json'))
};
var qa = BriefQA.create(config);
var comparer = BriefCompare.create(config);

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}

function links(result) { return result.categories.filter(function (c) { return c.id === 'links'; })[0].deviations; }
function field(result, name) { return links(result).filter(function (d) { return d.field === name; }); }

var DEAD_CARD = load('fixtures/kone-mo-test-dead-card.html');          // real card, made-up shell
var AUTHOR_CARD = load('fixtures/kone-mo-author-card-made-up.html');   // MADE UP
var TEST_SITE = 'https://prod-corp-publish.kone.com/en-mo/modernization/elevator-modernization/elevator-upgrades.html';

// MADE UP: a minimal test-site page around whatever body a case needs.
function testPage(body, head) {
  return '<!DOCTYPE html><html lang="en"><head><title>Elevator upgrades | KONE Macao</title>' +
    '<link rel="canonical" href="' + TEST_SITE + '">' + (head || '') + '</head><body>' + body + '</body></html>';
}

// MADE UP: a teaser in the US page's working shape, with whatever goes in its "more" row.
function card(id, heading, more) {
  return '<div id="' + id + '" class="cmp-teaser"><div class="cmp-teaser__content">' +
    '<h2 class="cmp-teaser__title">' + heading + '</h2>' +
    '<div class="cmp-teaser__more">' + more + '</div></div></div>';
}
var INNER = '<div class="cmp-teaser__more--inner"><p>Learn more</p><span aria-hidden="true">' +
  '<button class="kone-icon-button kone-icon-button--icon-arrow-right secondary-light-blue medium" tabindex="-1"></button></span></div>';

console.log('Link integrity');

test('the real Macao card is a dead CTA: its heading, its link text, its teaser ID, in the body', function () {
  var r = qa.run(DEAD_CARD);
  var dead = field(r, 'Dead CTA');
  assert.strictEqual(dead.length, 1, JSON.stringify(links(r)));
  var d = dead[0];
  assert.strictEqual(d.severity, 'break');
  assert.strictEqual(d.heading, 'Full transparency');
  assert.strictEqual(d.linkText, 'Learn more');
  assert.strictEqual(d.teaserId, 'kone-teaser-7ffd379404');
  assert.strictEqual(d.area, 'body');
  assert.ok(/Full transparency/.test(d.where), d.where);
  assert.ok(!d.target, 'no author HTML, so no target');
  assert.ok(/author HTML/.test(d.note), d.note);
});

test('the test site is AEM publish (test site), not production', function () {
  var env = qa.run(DEAD_CARD).facts.environment;
  assert.strictEqual(env.id, 'aem-publish-test');
  assert.strictEqual(env.label, 'AEM publish (test site)');
  assert.strictEqual(qa.run(testPage('<h1>x</h1>').replace(TEST_SITE, 'https://www.kone.com/en-us/x.html')).facts.environment.id, 'production');
});

test('with the author card (MADE UP), the dead CTA names the removed target as the path under the site root', function () {
  var r = qa.run(DEAD_CARD, { authorHtml: AUTHOR_CARD });
  var d = field(r, 'Dead CTA')[0];
  assert.strictEqual(d.target, 'maintenance-service/digital-communication-tools');
  assert.ok(d.expected.indexOf('maintenance-service/digital-communication-tools') === 0, d.expected);
  assert.ok(!/mo-made-up|\/content\//.test(d.target + d.note), 'the author folder is never shown');
  assert.ok(/dropped on publish/.test(d.note), d.note);
});

test('a linked card on author that the page does not carry at all is "Link dropped on publish"', function () {
  var r = qa.run(DEAD_CARD, { authorHtml: AUTHOR_CARD });
  var dropped = field(r, 'Link dropped on publish');
  assert.strictEqual(dropped.length, 1);
  assert.strictEqual(dropped[0].heading, 'Digital connectivity');
  assert.strictEqual(dropped[0].target, 'maintenance-service/elevator-maintenance');
  assert.strictEqual(dropped[0].severity, 'break');
  assert.strictEqual(r.breaks, qa.run(DEAD_CARD).breaks + 1);
});

test('a working card is not reported, and author and publish agreeing adds nothing', function () {
  var ok = testPage('<main><h1>Upgrades</h1>' + card('kone-teaser-ok', 'Elevator maintenance',
    '<a class="cmp-teaser__link" href="/en-mo/maintenance-service/elevator-maintenance.html">' + INNER + '</a>') + '</main>');
  var author = ok.replace('/en-mo/', '/content/frontlines/mo/en/');
  assert.strictEqual(field(qa.run(ok), 'Dead CTA').length, 0);
  assert.strictEqual(field(qa.run(ok, { authorHtml: author }), 'Dead CTA').length, 0);
  assert.strictEqual(field(qa.run(ok, { authorHtml: author }), 'Link dropped on publish').length, 0);
});

test('a card linked from its title instead of a "more" row is not dead', function () {
  var html = testPage('<main>' + '<div id="kone-teaser-t" class="cmp-teaser"><h2 class="cmp-teaser__title">' +
    '<a class="cmp-teaser__link" href="/en-mo/a.html">Title link</a></h2></div></main>');
  assert.strictEqual(field(qa.run(html), 'Dead CTA').length, 0);
});

test('a card that keeps its <a> but loses its href is reported once — as the card, not also as a placeholder', function () {
  var html = testPage('<main><h1>Upgrades</h1>' + card('kone-teaser-nohref', 'Remote monitoring',
    '<a class="cmp-teaser__link">' + INNER + '</a>') + '</main>');
  var r = qa.run(html);
  var all = links(r);
  assert.strictEqual(field(r, 'Dead CTA').length, 1, JSON.stringify(all));
  assert.ok(/no href/.test(field(r, 'Dead CTA')[0].note));
  assert.strictEqual(all.filter(function (d) { return /destination|placeholder/.test(d.note) && d.field !== 'Dead CTA'; }).length, 0, JSON.stringify(all));
});

test('detection is by structure, not by the words: a card in another language is caught too', function () {
  var html = testPage('<main><h1>Modernisierung</h1>' + card('kone-teaser-de', 'Volle Transparenz',
    INNER.replace('Learn more', 'Mehr erfahren')) + '</main>');
  var d = field(qa.run(html), 'Dead CTA')[0];
  assert.ok(d, 'reported');
  assert.strictEqual(d.linkText, 'Mehr erfahren');
});

test('a decorative arrow with no link around it, outside any card, is a dead CTA; a linked or focusable one is not', function () {
  var arrow = '<button class="kone-icon-button kone-icon-button--icon-arrow-right" tabindex="-1"></button>';
  var orphan = testPage('<main><h1>x</h1><div class="promo"><p>See all services</p>' + arrow + '</div></main>');
  var d = field(qa.run(orphan), 'Dead CTA');
  assert.strictEqual(d.length, 1);
  assert.ok(/See all services/.test(d[0].found), d[0].found);
  var linked = testPage('<main><h1>x</h1><a href="/en-mo/services.html"><p>See all services</p>' + arrow + '</a></main>');
  assert.strictEqual(field(qa.run(linked), 'Dead CTA').length, 0);
  var focusable = testPage('<main><h1>x</h1><div class="carousel"><button class="kone-icon-button kone-icon-button--icon-arrow-right">Next</button></div></main>');
  assert.strictEqual(field(qa.run(focusable), 'Dead CTA').length, 0);
});

test('a header link to /content/experience-fragments/ (MADE UP) is an internal path, in the header', function () {
  var html = testPage('<header class="kone-header"><nav><a href="/content/experience-fragments/frontlines/mo/en/site/header/master.html">MO - EN</a></nav></header>' +
    '<main><h1>Upgrades</h1></main>');
  var d = field(qa.run(html), 'Internal path');
  assert.strictEqual(d.length, 1, JSON.stringify(links(qa.run(html))));
  assert.strictEqual(d[0].severity, 'break');
  assert.strictEqual(d[0].area, 'header');
  assert.ok(/^Header/.test(d[0].where), d[0].where);
});

test('the language selector\'s data-locales (MADE UP shape) and hreflang alternates are read; other data-* settings are not', function () {
  var locales = JSON.stringify([{ code: 'en-mo', url: '/content/frontlines/mo/en/modernization.html' },
    { code: 'zh-mo', url: '/zh-mo/modernization.html' }]).replace(/"/g, '&quot;');
  var html = testPage('<header class="kone-header"><div class="kone-language-selector" data-locales="' + locales + '"></div>' +
    '<div class="kone-search" data-config="{&quot;htmlPath&quot;:&quot;/content/frontlines/mo/en/search&quot;}"></div></header>' +
    '<main><h1>x</h1></main>',
    '<link rel="alternate" hreflang="en-MO" href="https://prod-corp-publish.kone.com/content/frontlines/mo/en/modernization.html">');
  var d = field(qa.run(html), 'Internal path');
  var found = d.map(function (x) { return x.found; }).sort();
  assert.deepStrictEqual(found, ['/content/frontlines/mo/en/modernization.html',
    'https://prod-corp-publish.kone.com/content/frontlines/mo/en/modernization.html'], JSON.stringify(d));
  assert.ok(d.some(function (x) { return /data-locales/.test(x.where); }));
  assert.ok(d.some(function (x) { return x.area === 'head'; }));
});

test('not internal paths: /content/dam/ assets, /etc.clientlibs/, jcr:content and _jcr_content endpoints', function () {
  ['/content/dam/kone/mo/brochure.pdf', '/etc.clientlibs/kone/clientlibs/site.js',
    '/content/frontlines/mo/en/jcr:content/root.model.json', '/content/frontlines/mo/en/_jcr_content/form.post',
    '/content/frontlines/mo/en/page.html?x=a:b'].forEach(function (u) {
    assert.strictEqual(comparer.internalPath(u), u.indexOf('?') !== -1, u);
  });
  ['/content/frontlines/mo/en/modernization.html', '/content/experience-fragments/frontlines/mo/en/header.html',
    'https://author-p156420-e1658594.adobeaemcloud.com/content/frontlines/mo/en.html'].forEach(function (u) {
    assert.ok(comparer.internalPath(u), u);
  });
  var html = testPage('<main><h1>x</h1><a href="/content/dam/kone/mo/brochure.pdf">Brochure (PDF)</a></main>');
  var r = qa.run(html);
  assert.strictEqual(links(r).filter(function (d) { return /content\/dam/.test(d.found || ''); }).length, 0, JSON.stringify(links(r)));
});

test('a /content/ link in the body is reported once, not once by Compare and again by QA', function () {
  var html = testPage('<main><h1>x</h1><p><a href="/content/frontlines/mo/en/maintenance-service.html">Maintenance service</a></p></main>');
  var d = links(qa.run(html)).filter(function (x) { return /maintenance-service/.test(x.found || ''); });
  assert.strictEqual(d.length, 1, JSON.stringify(d));
  assert.strictEqual(d[0].field, 'Internal path');
});

test('on an author preview, content paths are expected: one check, not a fix each', function () {
  var html = testPage('<main><h1>x</h1><a href="/content/frontlines/mo/en/a.html">A page</a></main>')
    .replace(TEST_SITE, 'https://author-p156420-e1658594.adobeaemcloud.com/content/frontlines/mo/en/x.html');
  var d = field(qa.run(html), 'Internal path');
  assert.strictEqual(d.length, 1);
  assert.strictEqual(d[0].severity, 'check');
});

test('a sitemap of raw /content/frontlines/mo/en/ paths (MADE UP) is read as /en-mo/, and an unlisted link is a check', function () {
  var sitemap = ['<urlset>',
    '<url><loc>https://prod-corp-publish.kone.com/content/frontlines/mo/en.html</loc></url>',
    '<url><loc>https://prod-corp-publish.kone.com/content/frontlines/mo/en/modernization.html</loc></url>',
    '<url><loc>https://prod-corp-publish.kone.com/content/frontlines/mo/en/modernization/elevator-modernization.html</loc></url>',
    '<url><loc>https://prod-corp-publish.kone.com/content/frontlines/mo/en/modernization/elevator-modernization/elevator-upgrades.html</loc></url>',
    '<url><loc>https://prod-corp-publish.kone.com/content/frontlines/mo/en/maintenance-service/elevator-maintenance.html</loc></url>',
    '</urlset>'].join('\n');
  var linker = BriefLinks.create({ pathOf: comparer.pathOf });
  var idx = linker.index(BriefLinks.parseSitemap(sitemap));
  assert.strictEqual(idx.prefix, 'en-mo');
  assert.ok(idx.byPath['/en-mo/maintenance-service/elevator-maintenance']);

  var html = testPage('<main><h1>Elevator upgrades</h1>' +
    '<p><a href="/en-mo/maintenance-service/elevator-maintenance.html">Elevator maintenance</a></p>' +
    '<p><a href="/en-mo/maintenance-service/digital-communication-tools.html">Digital communication tools</a></p></main>');
  var r = qa.run(html, { sitemap: { text: sitemap, source: 'pasted' } });
  var d = field(r, 'Not in sitemap');
  assert.strictEqual(d.length, 1, JSON.stringify(links(r)));
  assert.strictEqual(d[0].severity, 'check');
  assert.strictEqual(d[0].found, '/en-mo/maintenance-service/digital-communication-tools.html');
  assert.strictEqual(r.audit.sitemap.prefix, 'en-mo', 'no link is reported as missing a "/content/" prefix');
  assert.strictEqual(links(r).filter(function (x) { return /missing the/.test(x.note); }).length, 0);
  // Without a sitemap there is nothing to judge against.
  assert.strictEqual(field(qa.run(html), 'Not in sitemap').length, 0);
});

test('the real saved pages gain no link-integrity findings', function () {
  ['kone-com-en-us-contact.html', 'kone-ae-elevator-modernization.html', 'kone-bh-builders.html',
    'kone-in-elevator-types-faq.html', 'kone-in-one-week-modernization.html', 'kone-si-monospace-100dx.html',
    'kone-it-healthcare-landing.html'].forEach(function (f) {
    var r = qa.run(load('fixtures/' + f));
    var hits = links(r).filter(function (d) { return /^(Dead CTA|Link dropped on publish|Internal path|Not in sitemap)$/.test(d.field); });
    assert.strictEqual(hits.length, 0, f + ': ' + JSON.stringify(hits));
  });
  // The US page's four teasers are read, and every one of them goes somewhere.
  var us = comparer.readPage(load('fixtures/kone-com-en-us-contact.html')).teasers;
  assert.strictEqual(us.length, 4);
  assert.ok(us.every(function (t) { return !t.dead && t.href; }));
});

test('the Bahrain page with its own sitemap gains no not-in-sitemap findings', function () {
  var r = qa.run(load('fixtures/kone-bh-builders.html'), { sitemap: { text: load('fixtures/kone-bh-sitemap.txt'), source: 'pasted' } });
  assert.strictEqual(field(r, 'Not in sitemap').length, 0);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);
