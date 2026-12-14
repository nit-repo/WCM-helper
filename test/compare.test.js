// test/compare.test.js — brief versus built page.
// Run: npm test
//
// Fixtures are a brief, the page that matches it, and the same page with
// deviations planted one per category. The failure that matters is a
// deviation the comparer stays quiet about, so most cases assert something
// IS caught — and the clean-page case asserts the opposite, because a
// comparer that cries wolf on every page is no more useful than one that
// says nothing.

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var BriefCompare = require('../compare.js');
var Brief = require('../brief.js');

var config = {
  'work-types': JSON.parse(
    fs.readFileSync(path.join(__dirname, '..', 'config', 'work-types.json'), 'utf8')
  )
};

var comparer = BriefCompare.create(config);

var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FAIL ' + name + '\n       ' + e.message); }
}

function cat(result, id) {
  // A category the tool withheld reported nothing, which is what the callers
  // asking "was this flagged?" mean by an empty list.
  var found = result.categories.filter(function (c) { return c.id === id; })[0];
  return found ? found.deviations : [];
}
function textOf(deviations) { return JSON.stringify(deviations); }

// ─── FIXTURES ────────────────────────────────────────────────────────────

var BRIEF = [
  'Meta Title: Lift Safety Features | KONE India',
  'Meta Description: Learn about the key safety features of modern high-rise elevators.',
  'Meta Keywords: elevator safety, high rise lifts',
  'URL Path: https://www.kone.in/blog/lift-safety-features',
  '',
  'What are the Key Safety Features Every High-Rise Elevator Must Have?[1.1]',
  'HERO: AEM Assets - KONE_Feat_Handrail_B_Landscape-004',
  'In a high-rise building, elevators are among the most heavily used systems and residents depend on them every day.',
  '',
  'Emergency Braking Systems[2.1]',
  'These systems automatically activate if the elevator exceeds its designated speed or detects an abnormal condition.',
  '',
  'Door Safety Sensors[3.1]',
  'Modern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.'
].join('\n');

// Chrome is deliberately noisy: if the comparer reads it, the body report
// fills with menu labels and cookie copy.
var NAV = '<nav><a href="/new-buildings/">New buildings</a><a href="/existing-buildings/">Existing buildings</a>' +
  '<p>Cookies help us deliver our services. By using this site you agree to our use of cookies.</p></nav>';
var FOOTER = '<footer><a href="/privacy/">Privacy notice</a><p>Copyright KONE Corporation. All rights reserved.</p></footer>';

function page(parts) {
  return '<!DOCTYPE html><html><head>' +
    '<title>' + (parts.title || 'Lift Safety Features | KONE India') + '</title>' +
    // og:title is the meta title; the <title> above is the page name. A
    // well-built page carries both, so the fixture does too.
    (parts.ogTitle === null ? '' :
      '<meta property="og:title" content="' + (parts.ogTitle || 'Lift Safety Features | KONE India') + '">') +
    '<meta name="description" content="' + (parts.description || 'Learn about the key safety features of modern high-rise elevators.') + '">' +
    '<meta name="keywords" content="elevator safety, high rise lifts">' +
    '<link rel="canonical" href="https://www.kone.in/blog/lift-safety-features">' +
    // India's own expected Form Assembly ID, so every fixture built through
    // this helper is clean on that axis too unless a test deliberately
    // changes it — same idea as the clean metadata/images/links above.
    '<script>var digitalData = { page: { pageInfo: {\n' +
    '  "FormAssemblyId": "' + (parts.formAssemblyId === undefined ? '1490' : parts.formAssemblyId) + '"\n' +
    '} } };</script>' +
    '</head><body>' + NAV + '<main>' + parts.main + '</main>' + FOOTER + '</body></html>';
}

var CLEAN_MAIN = [
  '<h1>What are the Key Safety Features Every High-Rise Elevator Must Have?</h1>',
  '<img src="/content/dam/marketing/KONE_Feat_Handrail_B_Landscape-004.jpg" alt="Handrail detail">',
  '<p>In a high-rise building, elevators are among the most heavily used systems and residents depend on them every day.</p>',
  '<h2>Emergency Braking Systems</h2>',
  '<p>These systems automatically activate if the elevator exceeds its designated speed or detects an abnormal condition.</p>',
  '<h2>Door Safety Sensors</h2>',
  '<p>Modern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.</p>'
].join('');

var CLEAN = page({ main: CLEAN_MAIN });

console.log('WCM Brief Analyser — comparer verification\n');

// ─── A clean page ────────────────────────────────────────────────────────

test('1. a page that matches the brief reports no deviations anywhere', function () {
  var r = comparer.compare(BRIEF, CLEAN, { workTypeId: 'new-page' });

  r.categories.forEach(function (c) {
    assert.strictEqual(c.deviations.length, 0,
      c.label + ' should be clean but reported: ' + textOf(c.deviations));
  });
});

test('2. nav, cookie copy and footer never reach the body report', function () {
  var r = comparer.compare(BRIEF, CLEAN, { workTypeId: 'new-page' });
  var everything = textOf(r.categories);

  assert.ok(!/Cookies help us/i.test(everything), 'cookie banner copy leaked into the report');
  assert.ok(!/Privacy notice/i.test(everything), 'footer link leaked into the report');
  assert.ok(!/New buildings/i.test(everything), 'nav label leaked into the report');
});

test('3. punctuation the CMS rewrites is not a deviation', function () {
  // Same copy, but with nbsp, curly quotes and collapsed spacing.
  var fancy = CLEAN_MAIN
    .replace('high-rise building, elevators', 'high-rise building,&nbsp;elevators')
    .replace('Door Safety Sensors</h2>', 'Door Safety Sensors</h2>\n\n   ')
    .replace('people or objects', '“people” or objects');
  var briefWithQuotes = BRIEF.replace('people or objects', '"people" or objects');

  var r = comparer.compare(briefWithQuotes, page({ main: fancy }), { workTypeId: 'new-page' });
  assert.strictEqual(cat(r, 'body').length, 0, 'reported: ' + textOf(cat(r, 'body')));
});

// ─── Planted deviations, one per category ────────────────────────────────

test('4. metadata — a changed meta description is caught, and reported both ways', function () {
  var r = comparer.compare(BRIEF, page({ main: CLEAN_MAIN, description: 'Something the author wrote instead.' }), { workTypeId: 'new-page' });
  var d = cat(r, 'metadata');

  assert.strictEqual(d.length, 1, 'expected exactly one metadata deviation: ' + textOf(d));
  assert.strictEqual(d[0].field, 'Meta description');
  assert.ok(/key safety features/.test(d[0].expected), 'should carry what the brief asked for');
  assert.ok(/Something the author wrote/.test(d[0].found), 'and what the page actually has');
});

test('5. body text — a reworded sentence is caught', function () {
  var reworded = CLEAN_MAIN.replace(
    'Modern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.',
    'Lifts today have sensors on the doors.'
  );
  var d = cat(comparer.compare(BRIEF, page({ main: reworded }), { workTypeId: 'new-page' }), 'body');

  assert.strictEqual(d.length, 1, 'expected one body deviation: ' + textOf(d));
  assert.ok(/advanced door sensors/.test(d[0].expected), 'should quote the brief copy that went missing');
});

test('6. structure — a duplicated heading is caught, with or without a brief', function () {
  // Reported under Structure, not Body Text: the finding is about the shape of
  // the page, and it needs no brief to be true.
  var doubled = CLEAN_MAIN + '<h2>Emergency Braking Systems</h2><p>Duplicate block.</p>';
  var d = cat(comparer.compare(BRIEF, page({ main: doubled }), { workTypeId: 'new-page' }), 'structure');

  assert.ok(d.some(function (x) { return /more than once/.test(x.note); }), 'reported: ' + textOf(d));

  // Same page, a brief that names no sections at all.
  var bare = cat(comparer.compare('Nothing to say here.', page({ main: doubled }), { workTypeId: 'localization' }), 'structure');
  assert.ok(bare.some(function (x) { return /more than once/.test(x.note); }),
    'a page-only fault must not depend on the brief: ' + textOf(bare));
});

test('7. images — an asset named in the brief but absent from the page is caught', function () {
  var noImage = CLEAN_MAIN.replace(/<img[^>]*>/, '');
  var d = cat(comparer.compare(BRIEF, page({ main: noImage }), { workTypeId: 'new-page' }), 'images');

  assert.ok(d.some(function (x) { return /KONE_Feat_Handrail/.test(x.expected || ''); }), 'reported: ' + textOf(d));
});

test('8. images — a missing alt is caught', function () {
  var noAlt = CLEAN_MAIN.replace(' alt="Handrail detail"', '');
  var d = cat(comparer.compare(BRIEF, page({ main: noAlt }), { workTypeId: 'new-page' }), 'images');

  assert.ok(d.some(function (x) { return /no alt text/.test(x.note); }), 'reported: ' + textOf(d));
});

test('9. links — an author or /content/ path left in a live link is caught', function () {
  var leaked = CLEAN_MAIN + '<a href="/content/kone/in/en/services">Our services</a>';
  var d = cat(comparer.compare(BRIEF, page({ main: leaked }), { workTypeId: 'new-page' }), 'links');

  assert.ok(d.some(function (x) { return /\/content\//.test(x.found || ''); }), 'reported: ' + textOf(d));
});

test('10. structure — sections built out of the brief order are caught', function () {
  var swapped = [
    '<h1>What are the Key Safety Features Every High-Rise Elevator Must Have?</h1>',
    '<img src="/content/dam/marketing/KONE_Feat_Handrail_B_Landscape-004.jpg" alt="Handrail detail">',
    '<p>In a high-rise building, elevators are among the most heavily used systems and residents depend on them every day.</p>',
    '<h2>Door Safety Sensors</h2>',
    '<p>Modern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.</p>',
    '<h2>Emergency Braking Systems</h2>',
    '<p>These systems automatically activate if the elevator exceeds its designated speed or detects an abnormal condition.</p>'
  ].join('');
  var d = cat(comparer.compare(BRIEF, page({ main: swapped }), { workTypeId: 'new-page' }), 'structure');

  assert.ok(d.some(function (x) { return /out of the brief/.test(x.note); }), 'reported: ' + textOf(d));
});

test('11. structure — a section missing entirely is caught', function () {
  var dropped = CLEAN_MAIN
    .replace('<h2>Door Safety Sensors</h2>', '')
    .replace('<p>Modern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.</p>', '');
  var d = cat(comparer.compare(BRIEF, page({ main: dropped }), { workTypeId: 'new-page' }), 'structure');

  assert.ok(d.some(function (x) { return /missing from the page/.test(x.note); }), 'reported: ' + textOf(d));
});

test('12. metadata — a page with no H1, or more than one, is caught', function () {
  var noH1 = cat(comparer.compare(BRIEF, page({ main: CLEAN_MAIN.replace(/<h1>[\s\S]*?<\/h1>/, '') }), { workTypeId: 'new-page' }), 'metadata');
  assert.ok(noH1.some(function (x) { return /no H1/.test(x.note); }), 'no-H1 case reported: ' + textOf(noH1));

  var twoH1 = cat(comparer.compare(BRIEF, page({ main: CLEAN_MAIN + '<h1>Second heading</h1>' }), { workTypeId: 'new-page' }), 'metadata');
  assert.ok(twoH1.some(function (x) { return /2 H1 tags/.test(x.note); }), 'two-H1 case reported: ' + textOf(twoH1));
});

// ─── Localization ────────────────────────────────────────────────────────

test('13. localization — the local column is what must appear, not the English', function () {
  var brief = [
    'Meta title\tKONE MonoSpace 100 DX Residential Elevator\tKONE MonoSpace 100 DX dvigalo za stanovanjske stavbe',
    'Meta description\tAn affordable, compact residential elevator.\tCenovno dostopno in kompaktno dvigalo za stanovanjske stavbe.',
    'Headline\tKONE MonoSpace 100 DX\tKONE MonoSpace 100 DX',
    'Body\tSave valuable building space.\tPrihranite dragocen prostor v stavbi.'
  ].join('\n');

  var stillEnglish = '<!DOCTYPE html><html><head>' +
    '<title>KONE MonoSpace 100 DX Residential Elevator</title>' +
    '<meta name="description" content="An affordable, compact residential elevator.">' +
    '</head><body><main><h1>KONE MonoSpace 100 DX</h1>' +
    '<p>Save valuable building space.</p></main></body></html>';

  var r = comparer.compare(brief, stillEnglish, { workTypeId: 'localization' });

  assert.ok(cat(r, 'metadata').length >= 2, 'untranslated title and description should both be caught: ' + textOf(cat(r, 'metadata')));
  assert.ok(cat(r, 'body').some(function (x) { return /Prihranite/.test(x.expected); }),
    'the Slovenian body copy is missing from the page: ' + textOf(cat(r, 'body')));
});

// ─── URL identity ────────────────────────────────────────────────────────
// The same page has a different URL in every environment. Comparing raw URLs
// makes every link a deviation, which buries the ones that matter.

test('14a. an environment difference in a URL is not a deviation', function () {
  var briefPreview = BRIEF.replace(
    'URL Path: https://www.kone.in/blog/lift-safety-features',
    'URL Path: https://preview.kone.in/blog/lift-safety-features.aspx'
  );
  var d = cat(comparer.compare(briefPreview, CLEAN, { workTypeId: 'new-page' }), 'metadata');

  assert.strictEqual(d.length, 0,
    'preview/.aspx vs www/extensionless is the same page: ' + textOf(d));
});

test('14b. a genuinely different path is still a deviation', function () {
  var briefWrong = BRIEF.replace('/blog/lift-safety-features', '/blog/escalator-safety');
  var d = cat(comparer.compare(briefWrong, CLEAN, { workTypeId: 'new-page' }), 'metadata');

  assert.ok(d.some(function (x) { return /Page path/.test(x.field); }),
    'a different path must still be caught: ' + textOf(d));
});

test('14c. pathOf strips scheme, host, extension and trailing slash — not the query', function () {
  assert.strictEqual(comparer.pathOf('https://preview.kone.in/services.aspx'), '/services');
  assert.strictEqual(comparer.pathOf('https://www.kone.in/services/'), '/services');
  assert.strictEqual(comparer.pathOf('/services'), '/services');
  assert.strictEqual(comparer.pathOf('https://www.kone.in/search?q=lift'), '/search?q=lift');
  // A directory page: index.aspx on Tridion, extensionless on AEM.
  assert.strictEqual(comparer.pathOf('https://preview.kone.si/services/index.aspx'), '/services');
  assert.notStrictEqual(comparer.pathOf('/services'), comparer.pathOf('/products'));
});

test('14d. a CTA pointing somewhere else is caught, across environments', function () {
  var brief = [
    'Meta title\tKONE\tKONE',
    'Headline\tConnectivity\tPovezljivost',
    'CTA\tLearn more\tVeč o tem',
    'CTA Link\t/digital-services/\t/digitalne-storitve/'
  ].join('\n');

  var right = '<html><head><title>KONE</title></head><body><main><h1>Povezljivost</h1>' +
    '<a href="https://preview.kone.si/digitalne-storitve/index.aspx">Več o tem</a></main></body></html>';
  var wrong = '<html><head><title>KONE</title></head><body><main><h1>Povezljivost</h1>' +
    '<a href="https://www.kone.si/kontakt/">Več o tem</a></main></body></html>';

  assert.strictEqual(cat(comparer.compare(brief, right, { workTypeId: 'localization' }), 'links').length, 0,
    'same destination in a different environment is not a deviation');
  assert.ok(cat(comparer.compare(brief, wrong, { workTypeId: 'localization' }), 'links')
    .some(function (x) { return /points somewhere else/.test(x.note); }),
    'a CTA pointing at the wrong page must be caught');
});

// ─── Asset identity and severity ─────────────────────────────────────────
// A DAM or Scene7 embed URL often carries none of the brief's asset name, so
// an unmatched asset fires on correct pages. It is a prompt to look, not a
// defect, and it must never outrank a real break.

test('14e. a cropped or renamed variant resolves to the same source asset', function () {
  var brief = BRIEF.replace('AEM Assets - KONE_Feat_Handrail_B_Landscape-004',
                            'AEM Assets - shutterstock2335854375');
  var main = CLEAN_MAIN.replace(
    '/content/dam/marketing/KONE_Feat_Handrail_B_Landscape-004.jpg',
    'https://kone.scene7.com/is/image/kone/shutterstock2335854375-1?$hero-desktop$'
  );
  var d = cat(comparer.compare(brief, page({ main: main }), { workTypeId: 'new-page' }), 'images');

  assert.strictEqual(d.length, 0, 'the -1 crop and the preset should not hide the asset: ' + textOf(d));
});

test('14f. an unmatched asset is a check, never a break', function () {
  var noImage = CLEAN_MAIN.replace(/<img[^>]*>/, '<img src="/content/dam/something-else.jpg" alt="Other">');
  var r = comparer.compare(BRIEF, page({ main: noImage }), { workTypeId: 'new-page' });
  var d = cat(r, 'images');

  var unmatched = d.filter(function (x) { return /resolves to this asset/.test(x.note); });
  assert.strictEqual(unmatched.length, 1, 'expected one unmatched asset: ' + textOf(d));
  assert.strictEqual(unmatched[0].severity, 'check', 'must not be a break');
  assert.ok(/check by eye/.test(unmatched[0].note), 'and should say why it may be a false alarm');
});

test('14g. every deviation carries a severity, and breaks sort above checks', function () {
  var main = CLEAN_MAIN
    .replace(/<img[^>]*>/, '<img src="/content/dam/something-else.jpg">')  // check + break (no alt)
    .replace('Modern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.',
             'Rewritten.');
  var r = comparer.compare(BRIEF, page({ main: main }), { workTypeId: 'new-page' });

  r.categories.forEach(function (c) {
    c.deviations.forEach(function (d) {
      assert.ok(d.severity === 'break' || d.severity === 'check',
        c.label + ' deviation has no severity: ' + JSON.stringify(d));
    });
    var severities = c.deviations.map(function (d) { return d.severity; });
    var firstCheck = severities.indexOf('check');
    if (firstCheck !== -1) {
      assert.strictEqual(severities.indexOf('break', firstCheck), -1,
        c.label + ' puts a break after a check: ' + severities.join(', '));
    }
  });

  assert.ok(r.breaks > 0 && r.checks > 0, 'expected both kinds: ' + r.breaks + ' breaks, ' + r.checks + ' checks');
});

// ─── Out of scope ────────────────────────────────────────────────────────

test('14. a redirect brief has no page to read, and the comparer says so', function () {
  var r = comparer.compare('Redirect /old to /new', CLEAN, { workTypeId: 'redirect' });

  assert.strictEqual(r.supported, false);
  assert.strictEqual(r.categories.length, 0, 'it must not invent deviations');
  assert.ok(/following the URL/i.test(r.note), 'and should say how to check it instead: ' + r.note);
});

// ─── A comparison that never happened ────────────────────────────────────
// The bug this suite exists for: a real Portuguese brief and the real KONE
// Portugal page came back "No deviations" in all five categories, because the
// brief parsed to nothing and nothing compared against a page finds nothing.

test('14h. a brief that parses to nothing is reported unreadable, never clean', function () {
  var r = comparer.compare('a\nb\nc', CLEAN, { workTypeId: 'new-page' });

  assert.strictEqual(r.unreadable, true, 'must say it could not read the brief');
  assert.ok(/not a pass/i.test(r.note), 'and must say so in as many words: ' + r.note);
  r.categories.forEach(function (c) {
    assert.ok(c.deviations.length > 0,
      'a category with nothing in it renders as "No deviations" and reads as a pass: ' + c.label);
  });
});

test('14i. a localization brief written as prose still produces expectations', function () {
  var prose = [
    'Impulsione a sustentabilidade e reduza o consumo energético',
    'A KONE Modernization oferece-lhe um plano de ciclo de vida com melhorias inteligentes que prolongam a vida útil dos seus equipamentos.',
    'Até 74% de poupança de energia'
  ].join('\n');

  var r = comparer.compare(prose, CLEAN, { workTypeId: 'localization' });

  assert.strictEqual(r.unreadable, false, 'prose is readable');
  assert.strictEqual(r.mode, 'prose', 'and the mode is stated: ' + r.mode);
  assert.ok(r.expectations > 0);
  assert.ok(r.breaks > 0, 'copy that is not on the page must be reported');
});

test('14j. a tab-separated localization brief still parses by column', function () {
  var r = comparer.compare(
    'Meta title\tKONE\tKONE Portugal\nHeadline\tUpgrades\tModernizações\nBody\tFast\tRápida',
    CLEAN, { workTypeId: 'localization' });

  assert.strictEqual(r.mode, 'columns', 'got ' + r.mode);
});

// ─── Defects the page shows without any brief ────────────────────────────

test('14k. placeholder and link-less calls to action are caught', function () {
  var main = CLEAN_MAIN +
    '<div class="actions"><a class="ctalink" href="#">Saiba mais</a></div>' +
    '<div class="actions">Learn more</div>';
  var d = cat(comparer.compare(BRIEF, page({ main: main }), { workTypeId: 'new-page' }), 'links');

  assert.ok(d.some(function (x) { return /placeholder href/.test(x.note); }), 'href="#" missed: ' + textOf(d));
  assert.ok(d.some(function (x) { return /bare text with no link/.test(x.note); }), 'dead CTA missed: ' + textOf(d));
  d.forEach(function (x) { assert.strictEqual(x.severity, 'break', 'these are never intentional'); });
});

test('14l. an in-page anchor is a real destination, not a placeholder', function () {
  var main = CLEAN_MAIN + '<a href="#item-136420">Jump to the form</a>';
  var d = cat(comparer.compare(BRIEF, page({ main: main }), { workTypeId: 'new-page' }), 'links');

  assert.ok(!d.some(function (x) { return /placeholder/.test(x.note); }), 'reported: ' + textOf(d));
});

test('14o. a lazy-loaded image resolves to the asset, not the placeholder', function () {
  var loader = '/Content/ajax-loader-big.gif?t=20260724';
  var real = 'https://s7g10.scene7.com/is/image/kone/2_2-9:760x428';

  ['<img data-src="' + real + '" src="' + loader + '" alt="a">',
   '<img src="' + loader + '" data-src="' + real + '" alt="a">'].forEach(function (tag) {
    var img = comparer.readPage('<html><body><main>' + tag + '</main></body></html>').images[0];
    assert.strictEqual(img.src, real, 'attribute order must not matter: ' + tag);
  });

  var plain = comparer.readPage('<html><body><main><img src="plain.jpg" alt="a"></main></body></html>').images[0];
  assert.strictEqual(plain.src, 'plain.jpg', 'a normal image is untouched');
});

// ─── Cross-cutting ───────────────────────────────────────────────────────

test('15. determinism — the same pair compares identically twice', function () {
  var first = comparer.compare(BRIEF, CLEAN, { workTypeId: 'new-page' });
  var second = comparer.compare(BRIEF, CLEAN, { workTypeId: 'new-page' });
  delete first.generatedAt; delete second.generatedAt;

  assert.deepStrictEqual(first, second);
});

test('16. all six categories are always reported, structure before body, Form Assembly ID last', function () {
  var r = comparer.compare(BRIEF, CLEAN, { workTypeId: 'new-page' });

  assert.deepStrictEqual(
    r.categories.map(function (c) { return c.id; }),
    ['metadata', 'structure', 'body', 'images', 'links', 'formId']
  );
});

// ─── PHASE 6 ─────────────────────────────────────────────────────────────
// The PORTUGAL brief and the real KONE Portugal page produced 78 findings, of
// which roughly three were real, and missed every defect that mattered. The
// cause was one decision: an Excel export quotes a cell that holds more than
// one paragraph, and splitting on newlines before honouring those quotes tore
// every such row in half.

var QUOTED_BRIEF = [
  'Meta title\tElevator Upgrades for Any Brand\tAtualize o seu elevador | KONE Portugal',
  'Meta description\tUpgrade your elevator\tModernize o seu elevador com a KONE.',
  'Headline\tModernise your elevator now\tModernize o seu elevador agora',
  'Body\t"Upgrade in time and save.',
  'Our modular packages install fast."\t"Atualizar o seu elevador atempadamente permite-lhe poupar tempo.',
  'Os nossos pacotes modulares são instalados rapidamente."',
  'CTA\tLearn more\tSaiba mais',
  'CTA Link\t/upgrades/\t/atualizacoes/'
].join('\n');

test('17. a quoted cell containing a newline stays one row', function () {
  var rows = comparer.splitRows('a\tb\nc\t"d\ne"\tf\n');

  assert.strictEqual(rows.length, 2, 'the quoted newline must not end the row');
  assert.deepStrictEqual(rows[0], ['a', 'b']);
  assert.strictEqual(rows[1][1], 'd\ne', 'and the value keeps its newline without the wrapping quotes');
});

test('18. "" inside a quoted cell is an escaped quote, not the end of it', function () {
  var rows = comparer.splitRows('label\t"he said ""hi"" today"\n');

  assert.strictEqual(rows[0][1], 'he said "hi" today');
});

test('19. a quote inside a cell is punctuation and does not open a quoted cell', function () {
  var rows = comparer.splitRows('label\tsize is 6" wide\tvalue\n');

  assert.strictEqual(rows.length, 1, 'the row must not swallow the rest of the brief');
  assert.strictEqual(rows[0][1], 'size is 6" wide');
});

test('20. a brief with quoted multi-line cells parses as columns, not prose', function () {
  var r = comparer.compare(QUOTED_BRIEF, CLEAN, { workTypeId: 'localization' });

  assert.strictEqual(r.mode, 'columns',
    'this fell to prose before, which is what generated every phantom finding');

  var expect = comparer.readBrief(QUOTED_BRIEF, 'localization');
  assert.strictEqual(expect.body.length, 1, 'the two-paragraph cell is one expectation, not two fragments');
  assert.ok(/poupar tempo[\s\S]*instalados rapidamente/.test(expect.body[0].text),
    'and it carries both paragraphs: ' + JSON.stringify(expect.body));
  assert.ok(expect.body[0].text.indexOf('"') === -1, 'with no wrapping quote left on it');
  assert.strictEqual(expect.body[0].row, 4, 'and it remembers the brief row it came from');
});

test('20b. an anchor held back as a placeholder is not also reported as missing', function () {
  var brief = 'CTA\tLearn more\tSaiba mais\nCTA Link\t/a/\t/b/';
  var page = '<html><body><main><p>Copy.</p><a href="#">Saiba mais</a></main></body></html>';

  var devs = cat(comparer.compare(brief, page, { workTypeId: 'localization' }), 'links');
  var missing = devs.filter(function (d) { return /not found/.test(d.note); });

  assert.strictEqual(missing.length, 0, 'one broken anchor is one finding: ' + textOf(devs));
  assert.ok(/placeholder/.test(textOf(devs)), 'and it is still reported: ' + textOf(devs));
});

test('21. metadata is read from a localization brief and compared word for word', function () {
  var r = comparer.compare(QUOTED_BRIEF, CLEAN, { workTypeId: 'localization' });
  var devs = cat(r, 'metadata');

  assert.ok(/Atualize o seu elevador/.test(textOf(devs)),
    'the brief\'s Portuguese meta title must be checked against the page: ' + textOf(devs));
});

test('22. a brief that defines no metadata says so, and never "No deviations"', function () {
  var prose = [
    'Impulsione a sustentabilidade e reduza o consumo energético do seu edifício hoje.',
    'A KONE Modernization oferece um plano de ciclo de vida com melhorias inteligentes.'
  ].join('\n');

  var r = comparer.compare(prose, CLEAN, { workTypeId: 'localization' });
  var metadata = r.categories.filter(function (c) { return c.id === 'metadata'; })[0];

  assert.strictEqual(metadata.deviations.length, 0);
  assert.ok(metadata.note, 'an unchecked category must carry a note, not read as clean');
  assert.ok(/not a pass/i.test(metadata.note), metadata.note);
  assert.deepStrictEqual(r.metadataChecked, [], 'and nothing was checked');
});

test('23. metadata the brief does define is reported as checked', function () {
  var r = comparer.compare(BRIEF, CLEAN, { workTypeId: 'new-page' });
  var metadata = r.categories.filter(function (c) { return c.id === 'metadata'; })[0];

  assert.ok(r.metadataChecked.length > 0, 'fields were compared: ' + r.metadataChecked);
  assert.ok(!metadata.note, 'so there must be no "nothing checked" note');
});

test('24. prose mode asserts nothing about structure', function () {
  var prose = [
    'PORTUGAL',
    '80%',
    'Saiba mais',
    'Atualizar o seu elevador atempadamente permite-lhe poupar tempo e evitar complicações.'
  ].join('\n');

  var expect = comparer.readBrief(prose, 'localization');

  assert.strictEqual(expect.mode, 'prose');
  assert.deepStrictEqual(expect.sections, [],
    'PORTUGAL, 80% and Saiba mais are not section headings and must not be demanded as any');
});

test('25. a paragraph the page splits across elements resolves sentence by sentence', function () {
  var page = '<html><body><main>' +
    '<p>Atualizar o seu elevador atempadamente permite-lhe poupar tempo.</p>' +
    '<p>Os nossos pacotes modulares são instalados rapidamente.</p>' +
    '</main></body></html>';
  var brief = 'Atualizar o seu elevador atempadamente permite-lhe poupar tempo. ' +
    'Os nossos pacotes modulares são instalados rapidamente.';

  var r = comparer.compare(brief, page, { workTypeId: 'localization' });

  assert.deepStrictEqual(cat(r, 'body'), [],
    'both sentences are on the page, so nothing is missing: ' + textOf(cat(r, 'body')));
});

test('26. an orphan quote from a torn cell does not fail a paragraph that is present', function () {
  var page = '<html><body><main><p>Os nossos pacotes modulares são instalados rapidamente.</p></main></body></html>';
  var brief = 'Os nossos pacotes modulares são instalados rapidamente."';

  assert.deepStrictEqual(cat(comparer.compare(brief, page, { workTypeId: 'localization' }), 'body'), []);
});

test('27. copy genuinely absent from the page is still a break', function () {
  var page = '<html><body><main><p>Something else entirely on the page.</p></main></body></html>';
  var brief = 'Os nossos pacotes modulares são instalados rapidamente e sem incómodos.';

  var devs = cat(comparer.compare(brief, page, { workTypeId: 'localization' }), 'body');

  assert.strictEqual(devs.length, 1, textOf(devs));
  assert.strictEqual(devs[0].severity, 'break');
});

test('28. failing nearly every expectation warns about the brief, and still shows it', function () {
  var rows = [];
  for (var i = 0; i < 10; i++) {
    rows.push('Body\tEnglish master ' + i + '\tTexto localizado que nunca aparece na página ' + i + '.');
  }
  var r = comparer.compare(rows.join('\n'), CLEAN, { workTypeId: 'localization' });

  assert.strictEqual(r.suspectParse, true, 'a near-total miss still points at the brief');
  assert.ok(/read wrongly/i.test(r.parseNote), r.parseNote);
  assert.ok(cat(r, 'body').length > 0,
    'but the findings are shown, because the count is what explains them');
  assert.strictEqual(r.coverage.missing, r.coverage.total, 'nothing was found: ' + JSON.stringify(r.coverage));
});

test('29. page-only findings report alongside a suspect parse', function () {
  var rows = [];
  for (var i = 0; i < 10; i++) {
    rows.push('Body\tEnglish master ' + i + '\tTexto localizado que nunca aparece na página ' + i + '.');
  }
  var page = '<html><body><main><p>Unrelated.</p><a href="#">Saiba mais</a></main></body></html>';

  var r = comparer.compare(rows.join('\n'), page, { workTypeId: 'localization' });

  assert.strictEqual(r.suspectParse, true);
  assert.ok(/placeholder/i.test(textOf(cat(r, 'links'))),
    'the href="#" needs no brief to be wrong: ' + textOf(cat(r, 'links')));
});

test('29b. coverage counts what the brief asked for and what landed', function () {
  var rows = [
    'Headline\tMaster\tEmergency Braking Systems',
    'Body\tMaster\tModern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.',
    'Body\tMaster\tEsta frase nunca aparece na página de forma alguma.'
  ];
  var r = comparer.compare(rows.join('\n'), CLEAN, { workTypeId: 'localization' });

  assert.strictEqual(r.coverage.total, r.coverage.found + r.coverage.missing, JSON.stringify(r.coverage));
  assert.strictEqual(r.coverage.missing, 1, 'one line is genuinely absent: ' + JSON.stringify(r.coverage));
  assert.strictEqual(r.coverage.complete, false);
});

test('29c. a brief entirely present on the page reports complete coverage', function () {
  var rows = [
    'Headline\tMaster\tEmergency Braking Systems',
    'Headline\tMaster\tDoor Safety Sensors',
    'Body\tMaster\tModern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.'
  ];
  var r = comparer.compare(rows.join('\n'), CLEAN, { workTypeId: 'localization' });

  assert.strictEqual(r.coverage.complete, true, 'everything the brief asked for is there');
  assert.strictEqual(r.coverage.missing, 0);
  assert.strictEqual(r.coverage.found, r.coverage.total);
});

test('30. a page failing only some of its expectations is a normal report', function () {
  // Half the rows are on the page and half are not — an ordinary result, and
  // the guard must not swallow it. The threshold exists for a misread brief,
  // not for a page with real defects on it.
  var rows = [
    'Headline\tMaster\tEmergency Braking Systems',
    'Headline\tMaster\tDoor Safety Sensors',
    'Body\tMaster\tThese systems automatically activate if the elevator exceeds its designated speed or detects an abnormal condition.',
    'Body\tMaster\tModern lifts use advanced door sensors that detect people or objects in the doorway before the doors close.',
    'Body\tMaster\tIn a high-rise building, elevators are among the most heavily used systems and residents depend on them every day.'
  ];
  for (var i = 0; i < 5; i++) rows.push('Body\tMaster\tEsta frase localizada nunca aparece na página, número ' + i + '.');

  var r = comparer.compare(rows.join('\n'), CLEAN, { workTypeId: 'localization' });

  assert.ok(r.expectations >= 8, 'expectations: ' + r.expectations);
  assert.ok(!r.parseFailed, 'half missing is well under the threshold, so the findings stand');
  assert.ok(r.breaks > 0, 'and the real misses are still reported');
});

test('31. "Back to top" is not reported as a placeholder link', function () {
  var page = '<html><body><main><p>Copy.</p><a href="#">Back to top</a></main></body></html>';

  var devs = cat(comparer.compare(BRIEF, page, { workTypeId: 'new-page' }), 'links');

  assert.ok(!/Back to top/.test(textOf(devs)), 'that anchor is correct as written: ' + textOf(devs));
});

test('32. an accordion toggle on href="#" is not reported either', function () {
  var page = '<html><body><main><a href="#" aria-expanded="false">Perguntas frequentes</a></main></body></html>';

  var devs = cat(comparer.compare(BRIEF, page, { workTypeId: 'new-page' }), 'links');

  assert.ok(!/Perguntas frequentes/.test(textOf(devs)), textOf(devs));
});

test('33. a real placeholder CTA is still reported', function () {
  var page = '<html><body><main><a href="#">Saiba mais</a></main></body></html>';

  var devs = cat(comparer.compare(BRIEF, page, { workTypeId: 'new-page' }), 'links');

  assert.ok(/Saiba mais/.test(textOf(devs)), 'this one was never wired up: ' + textOf(devs));
});

test('42. an unreadable brief still reports what the page says about itself', function () {
  var page = '<html><body><main><h2>Repetido</h2><h2>Repetido</h2>' +
    '<a href="#">Saiba mais</a></main></body></html>';

  var r = comparer.compare('x\ny\nz', page, { workTypeId: 'new-page' });

  assert.strictEqual(r.unreadable, true);
  assert.ok(r.breaks > 0, 'these need no brief to be true');
  var all = textOf(r.categories);
  assert.ok(/more than once/.test(all), all);
  assert.ok(/placeholder/.test(all), all);
});

// og:title, the window title and the URL's last segment are three different
// fields. They were treated as one, so the brief's meta title was compared
// against the window title and og:title was never read at all.

test('43. og:title is the meta title and the window title is the page name', function () {
  var p = comparer.readPage(
    '<html><head><title>Elevator Upgrades - KONE Portugal</title>' +
    '<meta property="og:title" content="Atualize o seu elevador">' +
    '<link rel="canonical" href="https://preview.kone.pt/predios-existentes/elevator-upgrades/">' +
    '</head><body><main><p>x</p></main></body></html>');

  assert.strictEqual(p.metaTitle, 'Atualize o seu elevador');
  assert.strictEqual(p.pageName, 'Elevator Upgrades - KONE Portugal');
  assert.strictEqual(p.pagePath, 'elevator-upgrades');
});

test('44. a page with no og:title does not borrow the window title for it', function () {
  var p = comparer.readPage('<html><head><title>Only a window title</title></head><body><main><p>x</p></main></body></html>');

  assert.strictEqual(p.metaTitle, null, 'absent means absent');
  assert.strictEqual(p.pageName, 'Only a window title');
});

test('45. the brief meta title is compared against og:title, not the window title', function () {
  // The two differ, and only og:title matches the brief. Comparing against the
  // window title — as it used to — would report a defect that is not there.
  var html = page({ main: CLEAN_MAIN, title: 'Something else entirely' });
  var d = cat(comparer.compare(BRIEF, html, { workTypeId: 'new-page' }), 'metadata');

  assert.ok(!d.some(function (x) { return x.field === 'Meta title' && x.severity === 'break'; }),
    'og:title matches the brief, so this is not a defect: ' + textOf(d));
});

test('46. a page missing og:title is a check, not a break', function () {
  var html = page({ main: CLEAN_MAIN, ogTitle: null });
  var d = cat(comparer.compare(BRIEF, html, { workTypeId: 'new-page' }), 'metadata');
  var found = d.filter(function (x) { return x.field === 'Meta title'; })[0];

  assert.ok(found, 'the absence is worth reporting: ' + textOf(d));
  assert.strictEqual(found.severity, 'check', 'but plenty of templates ship no Open Graph');
  assert.ok(/window title/.test(found.note), found.note);
});

test('47. metadata is listed even when the brief defines none of it', function () {
  var prose = 'Impulsione a sustentabilidade e reduza o consumo energético do seu edifício.';
  var r = comparer.compare(prose, CLEAN, { workTypeId: 'localization' });
  var metadata = r.categories.filter(function (c) { return c.id === 'metadata'; })[0];

  assert.ok(metadata.rows && metadata.rows.length, 'the author must be able to see what the page carries');

  var byField = {};
  metadata.rows.forEach(function (row) { byField[row.field] = row; });

  ['Meta title', 'Page name', 'Page path'].forEach(function (field) {
    assert.ok(byField[field], field + ' must always be listed');
    assert.strictEqual(byField[field].state, 'not-in-brief', field + ' is not in this brief');
    assert.ok(byField[field].found, field + ' must still show what is on the page: ' + JSON.stringify(byField[field]));
  });
});

test('48. page path is shown as a segment but compared as a whole path', function () {
  var r = comparer.compare(BRIEF, CLEAN, { workTypeId: 'new-page' });
  var row = r.categories[0].rows.filter(function (x) { return x.field === 'Page path'; })[0];

  assert.strictEqual(row.found, 'lift-safety-features', 'displayed as the segment');
  assert.strictEqual(row.state, 'matches', 'and matched against the full canonical');
});

// The bug this section exists for: a brief carrying a line twice against a
// page carrying it once reported "All 53 items from the brief are on the
// page". Every check asked whether something appeared at all and never how
// many times, so two brief rows both resolved against one page occurrence.

test('49. a line the brief asks for twice and the page has once is missing content', function () {
  var brief = [
    'Proof point',
    'Body\tA\tAté 74% de poupança energética.',
    'Sustentabilidade',
    'Body\tB\tAté 74% de poupança energética.'
  ].join('\n');
  var pg = '<html><body><main><h1>x</h1><p>Até 74% de poupança energética.</p></main></body></html>';

  var r = comparer.compare(brief, pg, { workTypeId: 'localization' });
  var d = cat(r, 'body');

  assert.strictEqual(r.coverage.found, 1, 'one of the two is there: ' + JSON.stringify(r.coverage));
  assert.strictEqual(r.coverage.missing, 1);
  assert.strictEqual(r.coverage.complete, false, 'this used to report complete');
  assert.strictEqual(d.length, 1, textOf(d));
  assert.strictEqual(d[0].severity, 'break', 'missing content is serious');
  assert.ok(/asks for this 2 times and the page carries it 1/.test(d[0].note), d[0].note);
});

test('50. the finding names where in the brief each copy was asked for', function () {
  var brief = [
    'Proof point',
    'Body\tA\tAté 74% de poupança energética.',
    'Sustentabilidade',
    'Body\tB\tAté 74% de poupança energética.'
  ].join('\n');
  var pg = '<html><body><main><h1>x</h1><p>Até 74% de poupança energética.</p></main></body></html>';

  var note = cat(comparer.compare(brief, pg, { workTypeId: 'localization' }), 'body')[0].note;

  assert.ok(/Proof point, row 2/.test(note), 'the section and row of the first: ' + note);
  assert.ok(/Sustentabilidade, row 4/.test(note), 'and of the second: ' + note);
});

test('51. asked twice and carried twice is clean', function () {
  var brief = [
    'Body\tA\tAté 74% de poupança energética.',
    'Body\tB\tAté 74% de poupança energética.'
  ].join('\n');
  var pg = '<html><body><main><h1>x</h1><p>Até 74% de poupança energética.</p>' +
    '<p>Até 74% de poupança energética.</p></main></body></html>';

  var r = comparer.compare(brief, pg, { workTypeId: 'localization' });

  assert.strictEqual(r.coverage.complete, true, JSON.stringify(r.coverage));
  assert.deepStrictEqual(cat(r, 'body'), []);
});

test('52. a heading the brief asks for twice and the page has once is caught', function () {
  var brief = [
    'Proof point',
    'Headline\tA\tProof point card',
    'FAQ section',
    'Headline\tB\tProof point card'
  ].join('\n');
  var pg = '<html><body><main><h1>x</h1><h2>Proof point card</h2></main></body></html>';

  var r = comparer.compare(brief, pg, { workTypeId: 'localization' });

  assert.strictEqual(r.coverage.missing, 1, JSON.stringify(r.coverage));
  assert.ok(/asks for this 2 times/.test(textOf(cat(r, 'structure'))), textOf(cat(r, 'structure')));
});

test('53. two CTAs sharing a label and a destination need two anchors', function () {
  // Each page link answers for one brief row. Both used to resolve against
  // the first anchor on the page, so the second went unnoticed.
  var brief = ['CTA\tA\tSaiba mais', 'CTA Link\tA\t/a/', 'CTA\tB\tSaiba mais', 'CTA Link\tB\t/a/'].join('\n');
  var pg = '<html><body><main><h1>x</h1><a href="/a/">Saiba mais</a></main></body></html>';

  var r = comparer.compare(brief, pg, { workTypeId: 'localization' });

  assert.strictEqual(r.coverage.missing, 1, JSON.stringify(r.coverage));
  assert.ok(/not found/.test(textOf(cat(r, 'links'))), textOf(cat(r, 'links')));
});

test('54. the page carrying more copies than the brief asked for is a check', function () {
  var brief = ['Headline\tA\tProof point card',
    'Body\tB\tAté 74% de poupança energética em todo o edifício.'].join('\n');
  var pg = '<html><body><main><h1>Proof point card</h1>' +
    '<p>Até 74% de poupança energética em todo o edifício.</p>' +
    '<p>Até 74% de poupança energética em todo o edifício.</p></main></body></html>';

  var d = cat(comparer.compare(brief, pg, { workTypeId: 'localization' }), 'body');

  assert.strictEqual(d.length, 1, textOf(d));
  assert.strictEqual(d[0].severity, 'check', 'templates repeat copy legitimately');
  assert.ok(/page carries this 2 times/.test(d[0].note), d[0].note);
});

test('55. the stat-conflict check is gone', function () {
  var pg = '<html><body><main><h1>x</h1><span>70%</span><h6>Até 74% de poupança.</h6></main></body></html>';
  var r = comparer.compare(BRIEF, pg, { workTypeId: 'new-page' });

  assert.strictEqual(comparer.readPage(pg).statConflicts, undefined, 'no such field any more');
  assert.ok(!/disagree/.test(textOf(r.categories)), 'and nothing reports it: ' + textOf(r.categories));
});

// ─── The page's own components ───────────────────────────────────────────
// Fixture is an excerpt of the real KONE Slovenia page; every assertion below
// is a fact read off that markup, not a shape invented to pass.

var SI_PAGE = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'kone-si-monospace-100dx.html'), 'utf8');

// A Slovenian brief for that page. Rows 5 and 7 are deliberately content the
// page never received in Slovenian — the page carries the English instead.
var SI_BRIEF = [
  'Hero section',
  'Prihranite dragocen prostor in si zagotovite vecjo oblikovalsko svobodo z nasim cenovno ugodnim stanovanjskim dvigalom brez strojnice.',
  'Value highlights',
  'Odlicne dobave, vec kot 150 tisoc dobav letno, stateski partner, zavezan uspehu vasih projektov.',
  'Vgrajena povezljivost omogoca 24/7 napovedno vzdrzevanje in klicanje dvigal s pametnega telefona.',
  'FAQ section',
  'Kaj je storitev na daljavo in kako mi pomaga?'
].join('\n');

function siResult() { return comparer.compare(SI_BRIEF, SI_PAGE, { workTypeId: 'localization' }); }
function siPage() { return comparer.readPage(SI_PAGE); }

test('56. the page\'s modules are read in document order, named by their own class', function () {
  var names = siPage().modules.map(function (m) { return m.name; });

  assert.ok(names.indexOf('hero-banner') !== -1, 'hero missing: ' + names.join(', '));
  ['module-multi-cta', 'module-value-highlights', 'module-product-specification',
   'module-faq', 'module-content-river'].forEach(function (n) {
    assert.ok(names.indexOf(n) !== -1, n + ' missing: ' + names.join(', '));
  });
  assert.ok(names.indexOf('module-faq') > names.indexOf('module-value-highlights'),
    'order is not document order: ' + names.join(', '));
});

test('57. the FAQ module resolves to its real id and heading', function () {
  var faq = siPage().modules.filter(function (m) { return m.name === 'module-faq'; })[0];

  assert.ok(faq, 'no FAQ module found');
  assert.strictEqual(faq.id, 'item-142402');
  assert.strictEqual(faq.label, 'FAQ', 'short slugs are acronyms: ' + faq.label);
  assert.strictEqual(faq.heading, 'Prenosi in specifikacije');
});

test('58. a field is addressed by the path the CMS printed, index included', function () {
  var faq = siPage().modules.filter(function (m) { return m.name === 'module-faq'; })[0];
  var paths = faq.fields.map(function (f) { return f.path; });

  assert.deepStrictEqual(paths, [
    'Accordion/items[1]/title', 'Accordion/items[1]/body',
    'Accordion/items[2]/title', 'Accordion/items[2]/body'
  ], 'got ' + paths.join(', '));
});

test('59. a field value is read whichever side of its comment the template puts it', function () {
  var mods = siPage().modules;
  function value(name, p) {
    var mod = mods.filter(function (m) { return m.name === name; })[0];
    return mod.fields.filter(function (f) { return f.path === p; })[0].value;
  }

  // Value after the comment (a heading).
  assert.strictEqual(value('module-faq', 'Accordion/items[1]/title'), 'Tehnicni dokumenti');
  // Value before the comment (a button label) — the shape a one-sided read misses.
  assert.strictEqual(value('hero-banner', 'HeroBanner/actiontext'), 'Stopite v stik');
  // Rich text nested two elements deep, bounded by its enclosing element and
  // not by the next closing tag, which would have truncated it to nothing.
  assert.strictEqual(value('module-faq', 'Accordion/items[1]/body'),
    'Tehnicni vodnik za nacrtovanje KONE MonoSpace 100 DX');
});

test('60. untranslated content is named by its field, not reported as a missing row', function () {
  var body = cat(siResult(), 'body');
  var english = body.filter(function (d) { return /never translated/.test(d.note); });

  assert.strictEqual(english.length, 3, 'expected the three English fields: ' + textOf(english));
  assert.ok(english.some(function (d) {
    return d.where === 'FAQ · Accordion/items[2]/title' &&
           /What is remote service/.test(d.found);
  }), 'the FAQ item is not named by component and field: ' + textOf(english));
  english.forEach(function (d) { assert.strictEqual(d.severity, 'break'); });
});

test('61. an English brief never raises the untranslated check', function () {
  var r = comparer.compare(BRIEF, SI_PAGE, { workTypeId: 'new-page' });

  assert.ok(!/never translated/.test(textOf(r.categories)),
    'an English brief cannot say English is untranslated: ' + textOf(r.categories));
});

test('62. an authored field published empty is reported, and names itself', function () {
  var empty = cat(siResult(), 'body').filter(function (d) { return /field is empty/.test(d.note); });

  assert.strictEqual(empty.length, 3, 'the three CTA titles: ' + textOf(empty));
  assert.ok(empty.every(function (d) { return /MultiCTAModule\/module\[[123]\]\/title/.test(d.where); }),
    'not addressed by field: ' + textOf(empty));
});

test('63. an empty asset field is not reported as empty copy', function () {
  var empty = cat(siResult(), 'body').filter(function (d) { return /field is empty/.test(d.note); });

  assert.ok(!empty.some(function (d) { return /damimageurl/.test(d.where); }),
    'an image field holds a URL, and the image checks cover it: ' + textOf(empty));
});

test('64. a link into the CMS editor is a break, and names the field it sits in', function () {
  var d = cat(siResult(), 'links').filter(function (x) { return /CMS editor/.test(x.note); });

  assert.strictEqual(d.length, 1, 'expected the one CME link: ' + textOf(cat(siResult(), 'links')));
  assert.strictEqual(d[0].where, 'FAQ · Accordion/items[1]/body');
  assert.strictEqual(d[0].severity, 'break');
});

test('65. lang and data-lang disagreeing is a break', function () {
  var page = siPage();
  assert.strictEqual(page.lang, 'sl');
  assert.strictEqual(page.dataLang, 'EN');

  var d = cat(siResult(), 'metadata').filter(function (x) { return x.field === 'Page language'; });
  assert.strictEqual(d.length, 1, 'not caught: ' + textOf(cat(siResult(), 'metadata')));
  assert.strictEqual(d[0].severity, 'break');
});

test('66. hidden headings produce no duplicate findings', function () {
  var page = siPage();
  var hidden = page.headings.filter(function (h) { return h.hidden; });
  assert.ok(hidden.length >= 3, 'fixture should carry the template\'s hidden H2s, got ' + hidden.length);

  var d = cat(siResult(), 'structure').filter(function (x) { return /more than once/.test(x.note); });
  assert.strictEqual(d.length, 0, 'a heading nobody can see is not a duplicate: ' + textOf(d));
});

test('67. a nested wrapper never truncates a module', function () {
  var faq = siPage().modules.filter(function (m) { return m.name === 'module-faq'; })[0];

  // The accordion body sits several divs deep; a lazy match would close on the
  // first </section> — there is only one, but the depth scan is what makes
  // that a fact rather than a coincidence.
  assert.ok(/Tehnicni vodnik/.test(faq.text), 'module text stops short: ' + faq.text.slice(0, 120));
  assert.ok(faq.end > faq.start, 'module has no extent');
});

test('68. a location names the component and the field, never the page\'s item id', function () {
  var r = siResult();
  var located = [];
  r.categories.forEach(function (c) {
    c.deviations.forEach(function (d) { if (d.where) located.push(d); });
  });

  assert.ok(located.length >= 7, 'expected findings to name their component: ' + textOf(located));
  located.forEach(function (d) {
    // The id is per-page: the same component is a different number on the next
    // page, and three sections on this one carry none at all.
    assert.ok(!/item-\d+/.test(d.where), 'a per-page id used as a name: ' + d.where);
    assert.ok(/ \u00b7 /.test(d.where), 'a location with no field path: ' + d.where);
  });
});

test('69. the per-page ids ride alongside the name, not inside it', function () {
  var faq = cat(siResult(), 'links').filter(function (d) { return /CMS editor/.test(d.note); })[0];

  assert.strictEqual(faq.where, 'FAQ · Accordion/items[1]/body');
  assert.strictEqual(faq.anchor, '#item-142402', 'the browser anchor');
  assert.strictEqual(faq.componentId, 'tcm:151-142402', 'the id that opens it in the CME');
  assert.strictEqual(faq.moduleHeading, 'Prenosi in specifikacije');
});

test('70. two components of the same type are told apart by position', function () {
  var mods = siPage().modules;
  var rivers = mods.filter(function (m) { return m.name === 'module-content-river'; });

  assert.strictEqual(rivers.length, 2, 'the fixture carries both content-rivers');
  assert.deepStrictEqual(rivers.map(function (m) { return m.ordinal; }), [1, 2]);
  assert.ok(rivers.every(function (m) { return m.ofType === 2; }));

  // And a type that appears once takes no number.
  var faq = mods.filter(function (m) { return m.name === 'module-faq'; })[0];
  assert.strictEqual(faq.ofType, 1, 'one FAQ on the page');
});

test('71. a component with no item id still gets a usable location', function () {
  var carousel = siPage().modules.filter(function (m) {
    return m.name === 'module-product-specification-carousel';
  })[0];

  assert.ok(carousel, 'the id-less carousel is missing from the fixture');
  assert.strictEqual(carousel.id, null, 'its id is on an inner div, not the section');
  assert.strictEqual(carousel.label, 'Product specification carousel');
  assert.ok(carousel.fields.length >= 3, 'it carries authored fields: ' + carousel.fields.length);

  // A finding inside it is placed by the component, and simply carries no
  // anchor — the reference is absent rather than invented.
  var place = comparer.placeIn(carousel, 'ProductSpecificationItem/title');
  assert.strictEqual(place.where, 'Product specification carousel · ProductSpecificationItem/title');
  assert.strictEqual(place.anchor, null);
});

// ─── The ledger: the passing side of the comparison ──────────────────────

var SI_LEDGER_BRIEF = [
  'Prihranite dragocen prostor in si zagotovite vecjo oblikovalsko svobodo z nasim cenovno ugodnim stanovanjskim dvigalom brez strojnice.',
  'Kaj je storitev na daljavo in kako mi pomaga?',
  'Uporabite KONE Studio, nase spletno orodje za nacrtovanje dvigal, za raziskovanje prilagodljivih konfiguracij in zasnov.'
].join('\n');

function ledgerOf(brief, html, id) {
  var r = comparer.compare(brief, html, { workTypeId: id || 'localization' });
  return r.categories.filter(function (c) { return c.id === 'body'; })[0].ledger;
}

test('72. every brief row appears in the ledger, matched or not, in brief order', function () {
  var led = ledgerOf(SI_LEDGER_BRIEF, SI_PAGE);

  assert.strictEqual(led.length, 3, 'one entry per brief row: ' + textOf(led));
  assert.deepStrictEqual(led.map(function (e) { return e.row; }), [1, 2, 3], 'brief order');
  assert.deepStrictEqual(led.map(function (e) { return e.status; }), ['found', 'missing', 'found']);
});

test('73. a matched row names the component it was found in', function () {
  var led = ledgerOf(SI_LEDGER_BRIEF, SI_PAGE);

  assert.strictEqual(led[0].in, 'Hero banner');
  assert.strictEqual(led[2].in, 'Content river #1', 'got ' + led[2].in);
});

test('74. a missing row is placed between the rows that did land', function () {
  var led = ledgerOf(SI_LEDGER_BRIEF, SI_PAGE);

  assert.deepStrictEqual(led[1].between, ['Hero banner', 'Content river #1'],
    'got ' + JSON.stringify(led[1].between));
});

test('75. a missing row with nothing after it says so rather than inventing a span', function () {
  var led = ledgerOf(SI_LEDGER_BRIEF.split('\n').slice(0, 2).join('\n'), SI_PAGE);

  assert.strictEqual(led[1].status, 'missing');
  assert.deepStrictEqual(led[1].between, ['Hero banner', null], 'got ' + JSON.stringify(led[1].between));
});

test('76. a page with no components still produces a full ledger', function () {
  // Every fixture in this file above is such a page. Summing per component
  // instead of over the region would report all of them missing.
  var brief = [
    'In a high-rise building, elevators are among the most heavily used systems and residents depend on them every day.',
    'A sentence that is nowhere on this page at all, and must come back missing.'
  ].join('\n');
  var led = ledgerOf(brief, CLEAN, 'localization');

  assert.strictEqual(led.length, 2);
  assert.strictEqual(led[0].status, 'found', 'found/missing must not depend on components');
  assert.strictEqual(led[0].in, null, 'and there is no component to name');
  assert.strictEqual(led[1].status, 'missing');
  assert.strictEqual(led[1].between, null, 'nothing places it, so it claims nothing');
});

test('77. the ledger and the coverage count never disagree', function () {
  var r = comparer.compare(SI_LEDGER_BRIEF, SI_PAGE, { workTypeId: 'localization' });
  var led = r.categories.filter(function (c) { return c.id === 'body'; })[0].ledger;
  var missing = led.filter(function (e) { return e.status === 'missing'; }).length;

  assert.strictEqual(r.coverage.total, led.length);
  assert.strictEqual(r.coverage.missing, missing, 'two readings of the same match');
  assert.strictEqual(r.coverage.found + r.coverage.missing, r.expectations);
});

// ─── Inline vs block tags in stripTags ───────────────────────────────────
// The India blog page (kone.in/blog/different-types-of-elevators.html) is
// Word-pasted content: the sentence a reader sees as one run of text is
// stored with several inline tags between a word and the punctuation that
// follows it — real markup, not a hypothetical.
//
//   Construction elevators</span></a></strong><span lang="EN-IN">, also known as…
//
// A browser renders no gap there because span/a/strong are inline. Replacing
// every tag with a space invented one, and row 55 of the brief reported
// "not found on the page" for a paragraph that was there verbatim.

var INLINE_PUNCT_PAGE = '<html lang="en"><body><main>' +
  '<section class="module module-rich-text"><div class="rte"><p>' +
  '<strong><a href="/x"><span>Construction elevators</span></a></strong>' +
  '<span lang="EN-IN">, also known as construction hoists, are temporary systems ' +
  'used during the construction phase of a building.</span>' +
  '</p></div></section>' +
  '</main></body></html>';

var INLINE_PUNCT_BRIEF = 'Construction elevators, also known as construction hoists, ' +
  'are temporary systems used during the construction phase of a building.';

test('78. a tag boundary immediately before punctuation is not a false break', function () {
  var r = comparer.compare(INLINE_PUNCT_BRIEF, INLINE_PUNCT_PAGE, { workTypeId: 'localization' });
  var body = cat(r, 'body');

  assert.strictEqual(body.filter(function (d) { return d.severity === 'break'; }).length, 0,
    'the paragraph is on the page verbatim: ' + textOf(body));
  assert.strictEqual(r.coverage.missing, 0, 'row 55 must report found, not missing');
});

test('79. block boundaries still separate words the source keeps apart', function () {
  var page = comparer.readPage('<main><p>One</p><p>Two</p></main>', {});
  assert.strictEqual(page.text, 'One Two', 'removing tags must not join what the source separates');
});

test('80. a link whose text keeps its trailing space still reads with a space', function () {
  var page = comparer.readPage(
    '<main><p><a href="/x"><strong>Residential elevators</strong></a> are designed for homes.</p></main>', {});
  assert.ok(page.text.indexOf('Residential elevators are designed for homes.') !== -1,
    'got ' + JSON.stringify(page.text));
});

test('81. <br> still separates', function () {
  var page = comparer.readPage('<main><p>a<br>b</p></main>', {});
  assert.strictEqual(page.text, 'a b');
});

test('82. an unknown tag defaults to block, unchanged from today', function () {
  var page = comparer.readPage('<main><custom-el>x</custom-el>y</main>', {});
  assert.strictEqual(page.text, 'x y');
});

test('83. table cells and list items still separate', function () {
  var page = comparer.readPage('<main><table><tr><td>A</td><td>B</td></tr></table><ul><li>C</li><li>D</li></ul></main>', {});
  assert.ok(page.text.indexOf('A B') !== -1, 'got ' + JSON.stringify(page.text));
  assert.ok(page.text.indexOf('C D') !== -1, 'got ' + JSON.stringify(page.text));
});

test('84. a field value read through fieldValueAfter is unaffected on the Slovenia fixture', function () {
  var faq = siPage().modules.filter(function (m) { return m.name === 'module-faq'; })[0];
  assert.ok(faq, 'FAQ module must still be found');
  assert.strictEqual(faq.fields[0].path, 'Accordion/items[1]/title');
});

// ─── Accordion questions as headings ─────────────────────────────────────
// Real KONE India FAQ block: eight questions, each a <button
// class="accordion-trigger"> with no heading tag around it at all. The
// brief marks every question with the same [n.n] convention as a real
// section title, so all eight were classified as expected headings and
// checked only against <h1>-<h3> — reporting all eight missing while the
// text sat in the accordion exactly where it belonged.

var FAQ_HTML = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'kone-in-elevator-types-faq.html'), 'utf8');
var FAQ_PAGE = '<html lang="en"><body><main>' + FAQ_HTML + '</main></body></html>';

var FAQ_BRIEF = [
  'FAQs[8.0]',
  'What are the different types of elevators available today?[8.1]',
  'Which type of elevator is best for residential buildings?[8.2]',
  'What is the difference between a hydraulic elevator and a traction elevator?[8.3]',
  'Which elevator is suitable for high-rise buildings?[8.4]',
  'What safety features are available in modern building elevators?[8.5]',
  'What is an MRL elevator and why is it popular?[8.6]',
  'What elevator designs are available for premium buildings?[8.7]'
].join('\n');

test('85. an accordion question with no heading tag is not a false structural break', function () {
  var r = comparer.compare(FAQ_BRIEF, FAQ_PAGE, { workTypeId: 'new-page' });
  var breaks = cat(r, 'structure');

  assert.strictEqual(breaks.length, 1, 'seven questions must resolve, one real mismatch remains: ' + textOf(breaks));
  assert.strictEqual(breaks[0].expected, 'FAQs', 'the surviving break must be the FAQs/FAQ mismatch, not a question');
});

test('86. the FAQ\'s own h2 still matches the ordinary heading path, unaffected', function () {
  var brief = 'FAQ[8.0]';
  var r = comparer.compare(brief, FAQ_PAGE, { workTypeId: 'new-page' });
  assert.strictEqual(cat(r, 'structure').length, 0, 'FAQ (singular) is the real h2 text and must match cleanly');
});

test('87. a question out of the brief\'s order among trigger labels is still caught', function () {
  var reordered = [
    'Which type of elevator is best for residential buildings?[8.1]',
    'What are the different types of elevators available today?[8.2]'
  ].join('\n');
  var r = comparer.compare(reordered, FAQ_PAGE, { workTypeId: 'new-page' });
  var breaks = cat(r, 'structure');
  assert.ok(breaks.some(function (d) { return /out of the brief.s order/.test(d.note); }), textOf(breaks));
});

test('88. the duplicate-heading check does not fire on eight accordion-trigger buttons', function () {
  var r = comparer.compare(FAQ_BRIEF, FAQ_PAGE, { workTypeId: 'new-page' });
  var deviations = cat(r, 'structure');
  assert.strictEqual(deviations.filter(function (d) {
    return /appears more than once/.test(d.note);
  }).length, 0, textOf(deviations));
});

test('89. a page with no accordion-trigger elements behaves exactly as before', function () {
  var page = comparer.readPage(CLEAN);
  assert.deepStrictEqual(page.triggerHeadings, [], 'no accordions on this fixture');
});

// ─── Naming the canonical Tridion component from CSS alone ───────────────
// A CMS preview page's Component Field markers name the exact component and
// field; a live production page has neither, only the CSS classes a
// template renders. tridionComponents (config/work-types.json, documented in
// tridion-component-taxonomy.md) maps a live section's class combination to
// the same component name a marker would have given, so a locator on a live
// page can still say "Accordion" instead of only the CSS-derived "FAQ".

test('90. a CSS-only module resolves its canonical Tridion component from class names', function () {
  var faq = comparer.readPage(FAQ_PAGE).modules.filter(function (m) { return m.name === 'module-faq'; })[0];

  assert.ok(faq, 'the FAQ module is missing from the fixture');
  assert.strictEqual(faq.component, 'Accordion');
  assert.strictEqual(faq.fields.length, 0, 'this fixture carries no Component Field markers');
});

test('91. a module\'s own field markers always win over the CSS component mapping', function () {
  var faq = siPage().modules.filter(function (m) { return m.name === 'module-faq'; })[0];

  // The same CSS classes would map to "Accordion" on a markerless page, but
  // this module already has exact field paths — the coarser CSS-derived
  // name must never displace them.
  assert.strictEqual(faq.component, 'Accordion', 'the CSS mapping still resolves the type');
  assert.ok(faq.fields.length > 0, 'this fixture does carry markers');
  assert.strictEqual(comparer.placeIn(faq, null).where, 'FAQ', 'no CSS suffix when markers are present');
});

test('92. a live-page finding is placed with its canonical component name, not just the CSS label', function () {
  var faq = comparer.readPage(FAQ_PAGE).modules.filter(function (m) { return m.name === 'module-faq'; })[0];

  assert.strictEqual(comparer.placeIn(faq, null).where, 'FAQ · Accordion');
});

var HERO_ONLY_PAGE = '<html lang="en"><body><main>' +
  '<section class="banner hero-banner" id="item-9001">' +
  '<h1>Space-saving lifts for modern buildings</h1>' +
  '<p class="intro">A compact machine-room-less elevator built for tight shafts.</p>' +
  '</section>' +
  '</main></body></html>';

test('93. the body ledger names the canonical component on a live page too', function () {
  var led = ledgerOf('A compact machine-room-less elevator built for tight shafts.', HERO_ONLY_PAGE, 'new-page');

  assert.strictEqual(led[0].status, 'found');
  assert.strictEqual(led[0].in, 'Hero banner · HeroBanner');
});

// ─── Picking which brief matches a pasted page ───────────────────────────
// Compare has always assumed one brief matches one page. pickBrief ranks
// several candidates against one page: a declared URL Path or market is a
// near-certain pick; with no declared match, or more than one, content
// coverage decides — and a close call is reported as ambiguous rather than
// silently resolved, the same shape filler.js's find() already uses.

var UNRELATED_BRIEF = [
  'Meta Title: Something Else Entirely | KONE',
  'Meta Description: Nothing to do with the safety page.',
  'Meta Keywords: unrelated',
  'URL Path: https://www.kone.in/blog/something-else',
  'A Completely Different Topic[1.1]',
  'This paragraph has nothing in common with the safety page at all, not one sentence.'
].join('\n');

test('94. a declared URL Path that matches the page is picked outright, even with an unrelated candidate present', function () {
  var picked = comparer.pickBrief([
    { id: 'safety', label: 'Safety brief', text: BRIEF, workTypeId: 'new-page' },
    { id: 'other', label: 'Unrelated brief', text: UNRELATED_BRIEF, workTypeId: 'new-page' }
  ], CLEAN);

  assert.strictEqual(picked.how, 'declared-url');
  assert.strictEqual(picked.picked.id, 'safety');
  assert.ok(/URL Path/.test(picked.reason), picked.reason);
});

var SPAIN_PAGE = '<html><head><link rel="canonical" href="https://www.kone.es/pagina-de-ejemplo"></head>' +
  '<body><main><h1>Hola</h1></main></body></html>';
var SPAIN_BRIEF = [
  'Level 2\tSPAIN',
  'H1 header\tEnglish\tSPAIN\tITALY\tPORTUGAL',
  'H1\tHello\tHola\tCiao\tOla'
].join('\n');

test('95. a localization brief\'s declared market resolves to a domain that matches the page\'s host', function () {
  var picked = comparer.pickBrief([
    { id: 'es', label: 'Spain brief', text: SPAIN_BRIEF, workTypeId: 'localization' }
  ], SPAIN_PAGE);

  assert.strictEqual(picked.how, 'declared-url');
  assert.strictEqual(picked.candidates[0].declared.kind, 'market');
  assert.strictEqual(picked.candidates[0].declared.domain, 'kone.es');
});

test('96. two candidates both declaring a URL that matches the page fall back to content coverage', function () {
  var sameUrlOtherContent = [
    'Meta Title: Different Title, Same Path | KONE',
    'URL Path: https://www.kone.in/blog/lift-safety-features',
    'A Heading That Is Not On The Page[1.1]',
    'None of this paragraph appears anywhere on the clean safety-features fixture page at all.'
  ].join('\n');

  var picked = comparer.pickBrief([
    { id: 'safety', label: 'Safety brief', text: BRIEF, workTypeId: 'new-page' },
    { id: 'decoy', label: 'Same-path decoy', text: sameUrlOtherContent, workTypeId: 'new-page' }
  ], CLEAN);

  assert.strictEqual(picked.how, 'coverage', 'both declare the same URL, so a declared match can\'t decide it: ' + JSON.stringify(picked));
  assert.strictEqual(picked.picked.id, 'safety');
});

var NEW_PAGE_MATCH = [
  'Safety Features[1.1]',
  'Emergency braking systems automatically activate if the elevator exceeds its designated speed or detects an abnormal condition.'
].join('\n');
var NEW_PAGE_MISS = [
  'Totally Different Heading[1.1]',
  'This paragraph is nowhere close to anything on the page and never will be found there at all, not even close.'
].join('\n');
var NO_CANONICAL_PAGE =
  '<html><body><main><h1>Safety Features</h1><p>Emergency braking systems automatically activate if the ' +
  'elevator exceeds its designated speed or detects an abnormal condition.</p></main></body></html>';

test('97. no candidate declares a URL or market — picked by content coverage alone', function () {
  var picked = comparer.pickBrief([
    { id: 'good', label: 'Matching brief', text: NEW_PAGE_MATCH, workTypeId: 'new-page' },
    { id: 'bad', label: 'Unrelated brief', text: NEW_PAGE_MISS, workTypeId: 'new-page' }
  ], NO_CANONICAL_PAGE);

  assert.strictEqual(picked.how, 'coverage');
  assert.strictEqual(picked.picked.id, 'good');
  assert.strictEqual(picked.candidates.filter(function (c) { return c.id === 'good'; })[0].coverage, 1);
});

test('98. coverage scores with no clear winner report ambiguous, every candidate\'s score visible', function () {
  var picked = comparer.pickBrief([
    { id: 'a', label: 'Brief A', text: NEW_PAGE_MISS, workTypeId: 'new-page' },
    { id: 'b', label: 'Brief B', text: NEW_PAGE_MISS, workTypeId: 'new-page' }
  ], NO_CANONICAL_PAGE);

  assert.strictEqual(picked.how, 'ambiguous');
  assert.strictEqual(picked.picked, null);
  assert.strictEqual(picked.candidates.length, 2);
});

test('99. no candidates given returns how: none', function () {
  var picked = comparer.pickBrief([], CLEAN);

  assert.strictEqual(picked.how, 'none');
  assert.strictEqual(picked.picked, null);
  assert.deepStrictEqual(picked.candidates, []);
});

test('100. a candidate brief compare.js can\'t even read scores 0 and never wins over a real candidate', function () {
  var unreadable = 'nothing usable in here at all, no labels, no structure';
  var picked = comparer.pickBrief([
    { id: 'good', label: 'Matching brief', text: NEW_PAGE_MATCH, workTypeId: 'new-page' },
    { id: 'empty', label: 'Unreadable brief', text: unreadable, workTypeId: 'new-page' }
  ], NO_CANONICAL_PAGE);

  assert.strictEqual(picked.how, 'coverage');
  assert.strictEqual(picked.picked.id, 'good');
  assert.strictEqual(picked.candidates.filter(function (c) { return c.id === 'empty'; })[0].coverage, 0);
});

test('101. a candidate whose work type Compare does not support scores 0, same as an unreadable one', function () {
  var picked = comparer.pickBrief([
    { id: 'good', label: 'Matching brief', text: NEW_PAGE_MATCH, workTypeId: 'new-page' },
    { id: 'redirect', label: 'Redirect brief', text: 'https://a.example/\thttps://b.example/', workTypeId: 'redirect' }
  ], NO_CANONICAL_PAGE);

  assert.strictEqual(picked.how, 'coverage');
  assert.strictEqual(picked.picked.id, 'good');
  assert.strictEqual(picked.candidates.filter(function (c) { return c.id === 'redirect'; })[0].coverage, 0);
});

// ─── Reading a markets-by-field localization sheet ───────────────────────
// Every localization brief so far was rows = fields, columns = markets. A
// real KONE sheet is the transpose — rows = markets, columns = fields —
// and used to read as "unreadable": every row's cells[0] is a country
// name, never a recognised field label, so expect.sections/body stayed
// empty. Bulgaria's row here is a genuine, correct translation, verified
// against the real live page it names.

var TRANSLATIONS = [
  'Country\tLanguages\tkone.com section header translated\tOption 1 text translated\tOption 2 text translated',
  'Bulgaria\tBulgarian\tДостъп до данни съгласно EU Data Act\tАко желаете да поискате достъп до данните си съгласно Регламента на ЕС за данните, можете да го направите.\tМоже да подадете искане чрез нашия портал за контакт.',
  'Croatia\tCroatian\tPristup podacima prema EU Data Actu\tAko želite zatražiti pristup svojim podacima, možete to učiniti.\tZahtjev možete podnijeti putem našeg kontakt portala.',
  'Germany\tGerman\tDatenzugriff gemäß EU-Datengesetz\tWenn Sie Zugang zu Ihren Daten beantragen möchten, können Sie dies tun.\tSie können eine Anfrage über unser Kontaktportal stellen.'
].join('\n');

test('102. a Translations-shaped brief is readable, not "unreadable"', function () {
  var expect = comparer.readBrief(TRANSLATIONS, 'localization', config['work-types']);

  assert.strictEqual(expect.mode, 'markets-by-field');
  assert.ok(expect.sections.length >= 3 && expect.body.length >= 3, JSON.stringify(expect));
});

test('103. each market row is scoped to that market, not tab-joined into one blob', function () {
  var expect = comparer.readBrief(TRANSLATIONS, 'localization', config['work-types']);
  var bg = expect.sections.filter(function (w) { return w.section === 'Bulgaria'; })[0];

  assert.strictEqual(bg.text, 'Достъп до данни съгласно EU Data Act');
  var bgBody = expect.body.filter(function (w) { return w.section === 'Bulgaria'; });
  assert.strictEqual(bgBody.length, 2, 'two option paragraphs, not one blob: ' + JSON.stringify(bgBody));
  assert.ok(bgBody.every(function (w) { return w.text.indexOf('Bulgaria') === -1; }),
    'the market identity column must never leak into the body text: ' + JSON.stringify(bgBody));
});

test('104. a page carrying the Bulgarian translation verbatim reports it found', function () {
  var page = '<html><body><main><h2>Достъп до данни съгласно EU Data Act</h2>' +
    '<p>Ако желаете да поискате достъп до данните си съгласно Регламента на ЕС за данните, можете да го направите.</p>' +
    '<p>Може да подадете искане чрез нашия портал за контакт.</p></main></body></html>';
  var r = comparer.compare(TRANSLATIONS, page, { workTypeId: 'localization' });

  assert.strictEqual(r.unreadable, false);
  var bgBreaks = cat(r, 'body').filter(function (d) {
    return d.severity === 'break' && /поискате|подадете искане/.test(d.expected || d.note || '');
  });
  assert.strictEqual(bgBreaks.length, 0, 'Bulgaria\'s own copy must not be reported missing: ' + textOf(cat(r, 'body')));
});

test('105. stray front matter above the real header is not read as the header, or as a data row', function () {
  var withFrontMatter = [
    '46\t\t\tOption 1 text in English\tOption 2 text in English\tconfirm',
    'EU Country\tEnglish\tEU Data Act data access\tIf you wish to request access, contact us at eudataact@kone.com.'
  ].join('\n') + '\n' + TRANSLATIONS;

  var shape = Brief.detectOrientation(Brief.splitRows(withFrontMatter), config['work-types']);
  assert.strictEqual(shape.orientation, 'markets-by-field', shape.reason);

  var expect = comparer.readBrief(withFrontMatter, 'localization', config['work-types']);
  var sections = expect.sections.map(function (w) { return w.section; });
  assert.ok(sections.indexOf('46') === -1 && sections.indexOf('EU Country') === -1,
    'the front-matter rows must never be read as markets: ' + JSON.stringify(sections));
  assert.ok(sections.indexOf('Bulgaria') !== -1);
});

// ─── A row two-thirds present must not read as fully missing ────────────
// The exact shape found on the real Bulgaria row before it was fixed by
// Item 3: sentence-descent finds some fragments genuinely on the page and
// some not, but the row's status used to be 'found' only if every fragment
// matched — anything less read identically to zero found.

test('106. a row with some sentences found and some absent is "partial", not "missing"', function () {
  var brief = 'Row identity text that never appears on the page at all whatsoever, not once. ' +
    'Genuine sentence that really is live on the page right now, word for word.';
  var page = '<html><body><main><p>Genuine sentence that really is live on the page right now, word for word.</p></main></body></html>';

  var led = ledgerOf(brief, page, 'new-page');
  assert.strictEqual(led[0].status, 'partial', JSON.stringify(led));
  assert.strictEqual(led[0].partsTotal, 2);
  assert.strictEqual(led[0].partsFound, 1);
});

test('107. a partial row reports only the genuinely absent fragment as a break, not the whole row', function () {
  var brief = 'Row identity text that never appears on the page at all whatsoever, not once. ' +
    'Genuine sentence that really is live on the page right now, word for word.';
  var page = '<html><body><main><p>Genuine sentence that really is live on the page right now, word for word.</p></main></body></html>';

  var r = comparer.compare(brief, page, { workTypeId: 'new-page' });
  var breaks = cat(r, 'body');
  assert.strictEqual(breaks.length, 1, 'only the absent fragment is a break: ' + textOf(breaks));
  assert.ok(/Row identity text/.test(breaks[0].expected), 'the reported fragment is the missing one, not the found one');
});

test('108. a row with three absent fragments still counts once against coverage, not three times', function () {
  var brief = 'Row prefix that pollutes every sentence in this cell. ' +
    'None of this text appears anywhere on the page at all. ' +
    'Not one single fragment of this sentence is present either.';
  var page = '<html><body><main><p>Unrelated content that shares nothing with the brief.</p></main></body></html>';

  var r = comparer.compare(brief, page, { workTypeId: 'new-page' });
  assert.strictEqual(r.coverage.total, r.coverage.found + r.coverage.missing,
    'coverage invariant must hold: ' + JSON.stringify(r.coverage));
  assert.strictEqual(r.coverage.missing, 1, 'one brief row is one missing unit, however many sentences it splits into: ' + JSON.stringify(r.coverage));
});

// ─── Brief front matter ──────────────────────────────────────────────────
// A real kone.com.au blog brief: tab-separated rows, a label wrapped across
// two lines by the paste, and bullet rows carrying four keywords and three
// internal links. Every one of them used to fall through the body catch-all
// and report as missing page copy, while all five metadata fields read "not
// defined in the brief" on a page that matched the brief exactly.

var BLOG_BRIEF = [
  'Please publish blog under Modernisation tab: https://www.kone.com.au/blogs/',
  '',
  'Blog Topic /Title\tHow Long Do Elevators Last? Lifespan, Signs of Ageing and When to Modernise',
  'Cover Image',
  'Image Link',
  'Page Title/',
  'Title Tag \tHow Long Do Elevators Last? Lifespan and Signs of Ageing',
  'Meta Description/',
  'Meta Tag\tHow long do elevators last? Usually 15 to 25 years. Here are the signs your lift is ageing.',
  'Keywords\t\u25CF\thow long do elevators last',
  '\u25CF\thow long do lifts last',
  '\u25CF\televator lifespan',
  'Internal Links\t\u25CF\thttps://www.kone.com.au/existing-buildings/elevator-modernisation/',
  '\u25CF\thttps://www.kone.com.au/blogs/time-to-modernise-your-elevator.aspx',
  '',
  'How Long Do Elevators Last? Lifespan, Signs of Ageing and When to Modernise',
  'Most lifts are designed for somewhere between 15 and 25 years of service, which is the short answer.'
].join('\n');

var BLOG_PAGE = '<html lang="en"><head>' +
  '<title>How Long Do Elevators Last? Lifespan and Signs of Ageing - KONE Australia</title>' +
  '<meta property="og:title" content="How Long Do Elevators Last? Lifespan and Signs of Ageing ">' +
  '<meta name="description" content="How long do elevators last? Usually 15 to 25 years. Here are the signs your lift is ageing. ">' +
  '<meta name="keywords" content="how long do elevators last,how long do lifts last,elevator lifespan">' +
  '</head><body><main>' +
  '<h1>How Long Do Elevators Last? Lifespan, Signs of Ageing and When to Modernise</h1>' +
  '<p>Most lifts are designed for somewhere between 15 and 25 years of service, which is the short answer.</p>' +
  '<p>See <a href="https://www.kone.com.au/existing-buildings/elevator-modernisation/">KONE elevator modernisation</a> ' +
  'and <a href="/blogs/time-to-modernise-your-elevator.aspx">whether it is time to modernise your lift</a>.</p>' +
  '</main></body></html>';

test('109. tab-separated front-matter labels populate the metadata the brief actually defines', function () {
  var expect = comparer.readBrief(BLOG_BRIEF, 'new-page', config['work-types']);
  assert.strictEqual(expect.metadata.title, 'How Long Do Elevators Last? Lifespan and Signs of Ageing',
    'Page Title/Title Tag is the meta title: ' + JSON.stringify(expect.metadata));
  assert.ok(/^How long do elevators last\? Usually 15 to 25 years/.test(expect.metadata.description),
    'Meta Description/Meta Tag is the description: ' + JSON.stringify(expect.metadata));
});

test('110. a label wrapped across two lines by the paste is rejoined, not lost', function () {
  // "Page Title/" sits alone on its row and "Title Tag" carries the value on
  // the next — which is how a spreadsheet cell arrives once it has wrapped.
  var expect = comparer.readBrief(BLOG_BRIEF, 'new-page', config['work-types']);
  assert.ok(expect.metadata.title, 'the wrapped label must still resolve to a field');
});

test('111. bullet rows attach to the label above them, not to the body copy', function () {
  var expect = comparer.readBrief(BLOG_BRIEF, 'new-page', config['work-types']);
  assert.strictEqual(expect.metadata.keywords,
    'how long do elevators last, how long do lifts last, elevator lifespan',
    'four keyword bullets are one keywords value: ' + JSON.stringify(expect.metadata.keywords));
  assert.strictEqual(expect.links.length, 2, 'each internal-link bullet is its own link: ' + textOf(expect.links));
});

test('112. no front-matter row ever reaches the body expectations', function () {
  var expect = comparer.readBrief(BLOG_BRIEF, 'new-page', config['work-types']);
  var leaked = expect.body.filter(function (w) {
    return /Blog Topic|Title Tag|Meta Tag|Internal Links|Keywords|Please publish/i.test(w.text);
  });
  assert.strictEqual(leaked.length, 0, 'front matter must not be read as page copy: ' + textOf(leaked));
});

test('113. Blog Topic/Title is the H1 the page must carry, not the meta title', function () {
  var expect = comparer.readBrief(BLOG_BRIEF, 'new-page', config['work-types']);
  assert.strictEqual(expect.sections.length, 1, 'the topic is a heading expectation: ' + textOf(expect.sections));
  assert.ok(/When to Modernise$/.test(expect.sections[0].text),
    'the topic keeps its own wording, which differs from the meta title: ' + expect.sections[0].text);
  assert.notStrictEqual(expect.metadata.title, expect.sections[0].text);
});

test('114. a prose line carrying a colon is not eaten as a declaration', function () {
  var brief = 'In this article: how long lifts last, how they age, and when modernisation is the answer here.\n' +
    'A second paragraph of real copy that is long enough to count as a body expectation on its own.';
  var expect = comparer.readBrief(brief, 'new-page', config['work-types']);
  assert.strictEqual(expect.body.length, 2, 'both prose lines are body copy: ' + textOf(expect.body));
});

test('115. a label the vocabulary does not know is reported, never silently dropped', function () {
  var r = comparer.compare(BLOG_BRIEF, BLOG_PAGE, { workTypeId: 'new-page' });
  var expect = comparer.readBrief(BLOG_BRIEF, 'new-page', config['work-types']);
  assert.ok(expect.frontMatter.length >= 1, 'the instruction row is kept: ' + textOf(expect.frontMatter));
  var meta = r.categories.filter(function (c) { return c.id === 'metadata'; })[0];
  assert.ok(/Please publish blog under Modernisation tab/.test(meta.note || ''),
    'the unread label is named on the metadata block: ' + meta.note);
});

test('116. the real blog brief compares clean against the page built from it', function () {
  var r = comparer.compare(BLOG_BRIEF, BLOG_PAGE, { workTypeId: 'new-page' });
  assert.strictEqual(cat(r, 'metadata').length, 0, 'metadata: ' + textOf(cat(r, 'metadata')));
  assert.strictEqual(cat(r, 'structure').length, 0, 'structure: ' + textOf(cat(r, 'structure')));
  assert.strictEqual(cat(r, 'body').length, 0, 'body: ' + textOf(cat(r, 'body')));
  assert.strictEqual(cat(r, 'links').length, 0, 'links: ' + textOf(cat(r, 'links')));
});

test('117. the colon-form front matter of the original labelled brief is unchanged', function () {
  var expect = comparer.readBrief(BRIEF, 'new-page', config['work-types']);
  assert.strictEqual(expect.metadata.title, 'Lift Safety Features | KONE India');
  assert.strictEqual(expect.metadata.canonical, 'https://www.kone.in/blog/lift-safety-features');
  assert.strictEqual(expect.metadata.keywords, 'elevator safety, high rise lifts');
});

// ─── Sentence boundaries, keyword lists and href-only links ──────────────

test('118. a URL is not four sentences', function () {
  var brief = 'Internal Links: https://www.kone.com.au/blogs/time-to-modernise-your-elevator.aspx and one more.';
  var page = '<html><body><main><p>Nothing related at all.</p></main></body></html>';
  var r = comparer.compare(brief, page, { workTypeId: 'new-page' });
  var breaks = cat(r, 'body');
  var torn = breaks.filter(function (d) { return /^(https:\/\/www\.|kone\.|com\.|au\/)/.test(d.expected); });
  assert.strictEqual(torn.length, 0, 'a URL must never be split at its dots: ' + textOf(breaks));
});

test('119. ordinary prose still splits into sentences', function () {
  var brief = 'This first sentence is genuinely on the page word for word. ' +
    'This second sentence is nowhere on the page at all, not once.';
  var page = '<html><body><main><p>This first sentence is genuinely on the page word for word.</p></main></body></html>';
  var led = ledgerOf(brief, page, 'new-page');
  assert.strictEqual(led[0].status, 'partial', 'one of the two sentences is present: ' + textOf(led));
});

test('120. keywords match whatever separator each side uses', function () {
  var brief = 'Meta Keywords: lift safety, high rise lifts, elevator maintenance';
  var page = '<html><head><title>t</title><meta name="keywords" content="elevator maintenance,lift safety,high rise lifts">' +
    '</head><body><main><h1>Lift safety</h1><p>Body copy that is long enough to be read as an expectation here.</p></main></body></html>';
  assert.strictEqual(cat(comparer.compare(brief, page, { workTypeId: 'new-page' }), 'metadata').length, 0,
    'separator and order are not defects');
});

test('121. a keyword the page is actually missing is still a break', function () {
  var brief = 'Meta Keywords: lift safety, high rise lifts, elevator maintenance';
  var page = '<html><head><title>t</title><meta name="keywords" content="lift safety,high rise lifts">' +
    '</head><body><main><h1>Lift safety</h1><p>Body copy that is long enough to be read as an expectation here.</p></main></body></html>';
  var devs = cat(comparer.compare(brief, page, { workTypeId: 'new-page' }), 'metadata');
  assert.strictEqual(devs.length, 1, 'a genuinely absent keyword is reported: ' + textOf(devs));
});

test('122. a brief declaring a bare URL matches the anchor that points there', function () {
  var r = comparer.compare(BLOG_BRIEF, BLOG_PAGE, { workTypeId: 'new-page' });
  assert.strictEqual(cat(r, 'links').length, 0,
    'both internal links are on the page under their own anchor text: ' + textOf(cat(r, 'links')));
});

test('123. the links block carries a ledger of every link the brief asked for', function () {
  var r = comparer.compare(BLOG_BRIEF, BLOG_PAGE, { workTypeId: 'new-page' });
  var led = r.categories.filter(function (c) { return c.id === 'links'; })[0].ledger;
  assert.strictEqual(led.length, 2, 'one entry per declared link: ' + textOf(led));
  assert.ok(led.every(function (e) { return e.status === 'found'; }), textOf(led));
  assert.ok(/KONE elevator modernisation/.test(led[0].where),
    'the ledger names the anchor the link was found under: ' + led[0].where);
});

test('124. a declared link the page does not carry is in the ledger as a miss', function () {
  // The extra bullet belongs inside the Internal Links block: appended
  // after the copy it would be page copy, not a declared link.
  var brief = BLOG_BRIEF.replace(
    '\u25CF\thttps://www.kone.com.au/blogs/time-to-modernise-your-elevator.aspx',
    '\u25CF\thttps://www.kone.com.au/blogs/time-to-modernise-your-elevator.aspx\n\u25CF\thttps://www.kone.com.au/blogs/nowhere-at-all.aspx');
  var r = comparer.compare(brief, BLOG_PAGE, { workTypeId: 'new-page' });
  var led = r.categories.filter(function (c) { return c.id === 'links'; })[0].ledger;
  var miss = led.filter(function (e) { return e.status === 'missing'; });
  assert.strictEqual(miss.length, 1, 'the absent link is in the ledger: ' + textOf(led));
  assert.ok(/nowhere-at-all/.test(miss[0].text), textOf(miss));
  assert.strictEqual(cat(r, 'links').length, 1, 'and it is still a deviation: ' + textOf(cat(r, 'links')));
});

// ─── Brief from a built page ─────────────────────────────────────────────
// The inverse of readBrief, and the round trip is the real test: generate a
// brief from a page, compare it back against that same page, and nothing the
// generator wrote should fail to match. Deviations the comparer finds in the
// page itself (a missing H1, a field published empty, a CME link) are not the
// generator's business and are excluded by fromBrief.

var SI_HTML = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'kone-si-monospace-100dx.html'), 'utf8');

function fromBriefDeviations(result) {
  var out = [];
  result.categories.forEach(function (c) {
    c.deviations.forEach(function (d) { if (d.fromBrief) out.push(c.id + ': ' + d.note); });
  });
  return out;
}

test('125. a brief generated from a page compares clean against that same page', function () {
  var drafted = comparer.briefFrom(SI_HTML);
  var r = comparer.compare(drafted.text, SI_HTML, { workTypeId: 'new-page' });
  var failures = fromBriefDeviations(r);
  assert.strictEqual(failures.length, 0, 'the round trip must close: ' + JSON.stringify(failures));
  assert.ok(r.coverage.complete, 'and every generated expectation must be found: ' + JSON.stringify(r.coverage));
});

test('126. the round trip closes on a live page with no head and no metadata too', function () {
  var drafted = comparer.briefFrom(FAQ_PAGE);
  var r = comparer.compare(drafted.text, FAQ_PAGE, { workTypeId: 'new-page' });
  assert.strictEqual(fromBriefDeviations(r).length, 0, JSON.stringify(fromBriefDeviations(r)));
});

test('127. a field the page does not carry produces no row at all', function () {
  // An empty row would read as "the brief asked for nothing here", which is a
  // different claim from "the page defines nothing here".
  var drafted = comparer.briefFrom(FAQ_PAGE);
  assert.strictEqual(drafted.notes.fields.length, 0, textOf(drafted.notes.fields));
  assert.ok(!/Meta Keywords/.test(drafted.text), 'no empty Keywords row: ' + drafted.text.slice(0, 200));
});

test('128. a heading nobody can see never reaches the brief', function () {
  var drafted = comparer.briefFrom(SI_HTML);
  assert.ok(drafted.notes.hiddenHeadings > 0, 'this fixture has hidden headings to skip');
  var windowTitle = comparer.readPage(SI_HTML).pageName;
  assert.ok(drafted.text.indexOf(windowTitle + '[') === -1,
    'the display:none H2s carrying the window title must not be briefed');
});

test('129. only links on the page\'s own host are briefed, and never a CME link', function () {
  var drafted = comparer.briefFrom(SI_HTML);
  assert.ok(drafted.text.indexOf('/ui/editor/item') === -1,
    'a link into the CMS editor is a defect on this page, not something to brief');
  assert.ok(drafted.text.indexOf('facebook.com') === -1, 'off-host links are chrome');
});

test('130. an emitted asset name resolves to the same identity as the page\'s own src', function () {
  // The brief names an asset the way a person writes it; the page carries a
  // delivery URL. Both have to land on one identity or images never match.
  var page = comparer.readPage(SI_HTML);
  var drafted = comparer.briefFrom(SI_HTML);
  var named = /AEM Assets - (.+)/.exec(drafted.text);
  assert.ok(named, 'the fixture has assets to name');
  assert.strictEqual(comparer.assetIdentity(named[1]), comparer.assetIdentity(page.images[0].src));
});

test('131. section markers nest h3 under the h1 or h2 above them', function () {
  var html = '<html><head><title>t</title></head><body><main>' +
    '<h1>Top</h1><p>One</p><h3>Under top</h3><h2>Second</h2><h3>Under second</h3>' +
    '</main></body></html>';
  var text = comparer.briefFrom(html).text;
  assert.ok(/Top\[1\.1\]/.test(text), text);
  assert.ok(/Under top\[1\.2\]/.test(text), text);
  assert.ok(/Second\[2\.1\]/.test(text), text);
  assert.ok(/Under second\[2\.2\]/.test(text), text);
});

test('132. copy comes back in the order the page renders it', function () {
  var html = '<html><head><title>t</title></head><body><main>' +
    '<h1>First heading here</h1><p>First paragraph of the page copy.</p>' +
    '<h2>Second heading here</h2><p>Second paragraph of the page copy.</p>' +
    '</main></body></html>';
  var lines = comparer.briefFrom(html).text.split('\n').filter(Boolean);
  var order = lines.filter(function (l) { return !/\t/.test(l); });
  assert.deepStrictEqual(order, [
    'First heading here[1.1]', 'First paragraph of the page copy.',
    'Second heading here[2.1]', 'Second paragraph of the page copy.'
  ], JSON.stringify(order));
});

// ─── The shared extraction fixes the generator exposed ───────────────────

test('133. an asset whose filename is percent-encoded still matches its own name', function () {
  // "Graphic 1" resolved to graphic1 while the page's "Graphic%201.jpg"
  // resolved to graphic201, so the two never matched on any AEM page.
  assert.strictEqual(
    comparer.assetIdentity('https://assets.kone.com/x/as/Graphic%201.jpg?smartcrop=3x2&width=453'),
    comparer.assetIdentity('Graphic 1'));
});

test('134. a Scene7 rendition preset is delivery, not identity', function () {
  assert.strictEqual(
    comparer.assetIdentity('https://s7g10.scene7.com/is/image/kone/Monospace100_img_3-1:669x475'),
    comparer.assetIdentity('Monospace100_img_3-1'));
});

test('135. the registered mark matches whether written or entity-encoded', function () {
  assert.strictEqual(comparer.normalise('KONE MonoSpace&reg; 100 DX'), 'KONE MonoSpace\u00AE 100 DX');
  assert.strictEqual(comparer.normalise('caf&#xe9;'), 'caf\u00e9');
});

test('136. page.paragraphs reads body copy in place, with its offset', function () {
  var page = comparer.readPage(SI_HTML);
  assert.ok(page.paragraphs.length > 0, 'the fixture has copy');
  page.paragraphs.forEach(function (p) {
    assert.ok(p.text, 'no empty paragraphs');
    assert.ok(typeof p.at === 'number', 'each carries its offset');
  });
  var offsets = page.paragraphs.map(function (p) { return p.at; });
  assert.deepStrictEqual(offsets.slice().sort(function (a, b) { return a - b; }), offsets,
    'in document order');
});

// ─── FORM ASSEMBLY ID ──────────────────────────────────────────────────

var DIGITALDATA_SCRIPT =
  '<script>\n' +
  '    var digitalData = {\n' +
  '        page : {\n' +
  '            pageInfo : {\n' +
  '  "FormAssemblyId": "758",\n' +
  '  "pageID": "17685",\n' +
  '  "pageType": "Generic Page",\n' +
  '  "windowTitle": "Contacte con nosotros- KONE España",\n' +
  '  "indexOptions": "INDEX",\n' +
  '  "followLinksOptions": "FOLLOW"\n' +
  '}\n' +
  '            }\n' +
  '    };\n' +
  '</script>';

function pageWith(canonical, script) {
  return '<!DOCTYPE html><html><head><title>Contact</title>' +
    '<link rel="canonical" href="' + canonical + '">' +
    (script || '') + '</head><body><main><h1>Contact</h1><p>Contact us.</p></main></body></html>';
}

test('137. digitalDataIn reads the real FormAssemblyId out of the script, verbatim', function () {
  var page = comparer.readPage(pageWith('https://www.kone.es/contacto/', DIGITALDATA_SCRIPT));
  assert.deepStrictEqual(page.digitalData, {
    formAssemblyId: '758', pageID: '17685', pageType: 'Generic Page',
    indexOptions: 'INDEX', followLinksOptions: 'FOLLOW'
  });
});

test('137b. a digitalData script with no FormAssemblyId is still read, its id null', function () {
  var script = '<script>var digitalData = { page: { pageInfo: { "indexOptions": "NOINDEX" } } };</script>';
  var page = comparer.readPage(pageWith('https://www.kone.es/contacto/', script));
  assert.strictEqual(page.digitalData.formAssemblyId, null);
  assert.strictEqual(page.digitalData.indexOptions, 'NOINDEX');
});

test('137c. a link into the CME is caught in both real URL shapes, new UI and old', function () {
  ['https://web-cms.kone.com/ui/editor/page?activeItem=tcm:117-17589-64&item=tcm:117-17589-64&tab=general.constraints',
   'https://web-cms.kone.com/WebUI/item.aspx?tcm=64#id=tcm:117-17589-64'].forEach(function (cme) {
    var html = page({ main: CLEAN_MAIN + '<p><a href="' + cme + '">the brochure</a></p>' });
    var r = comparer.compare(BRIEF, html, { workTypeId: 'new-page' });
    assert.ok(/CMS editor/.test(textOf(cat(r, 'links'))), 'missed ' + cme);
  });
});

test('138. digitalDataIn returns null on a page with no digitalData script at all', function () {
  var page = comparer.readPage(pageWith('https://www.kone.es/contacto/'));
  assert.strictEqual(page.digitalData, null);
});

test('139. formIdFinding matches a brief\'s declared Market against the page\'s real id', function () {
  var brief = 'Market: Spain\nMeta Title: Contacto\n';
  var expect = comparer.readBrief(brief, 'new-page');
  var page = comparer.readPage(pageWith('https://www.kone.es/contacto/', DIGITALDATA_SCRIPT));
  var f = comparer.formIdFinding(expect, page);
  assert.strictEqual(f.checked, true);
  assert.strictEqual(f.severity, null, 'Spain expects 758 and the page carries 758 — a clean match');
  assert.strictEqual(f.country, 'Spain');
  // "No deviations" alone was never enough — the found id and the country it
  // was checked against must be on screen even when the match is clean.
  assert.deepStrictEqual(f.row,
    { field: 'Form Assembly ID', source: 'Spain', expected: '758', found: '758', state: 'matches', soft: false,
      basis: 'expected' });
});

test('140. formIdFinding reports a mismatch when the brief\'s market expects a different id', function () {
  var brief = 'Market: Germany\nMeta Title: Contact\n';
  var expect = comparer.readBrief(brief, 'new-page');
  var page = comparer.readPage(pageWith('https://www.kone.de/kontakt/', DIGITALDATA_SCRIPT));
  var f = comparer.formIdFinding(expect, page);
  assert.strictEqual(f.checked, true);
  assert.strictEqual(f.severity, 'break');
  assert.strictEqual(f.expected, '924');
  assert.strictEqual(f.found, '758');
});

test('141. formIdFinding resolves the country from the page\'s own domain when no brief is present', function () {
  var page = comparer.readPage(pageWith('https://www.kone.it/contatti/',
    DIGITALDATA_SCRIPT.replace('"758"', '"733"')));
  var f = comparer.formIdFinding(null, page);
  assert.strictEqual(f.checked, true);
  assert.strictEqual(f.severity, null, 'Italy expects 733 and the page carries 733');
});

test('142. a shared domain (kone.be) is disambiguated by the first path segment', function () {
  var frPage = comparer.readPage(pageWith('https://www.kone.be/fr/contact/',
    DIGITALDATA_SCRIPT.replace('"758"', '"754"')));
  var nlPage = comparer.readPage(pageWith('https://www.kone.be/nl/contact/',
    DIGITALDATA_SCRIPT.replace('"758"', '"753"')));
  assert.strictEqual(comparer.formIdFinding(null, frPage).severity, null, 'FR path expects 754');
  assert.strictEqual(comparer.formIdFinding(null, nlPage).severity, null, 'NL path expects 753');
});

test('143. a page with no form at all says "No forms found" — checked, not a failure (team rule, 2026-10-21)', function () {
  var page = comparer.readPage(pageWith('https://www.kone.es/contacto/'));
  var f = comparer.formIdFinding(null, page);
  assert.strictEqual(f.checked, true, 'checked — never a silent skip');
  assert.strictEqual(f.severity, null);
  assert.strictEqual(f.noForm, true);
  assert.strictEqual(f.note, 'No forms found on this page.');
  assert.strictEqual(f.found, null, 'null, not the string "none" — renderRows() renders a null found as "nothing on the page"');
  assert.strictEqual(f.row.state, 'no-form');
  assert.strictEqual(f.row.expected, '758');
  assert.strictEqual(f.row.found, null);
  // Named on the URL list as carrying a form, the same page is a fix.
  var named = comparer.formIdFinding(null, page, { expectedFormId: '758' });
  assert.strictEqual(named.severity, 'break');
  assert.strictEqual(named.row.state, 'missing');
  assert.ok(/expected on this URL, but no form was found/.test(named.note), named.note);
});

test('144. a page whose market cannot be determined is not checked, never a false pass', function () {
  var page = comparer.readPage(pageWith('https://www.example.com/contact/', DIGITALDATA_SCRIPT));
  var f = comparer.formIdFinding(null, page);
  assert.strictEqual(f.checked, false);
  assert.ok(f.note, 'says why, rather than staying quiet');
  assert.strictEqual(f.row.state, 'not-checked');
  assert.strictEqual(f.row.found, '758', 'the id the page carries is still shown — only the comparison is skipped');
  assert.strictEqual(f.row.expected, null);
});

test('144b. an ambiguous market with no page to disambiguate it is also not-checked, naming the base country', function () {
  var brief = 'Market: Switzerland\nMeta Title: Kontakt\n';
  var expect = comparer.readBrief(brief, 'new-page');
  var f = comparer.formIdFinding(expect, null);
  assert.strictEqual(f.checked, false);
  assert.strictEqual(f.row.state, 'not-checked');
  assert.strictEqual(f.row.source, 'Switzerland');
});

test('145. suggestFormId names the expected id for a resolvable market, with no page at all', function () {
  assert.deepStrictEqual(comparer.suggestFormId('Spain'), { market: 'Spain', formAssemblyId: '758' });
});

test('146. suggestFormId stays silent for an ambiguous market with no page to disambiguate it', function () {
  assert.strictEqual(comparer.suggestFormId('Switzerland'), null);
});

test('147. suggestFormId stays silent for a market with no configured id', function () {
  assert.strictEqual(comparer.suggestFormId('Australia'), null);
});

test('148. a page override wins over the country default', function () {
  var cfg = {
    'work-types': JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'work-types.json'), 'utf8')),
    'sites': {
      countries: { 'Spain': { domain: 'kone.es', formAssemblyId: '758' } },
      pageOverrides: [{ match: '/campania/finanziamento', formAssemblyId: '999', label: 'Spain financing campaign' }]
    }
  };
  var overriddenComparer = BriefCompare.create(cfg);
  var page = overriddenComparer.readPage(pageWith('https://www.kone.es/campania/finanziamento/',
    DIGITALDATA_SCRIPT.replace('"758"', '"999"')));
  var f = overriddenComparer.formIdFinding(null, page);
  assert.strictEqual(f.checked, true);
  assert.strictEqual(f.severity, null, 'the override (999), not the country default (758), is what this page is checked against');
  assert.strictEqual(f.row.expected, '999');
  assert.strictEqual(f.row.source, 'Spain financing campaign', 'the override\'s own label, not the bare country name');
});

test('148b. a preview host is checked as the market of its live site', function () {
  var page = comparer.readPage(pageWith('https://preview.kone.es/contacto/', DIGITALDATA_SCRIPT));
  var f = comparer.formIdFinding(null, page);
  assert.strictEqual(f.checked, true);
  assert.strictEqual(f.country, 'Spain');
  assert.strictEqual(f.severity, null);
});

test('148c. Compare\'s metadata rows are judged against the brief, the Form ID row against config', function () {
  var r = comparer.compare(BRIEF, CLEAN, { workTypeId: 'new-page' });
  var meta = r.categories.filter(function (c) { return c.id === 'metadata'; })[0];
  var form = r.categories.filter(function (c) { return c.id === 'formId'; })[0];
  meta.rows.forEach(function (row) { assert.strictEqual(row.basis, 'brief', row.field); });
  assert.strictEqual(form.rows[0].basis, 'expected');
});

test('149. compare() carries the Form Assembly ID as its own sixth category', function () {
  var brief = 'Market: Spain\nMeta Title: Contacto\nMeta Description: Contacte con KONE España.\n';
  var html = pageWith('https://www.kone.es/contacto/', DIGITALDATA_SCRIPT).replace('<title>Contact</title>',
    '<title>Contacto</title><meta name="description" content="Contacte con KONE España.">');
  var result = comparer.compare(brief, html, { workTypeId: 'new-page' });
  var formIdCat = result.categories.filter(function (c) { return c.id === 'formId'; })[0];
  assert.ok(formIdCat, 'the sixth category is present');
  assert.strictEqual(formIdCat.deviations.length, 0, 'Spain expects 758 and the page carries 758');
  // The whole point of this fix: a clean category still carries its row, so
  // renderCategory() shows what was found even when there is nothing to break.
  assert.strictEqual(formIdCat.rows.length, 1);
  assert.strictEqual(formIdCat.rows[0].state, 'matches');
  assert.strictEqual(formIdCat.rows[0].found, '758');
});

// ─── KONE US ON kone.com/en-us (AEM) ───────────────────────────────────────
// The real KONE US contact page, kone.com/en-us/contact.html, pasted by the
// team on 2026-10-27 and trimmed (see the fixture's header). Markets are read
// from the real config/sites.json.
var SITES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'sites.json'), 'utf8'));
var registry = BriefCompare.create({ 'work-types': config['work-types'], sites: SITES });
var US_CONTACT = fs.readFileSync(path.join(__dirname, 'fixtures', 'kone-com-en-us-contact.html'), 'utf8');
function marketAt(url, cmp) {
  var m = (cmp || registry).marketOf(null, { canonical: url });
  return m ? (m.ambiguous ? 'ambiguous ' + m.base : m.name) : null;
}

test('150. a market can live under a path on a shared domain: kone.com/en-us is KONE US, kone.com/global is no market', function () {
  assert.strictEqual(marketAt('https://www.kone.com/en-us.html'), 'United States', 'the home page, /en-us.html');
  assert.strictEqual(marketAt('https://www.kone.com/en-us/contact.html'), 'United States');
  assert.strictEqual(marketAt('https://preview.kone.com/en-us/contact.html'), 'United States', 'a preview host is the same market');
  assert.strictEqual(marketAt('https://www.kone.com/global/en.html'), null, 'the corporate site is not KONE US');
  assert.strictEqual(marketAt('https://www.kone.com/'), null);
  assert.strictEqual(marketAt('https://www.kone.com/en-usa/contact.html'), null, 'whole path segments only');
  assert.strictEqual(marketAt('https://www.kone.com/en-us/contact.html', comparer), 'United States', 'the in-code registry mirror agrees');
  assert.strictEqual(marketAt('https://www.kone.us/'), null, 'kone.us is retired');
  var f = registry.formIdFinding(null, registry.readPage(pageWith('https://www.kone.com/en-us/contact/', DIGITALDATA_SCRIPT.replace('"758"', '"1491"'))));
  assert.strictEqual(f.country, 'United States');
  assert.strictEqual(f.expected, '1488', 'a FormAssembly page on KONE US is still held to 1488');
});

test('151a. the country selector\'s markets (2026-12-11): UAE on kone.com/en-ae, four sites split by language, 18 more, Macao under Hong Kong', function () {
  // UAE moved to kone.com/en-ae; kone.ae pages are still UAE's, as kone.in's are India's.
  assert.strictEqual(marketAt('https://www.kone.com/en-ae/contact.html'), 'UAE');
  assert.strictEqual(marketAt('https://www.kone.ae/contact/'), 'UAE', 'the former domain still resolves');
  assert.strictEqual(marketAt('https://www.kone.com/en-us/contact.html'), 'United States', 'KONE US is untouched');
  // Split by language, each keeping the one entry's form id and names.
  assert.strictEqual(marketAt('https://www.kone.eg/en/contact/'), 'Egypt (EN)');
  assert.strictEqual(marketAt('https://www.kone.eg/ar/contact/'), 'Egypt (AR)');
  assert.strictEqual(marketAt('https://www.kone.co.id/id/kontak/'), 'Indonesia (ID)');
  assert.strictEqual(marketAt('https://www.kone.vn/vi/'), 'Vietnam (VI)');
  assert.strictEqual(marketAt('https://www.kone.co.th/th/'), 'Thailand (TH)');
  var sites = JSON.parse(fs.readFileSync(path.join(__dirname, '../config/sites.json'), 'utf8')).countries;
  ['Egypt (EN)', 'Egypt (AR)'].forEach(function (m) { assert.strictEqual(sites[m].formAssemblyId, '818', m); });
  // Hong Kong and Macao share kone.hk: the longer path wins.
  assert.strictEqual(marketAt('https://www.kone.hk/zh/macao/contact/'), 'Macao (ZH)');
  // Macao's English site moved to kone.com/en-mo (2026-12-14); the Chinese one is still on kone.hk.
  assert.strictEqual(marketAt('https://www.kone.com/en-mo/contact.html'), 'Macao (EN)');
  assert.strictEqual(marketAt('https://www.kone.com/en-us/contact.html'), 'United States', 'en-mo is a whole segment, beside en-us');
  assert.strictEqual(marketAt('https://www.kone.hk/en/contact/'), 'Hong Kong (EN)');
  // New markets resolve, and carry no form id or site name until the team gives them.
  assert.strictEqual(marketAt('https://www.kone.hu/'), 'Hungary');
  assert.strictEqual(marketAt('https://www.kone.mx/contacto/'), 'Mexico');
  assert.strictEqual(marketAt('https://www.kone.com.ro/en/'), 'Romania (EN)');
  // (Macao (EN) has had its site name, "Macao", since 2026-12-14: see qa.test.js 94a.)
  ['Hungary', 'Mexico', 'China (ZH)', 'Macao (ZH)', 'Ukraine'].forEach(function (m) {
    assert.ok(!sites[m].formAssemblyId && !sites[m].siteNames.length && !sites[m].siteNamesDraft.length, m);
  });
  var f = registry.formIdFinding(null, registry.readPage(pageWith('https://www.kone.hu/kapcsolat/', DIGITALDATA_SCRIPT)));
  assert.ok(!f.severity, 'a market with no form id is not form-checked');
});

test('151. shared language domains keep their rule: kone.be /fr and /nl, ambiguous without one; a multi-segment langPath matches, longest first', function () {
  assert.strictEqual(marketAt('https://www.kone.be/fr/contact/'), 'Belgium (FR)');
  assert.strictEqual(marketAt('https://www.kone.be/nl/contact/'), 'Belgium (NL)');
  assert.strictEqual(marketAt('https://www.kone.be/de/contact/'), 'ambiguous Belgium');
  assert.strictEqual(marketAt('https://www.kone.ae/contact/'), 'UAE');
  // Synthetic: kone.com's language selector lists /au/de and /be/nl paths.
  var cfg = { countries: {
    'Corporate test': { domain: 'kone.com', langPath: 'au' },
    'Austria (DE) test': { domain: 'kone.com', langPath: 'au/de' }
  } };
  var c = BriefCompare.create({ 'work-types': config['work-types'], sites: cfg });
  assert.strictEqual(marketAt('https://www.kone.com/au/de/kontakt.html', c), 'Austria (DE) test');
  assert.strictEqual(marketAt('https://www.kone.com/au/en.html', c), 'Corporate test');
  assert.strictEqual(marketAt('https://www.kone.com/global/en.html', c), null, 'different markets on one domain: no guess');
});

test('152. the real KONE US contact page: four AEM forms read by path, market, lead fields and topic — the header search form is not one', function () {
  var forms = registry.forms(US_CONTACT);
  assert.deepStrictEqual(forms.map(function (f) { return f.embed; }), ['aem-form', 'aem-form', 'aem-form', 'aem-form']);
  assert.deepStrictEqual(forms.map(function (f) { return f.formPath; }), [
    'sales-form-with-sfdc/sales-master', 'sales-form-with-sfdc/sales-form-master---mod-trb',
    'customer-service-master-variation/master', 'customer-service-master-variation-2/master']);
  assert.deepStrictEqual(forms.map(function (f) { return f.topic; }), [
    'Adding new equipment to an existing building', 'Upgrading or replacing equipment in an existing building',
    'Customer service › Maintenance services', 'Customer service › Content on this website']);
  var sales = forms[0];
  assert.deepStrictEqual([sales.provider, sales.formId, sales.idSource, sales.aemSite], ['AEM', 'sales-form-with-sfdc/sales-master', 'AEM form path', 'us/en']);
  assert.deepStrictEqual([sales.koneCountry, sales.businessType, sales.leadSource, sales.sourceIdentifier, sales.recordTypeId],
    ['USA', 'Modernization (FRB)', 'Web', 'AEM Web', '012200000000DYMAA2']);
  assert.deepStrictEqual([sales.errorRedirect, sales.captcha, sales.submit, sales.steps, sales.method, sales.formElementId],
    ['https://www.kone.com/en-us/500', true, true, 3, 'post', 'new_form']);
  assert.strictEqual(forms[1].businessType, 'Modernization (TRB)');
  assert.deepStrictEqual(forms.slice(2).map(function (f) { return [f.koneCountry, f.businessType, f.honeypot]; }),
    [[null, null, true], [null, null, false]], 'the customer-service forms carry no koneCountry');
  assert.deepStrictEqual(forms.map(function (f) { return f.emptyLegends; }), [1, 1, 2, 2]);
  assert.deepStrictEqual(forms.map(function (f) { return f.unlabelled; }), [[], [], [], []]);
});

test('153. AEM-only page: the Form Assembly ID row says AEM forms, 1488 not applicable — no fix, no "no digitalData"', function () {
  var f = registry.formIdFinding(null, registry.readPage(US_CONTACT));
  assert.strictEqual(f.severity, null);
  assert.strictEqual(f.row.state, 'aem');
  assert.strictEqual(f.row.stateLabel, 'FormAssembly 1488 not applicable');
  assert.ok(/^AEM forms \(4\): sales-form-with-sfdc\/sales-master, /.test(f.row.found), f.row.found);
  // A crawl list naming the form by path: present passes, absent is a fix.
  var page = registry.readPage(US_CONTACT);
  assert.strictEqual(registry.formIdFinding(null, page, { expectedFormId: 'customer-service-master-variation-2/master' }).severity, null);
  var miss = registry.formIdFinding(null, page, { expectedFormId: 'sales-form-with-sfdc9/sales-master' });
  assert.strictEqual(miss.severity, 'break');
  assert.ok(/AEM form sales-form-with-sfdc9\/sales-master was expected on this URL/.test(miss.note));
  var num = registry.formIdFinding(null, page, { expectedFormId: '1488' });
  assert.strictEqual(num.severity, 'break');
  assert.ok(/carries AEM forms only/.test(num.note), num.note);
});

test('154. Form market on the real page: every form posts to frontlines/us/en; the two without koneCountry are one check', function () {
  var m = registry.aemMarketFinding(null, registry.readPage(US_CONTACT));
  assert.strictEqual(m.checked, true);
  assert.strictEqual(m.row.state, 'matches');
  assert.strictEqual(m.row.expected, 'frontlines/us/en · koneCountry USA');
  assert.deepStrictEqual(m.findings.map(function (f) { return f.severity; }), ['check']);
  assert.ok(/^customer-service-master-variation\/master and customer-service-master-variation-2\/master carry no koneCountry — confirm their leads route to United States/.test(m.findings[0].note), m.findings[0].note);
  assert.strictEqual(registry.aemMarketFinding(null, registry.readPage(pageWith('https://www.kone.com/en-us/x/'))), null, 'no AEM forms, no finding');
});

test('155. Form market (synthetic edits of the real page): another market\'s form, another koneCountry, two sites on one page, no market', function () {
  var firstAction = '/content/experience-fragments/frontlines/us/en/forms/sales-form-with-sfdc/sales-master/';
  var ae = US_CONTACT.replace(firstAction, firstAction.replace('/us/en/', '/ae/en/'));
  var m = registry.aemMarketFinding(null, registry.readPage(ae));
  var breaks = m.findings.filter(function (f) { return f.severity === 'break'; }).map(function (f) { return f.note; });
  assert.ok(breaks.some(function (n) { return /more than one market's AEM site/.test(n); }), 'two sites on one page');
  assert.ok(breaks.some(function (n) {
    return n === 'form sales-form-with-sfdc/sales-master posts to frontlines/ae/en — another market\'s form — on a United States page (expected frontlines/us/en)';
  }), breaks.join(' / '));
  assert.strictEqual(m.row.state, 'differs');
  var uae = US_CONTACT.replace('name="koneCountry" type="hidden" value="USA"', 'name="koneCountry" type="hidden" value="UAE"');
  var k = registry.aemMarketFinding(null, registry.readPage(uae));
  assert.ok(k.findings.some(function (f) { return f.severity === 'break' && /sends koneCountry UAE; United States leads need USA/.test(f.note); }));
  // Moved to a domain with no market: nothing graded but the forms' disagreement.
  var nowhere = US_CONTACT.replace(/https:\/\/www\.kone\.com\/en-us\/contact\.html/g, 'https://www.example.com/contact.html');
  var n = registry.aemMarketFinding(null, registry.readPage(nowhere));
  assert.strictEqual(n.checked, false);
  assert.strictEqual(n.row.state, 'not-checked');
  assert.deepStrictEqual(n.findings, []);
  // UAE has no aemSite configured yet.
  var onAe = US_CONTACT.replace(/https:\/\/www\.kone\.com\/en-us\/contact\.html/g, 'https://www.kone.ae/contact.html');
  assert.ok(/no AEM site is configured for UAE/.test(registry.aemMarketFinding(null, registry.readPage(onAe)).note));
});

test('156. any other form that posts is reported as unrecognised; a GET search form is not a form', function () {
  var page = '<html><body><form action="/en-us/search-results.html" method="get"><input name="q"></form>' +
    '<form action="https://forms.example.com/submit" method="post"><label for="e">Email</label><input id="e" name="email"></form></body></html>';
  var forms = registry.forms(page);
  assert.strictEqual(forms.length, 1);
  assert.deepStrictEqual([forms[0].embed, forms[0].provider, forms[0].postHost, forms[0].formId], ['other', null, 'forms.example.com', null]);
  var f = registry.formIdFinding(null, registry.readPage(pageWith('https://www.kone.ae/c/') ), {});
  assert.strictEqual(f.row.state, 'no-form');
});

test('157. KONE India has moved to kone.com/en-in: its pages are India, old kone.in pages still are, and its sitemap is in the registry', function () {
  assert.strictEqual(marketAt('https://www.kone.com/en-in.html'), 'India');
  assert.strictEqual(marketAt('https://www.kone.com/en-in/contact.html'), 'India');
  assert.strictEqual(marketAt('https://www.kone.in/existing-buildings/'), 'India', 'a page still on kone.in');
  assert.strictEqual(marketAt('https://www.kone.com/en-in/contact.html', comparer), 'India', 'the in-code registry mirror agrees');
  var f = registry.formIdFinding(null, registry.readPage(pageWith('https://www.kone.com/en-in/contact/', DIGITALDATA_SCRIPT.replace('"758"', '"1490"'))));
  assert.deepStrictEqual([f.country, f.expected, f.severity], ['India', '1490', null]);
  var india = SITES.countries.India;
  assert.deepStrictEqual([india.domain, india.langPath, india.sitemap, india.formerDomains, india.aemSite, india.koneCountry, india.corporateTitle],
    ['kone.com', 'en-in', 'https://www.kone.com/en-in/sitemap.xml', ['kone.in'], 'in/en', 'India', false]);
  assert.strictEqual(SITES.countries['United States'].sitemap, 'https://www.kone.com/en-us/sitemap.xml');
});

test('158. Form market on India (synthetic: the real US contact page moved to /en-in, its forms to frontlines/in/en and koneCountry India)', function () {
  var html = US_CONTACT.replace(/https:\/\/www\.kone\.com\/en-us\/contact\.html/g, 'https://www.kone.com/en-in/contact.html')
    .replace(/frontlines\/us\/en/g, 'frontlines/in/en').replace(/name="koneCountry" type="hidden" value="USA"/g, 'name="koneCountry" type="hidden" value="India"');
  var m = registry.aemMarketFinding(null, registry.readPage(html));
  assert.strictEqual(m.row.expected, 'frontlines/in/en · koneCountry India');
  assert.deepStrictEqual(m.findings.map(function (f) { return f.severity; }), ['check'], 'only the missing koneCountry');
  // The US page's forms on an India page belong to another market.
  var usForms = US_CONTACT.replace(/https:\/\/www\.kone\.com\/en-us\/contact\.html/g, 'https://www.kone.com/en-in/contact.html');
  var u = registry.aemMarketFinding(null, registry.readPage(usForms));
  assert.ok(u.findings.some(function (f) { return f.severity === 'break' && /posts to frontlines\/us\/en — another market's form — on a India page/.test(f.note); }));
  assert.ok(u.findings.some(function (f) { return /sends koneCountry USA; India leads need India/.test(f.note); }));
});

test('159. US titles end " | KONE US"; US and India pages open in AEM author under their -temp trees', function () {
  var us = SITES.countries['United States'], india = SITES.countries.India;
  assert.deepStrictEqual([us.siteNames, us.siteNamesDraft, us.titleSeparator, us.aemContentRoot],
    [['US'], [], '|', '/content/frontlines/us-temp/en']);
  assert.strictEqual(india.aemContentRoot, '/content/frontlines/in-temp/en');
  var m = registry.marketOf(null, { canonical: 'https://www.kone.com/en-us/contact.html' });
  assert.deepStrictEqual([m.aemContentRoot, m.titleSeparator], ['/content/frontlines/us-temp/en', '|']);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed === 0 ? 0 : 1);
