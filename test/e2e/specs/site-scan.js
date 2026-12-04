// The Site scan: the install page builds the scanner; the scanner runs on a
// stand-in AEM test site (its sitemap by content path, the real Macao dead
// card, a link to a removed page, a header link to an experience fragment —
// those last two MADE UP) and downloads one file; the Site scan tab imports
// it and groups what it found.
'use strict';

const fs = require('fs');

module.exports = async function (t) {
  // The install page: a bookmarklet and the same code to paste into a console.
  const install = await t.page();
  await install.goto(t.harness.toolUrl + '/site-scan.html');
  await install.waitForFunction(() => /^javascript:/.test(document.getElementById('scan-link').getAttribute('href')));
  const code = await install.inputValue('#scan-code');
  const href = await install.getAttribute('#scan-link', 'href');
  t.check('the install page builds the bookmarklet from the scanner\'s code',
    decodeURIComponent(href.replace(/^javascript:/, '')) === code && /wcm-site-scan/.test(code));
  t.check('the scanner only sends GET requests', /method: 'GET'/.test(code) && !/method: '(POST|PUT|DELETE|PATCH)'/i.test(code));
  await install.close();

  // On the test site, signed in: run it, take the suggested sitemap.
  const site = await t.page();
  await site.goto(t.harness.site('prod-corp-publish.kone.com', '/en-mo/contact.html'));
  let suggested = null;
  site.on('dialog', d => { suggested = d.defaultValue(); d.accept(d.defaultValue()); });
  const [download] = await Promise.all([site.waitForEvent('download', { timeout: 30000 }), site.evaluate(code)]);
  t.check('it suggests the sitemap from the page\'s path', suggested === '/content/frontlines/mo/en.sitemap.xml', suggested);
  const file = await download.path();
  const scan = JSON.parse(fs.readFileSync(file, 'utf8'));
  t.check('it read both pages the sitemap lists',
    scan.pages.length === 2 && scan.pages.every(p => p.status === 200), JSON.stringify(scan.pages.map(p => [p.url, p.status])));
  t.check('pages are kept without scripts', scan.pages.every(p => !/<script/i.test(p.html)));
  t.check('the removed page a link points to answered 404',
    scan.links.some(l => /\/en-mo\/maintenance-service\/elevator-maintenance\.html$/.test(l.url) && l.status === 404), JSON.stringify(scan.links));
  await site.waitForFunction(() => /Done — 2 pages/.test((document.getElementById('__wcmscan__') || {}).textContent || ''));
  t.check('the overlay says it is done and what to do next',
    /Import it in WCM Helper → Site scan/.test(await site.textContent('#__wcmscan__')));
  await site.close();

  // WCM Helper: the Site scan tab imports the file.
  const page = await t.qaPage();
  await page.click('#tab-scan');
  t.check('the Site scan tab shows its own card, not the brief', await page.isVisible('#scan-input') && !(await page.isVisible('#brief-card')));
  await page.setInputFiles('#scan-file', file);
  await page.waitForFunction(() => /Cards that link nowhere/.test(document.getElementById('output').textContent));
  const text = await t.output(page);
  const grab = re => (text.match(re) || [''])[0];
  // Gone: the removed page, and the experience-fragment path, which this
  // stand-in does not serve either. The second is reported as an internal path.
  t.check('2 pages read, 2 linked pages gone', /Pages2 read/.test(text) && /2 gone/.test(text), grab(/Pages[^\n]{0,60}/) + ' / ' + grab(/Linked pages[^\n]{0,60}/));
  t.check('the dead card, grouped by card', /"Learn more" on the card "Full transparency" — 1 page/.test(text), grab(/Cards that link nowhere[^\n]{0,160}/));
  t.check('the link to the removed page, grouped by where it points',
    /Links to pages that are gone — 1[\s\S]*\/en-mo\/maintenance-service\/elevator-maintenance\.html — 1 page/.test(text));
  t.check('the header\'s experience-fragment link is an internal path, reported once',
    /Internal paths — 1/.test(text) && /experience-fragments\/frontlines\/mo\/en\/site\/header\/master\.html — 1 page/.test(text));
  t.check('nothing else is missing from the sitemap', /Links the sitemap does not listNone found/.test(text), grab(/Links the sitemap does not list[^\n]{0,80}/));

  // A page from the report opens its own QA report, and comes back.
  await page.click('details.scan-item summary');
  await page.click('details.scan-item [data-scan-page]');
  await page.waitForFunction(() => /Back to the site scan/.test(document.getElementById('output').textContent));
  const one = await t.output(page);
  t.check('the page\'s own report shows the dead card and the broken link',
    /Dead CTA/.test(one) && /Broken link \(KONE\)/.test(one) && /answered 404/.test(one));
  await page.click('#scan-back');
  await page.waitForFunction(() => /Cards that link nowhere/.test(document.getElementById('output').textContent));
  t.check('Back returns to the site scan', true);

  const csv = await t.downloadText(page, () => page.click('#scan-csv'));
  t.check('the CSV has a row per finding, with page, area and teaser ID',
    /Cards that link nowhere,fix,"""Learn more"" on the card ""Full transparency""",http:\/\/prod-corp-publish\.kone\.com:\d+\/content\/frontlines\/mo\/en\/modernization\/elevator-modernization\/elevator-upgrades\.html,body,/.test(csv) &&
    /kone-teaser-7ffd379404/.test(csv), csv.slice(0, 400));
  const json = JSON.parse(await t.downloadText(page, () => page.click('#scan-json')));
  t.check('the JSON holds the groups, not the pages\' HTML',
    json.groups.length === 4 && json.totals.read === 2 && !JSON.stringify(json).includes('<main>'), JSON.stringify(json.totals));
};
