// The site script: the install page builds it; it runs on a stand-in AEM
// test site and a stand-in Tridion preview site and downloads one file
// each; QA → Site script imports the file and shows every QA check on every
// page as a crawl, with link integrity across the site above it.
//
// Stand-ins: the AEM test site carries the real Macao dead card; its link
// to a removed page and its header link to an experience fragment are MADE
// UP. The Tridion preview site serves the real Bahrain builders page; its
// contact page, wrong form id and link to a missing page are MADE UP.
'use strict';

const fs = require('fs');

module.exports = async function (t) {
  // The install page: a bookmarklet and the same code to paste into a console.
  const install = await t.page();
  await install.goto(t.harness.toolUrl + '/site-scan.html');
  await install.waitForFunction(() => /^javascript:/.test(document.getElementById('scan-link').getAttribute('href')));
  const code = await install.inputValue('#scan-code');
  const href = await install.getAttribute('#scan-link', 'href');
  t.check('the install page builds the bookmarklet from the script\'s code',
    decodeURIComponent(href.replace(/^javascript:/, '')) === code && /wcm-site-scan/.test(code));
  t.check('the script only sends GET requests', /method: 'GET'/.test(code) && !/method: '(POST|PUT|DELETE|PATCH)'/i.test(code));
  await install.close();

  // Run the script on a site; take what it suggests; return the file.
  async function runOn(url) {
    const site = await t.page();
    await site.goto(url, { waitUntil: 'domcontentloaded' });
    let suggested = null;
    site.on('dialog', d => { suggested = d.defaultValue(); d.accept(d.defaultValue()); });
    const [download] = await Promise.all([site.waitForEvent('download', { timeout: 30000 }), site.evaluate(code)]);
    const file = await download.path();
    await site.waitForFunction(() => /Done — /.test((document.getElementById('__wcmscan__') || {}).textContent || ''));
    const overlay = await site.textContent('#__wcmscan__');
    await site.close();
    return { file, suggested, overlay, scan: JSON.parse(fs.readFileSync(file, 'utf8')) };
  }

  // ── The AEM test site ──
  const aem = await runOn(t.harness.site('prod-corp-publish.kone.com', '/en-mo/contact.html'));
  t.check('AEM: it suggests the sitemap from the page\'s path', aem.suggested === '/content/frontlines/mo/en.sitemap.xml', aem.suggested);
  t.check('AEM: it read both pages the sitemap lists',
    aem.scan.pages.length === 2 && aem.scan.pages.every(p => p.status === 200), JSON.stringify(aem.scan.pages.map(p => [p.url, p.status])));
  t.check('AEM: the removed page a link points to answered 404',
    aem.scan.links.some(l => /\/en-mo\/maintenance-service\/elevator-maintenance\.html$/.test(l.url) && l.status === 404), JSON.stringify(aem.scan.links));
  t.check('the overlay says where to import it', /QA → Site script → Import results/.test(aem.overlay), aem.overlay);
  const signin = aem.scan.links.find(l => /\/en-mo\/needs-signin\.html$/.test(l.url)) || {};
  t.check('AEM: a link the site sends to sign-in is recorded as that, not as broken',
    signin.status === 0 && /^sent to sign-in/.test(signin.error || ''), JSON.stringify(signin));
  t.check('the overlay counts what was sent to sign-in', /1 request was sent to sign-in/.test(aem.overlay), aem.overlay);

  // A sign-in that does not reach the script: it stops before reading anything, and says why.
  const lost = await t.page();
  await lost.goto(t.harness.site('prod-corp-publish.kone.com', '/en-mo/session-test.html'), { waitUntil: 'domcontentloaded' });
  lost.on('dialog', d => d.accept(d.defaultValue()));
  let downloaded = false;
  lost.on('download', () => { downloaded = true; });
  await lost.evaluate(code);
  await lost.waitForFunction(() => /The scan stopped/.test((document.getElementById('__wcmscan__') || {}).textContent || ''));
  const stopped = await lost.textContent('#__wcmscan__');
  t.check('no sign-in reaching the script: it stops at once, says why and what to do, and saves nothing',
    /your sign-in is not reaching them/.test(stopped) && /Reload this page/.test(stopped) && !downloaded, stopped);
  await lost.close();

  // ── A Tridion preview site ──
  const tri = await runOn(t.harness.site('preview.kone.bh', '/en/contact/'));
  t.check('Tridion: it offers to find the sitemap itself', /^find it/.test(tri.suggested || ''), tri.suggested);
  t.check('Tridion: the sitemap came from robots.txt, and its live-host pages were read on the preview site',
    /\/sitemap\.xml$/.test(tri.scan.sitemap) && tri.scan.pages.length === 2 &&
    tri.scan.pages.every(p => p.status === 200 && /^http:\/\/preview\.kone\.bh:\d+\/en\//.test(p.url)), JSON.stringify(tri.scan.pages.map(p => [p.url, p.status])));
  const contact = tri.scan.pages.find(p => /\/en\/contact\/$/.test(p.url)) || {};
  t.check('Tridion: the scripts QA reads are kept, others dropped',
    /var digitalData/.test(contact.html) && /tfaforms\.net\/publish\/758/.test(contact.html) && !/dropped by the script/.test(contact.html), (contact.html || '').slice(0, 300));

  // ── QA → Site script ──
  const page = await t.qaPage();
  await page.click('[data-source="script"]');
  t.check('the Site script panel shows, and no brief', await page.isVisible('#script-panel') && !(await page.isVisible('#brief-card')));

  await page.setInputFiles('#script-file', tri.file);
  await page.waitForFunction(() => /Site script — preview\.kone\.bh/.test(document.getElementById('output').textContent));
  let text = await t.output(page);
  const grab = re => (text.match(re) || [''])[0];
  t.check('Tridion: a row per page, as a crawl', /2 pages · 2 ok/.test(text), grab(/\d+ pages ·[^\n]{0,120}/));
  t.check('Tridion: the wrong form id is found from digitalData and the embed script',
    await page.evaluate(() => [...document.querySelectorAll('table.crawl tbody tr')].some(tr => /\/en\/contact\//.test(tr.textContent) && /wrong/.test(tr.textContent) && /758/.test(tr.textContent))));
  t.check('Tridion: the builders page\'s form id is right', await page.evaluate(() =>
    [...document.querySelectorAll('table.crawl tbody tr')].some(tr => /builders/.test(tr.textContent) && /right/.test(tr.textContent) && /821/.test(tr.textContent))));
  t.check('Tridion: the link to the missing page is broken', /Broken links — 1/.test(text) && /\/en\/gone\//.test(text), grab(/Broken links —[^\n]{0,120}/));

  // One page's full report, and back.
  await page.click('tr[data-row] >> text=/en/contact/');
  await page.waitForFunction(() => /Back to the site script results/.test(document.getElementById('output').textContent));
  const one = await t.output(page);
  t.check('a row opens the page\'s full QA report: Tridion preview, Bahrain, every category',
    /Tridion preview/.test(one) && /MarketBahrain/.test(one) && /Form Assembly ID/.test(one) && /Broken link \(KONE\)/.test(one) && /Metadata/.test(one));
  await page.click('#crawl-back');
  await page.waitForFunction(() => /Site script — preview\.kone\.bh/.test(document.getElementById('output').textContent));
  const csv = await t.downloadText(page, () => page.click('#crawl-csv'));
  t.check('the crawl CSV has a row per page, with the form id', csv.split('\r\n').length === 3 && /"758"/.test(csv), csv.split('\r\n')[2]);

  // The AEM file, imported over it: link integrity above the pages.
  await page.setInputFiles('#script-file', aem.file);
  await page.waitForFunction(() => /Site script — prod-corp-publish\.kone\.com/.test(document.getElementById('output').textContent));
  text = await t.output(page);
  t.check('AEM: link integrity, the dead card grouped by card', /Cards that link nowhere — 1/.test(text) &&
    /"Learn more" on the card "Full transparency" — 1 page/.test(text), grab(/Link integrity[^\n]{0,200}/));
  t.check('AEM: the experience-fragment link is an internal path, reported once', /Internal paths — 1/.test(text));
  t.check('AEM: the page is labelled AEM publish (test site)', await page.evaluate(() => {
    document.querySelector('[data-row]').click();
    return /AEM publish \(test site\)/.test(document.getElementById('output').textContent);
  }));
  await page.click('#crawl-back');
  const json = JSON.parse(await t.downloadText(page, () => page.click('#scan-json')));
  t.check('the link-integrity JSON holds the groups, not the pages\' HTML',
    json.groups.length === 4 && json.totals.read === 2 && !JSON.stringify(json).includes('<main>'), JSON.stringify(json.totals));
};
