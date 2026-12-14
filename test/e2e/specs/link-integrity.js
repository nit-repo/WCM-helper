// Link integrity: the real Macao test-site card whose "Learn more" lost its
// link on publish, with and without the author HTML (MADE UP — see the
// fixture's header), and the findings exported as JSON.
'use strict';

const fs = require('fs');
const path = require('path');

module.exports = async function (t) {
  const fixture = name => fs.readFileSync(path.join(__dirname, '..', '..', 'fixtures', name), 'utf8');
  const DEAD = fixture('kone-mo-test-dead-card.html');
  const AUTHOR = fixture('kone-mo-author-card-made-up.html');
  const page = await t.qaPage();
  let text = '';
  const grab = re => (text.match(re) || [''])[0];

  await page.click('[data-source="page"]');
  await page.uncheck('#page-sitemap-links');
  await page.fill('#html', DEAD);
  await page.click('#qa-btn');
  await page.waitForFunction(() => /Dead CTA/.test(document.getElementById('output').textContent));
  text = await t.output(page);
  t.check('the page is labelled AEM publish (test site)', /AEM publish \(test site\)/.test(text), grab(/AEM publish[^\n]{0,40}/));
  t.check('the dead card is a fix, naming its link text and heading',
    /Dead CTA — the card shows its link text and arrow but links nowhere/.test(text) && /"Learn more" on the card "Full transparency"/.test(text),
    grab(/Dead CTA[^\n]{0,200}/));
  t.check('the teaser ID is shown to find it by', /kone-teaser-7ffd379404/.test(text));

  // Now with the author HTML.
  await page.click('#author-box summary');
  await page.fill('#author-html', AUTHOR);
  t.check('the author box says it holds a page', (await page.textContent('#author-status')) === 'pasted');
  await page.click('#qa-btn');
  await page.waitForFunction(() => /Link dropped on publish/.test(document.getElementById('output').textContent));
  text = await t.output(page);
  t.check('the Page card says the author cards were read', /Author HTML2 cards read/.test(text), grab(/Author HTML[^\n]{0,60}/));
  t.check('the dead card names the link it lost, as the path under the site root',
    /author links this card to maintenance-service\/digital-communication-tools/.test(text) &&
    /Expectedmaintenance-service\/digital-communication-tools \(the link on author\)/.test(text),
    grab(/author links this card[^\n]{0,120}/));
  t.check('the author folder name is never shown', !/mo-made-up/.test(text));
  t.check('a card on author missing from the page is "Link dropped on publish"',
    /Link dropped on publish — author has this card, linking to maintenance-service\/elevator-maintenance/.test(text));

  const json = JSON.parse(await t.downloadText(page, () => page.click('#qa-export-json')));
  const dead = json.findings.filter(f => f.field === 'Dead CTA')[0] || {};
  t.check('the JSON export names the page, build and date',
    json.page === 'https://prod-corp-publish.kone.com/en-mo/modernization/elevator-modernization/elevator-upgrades.html' &&
    !!json.build && /^\d{4}-\d\d-\d\dT/.test(json.exportedAt), JSON.stringify({ page: json.page, build: json.build, at: json.exportedAt }));
  t.check('the JSON export carries the card, link text, teaser ID, target and area',
    dead.severity === 'fix' && dead.cardHeading === 'Full transparency' && dead.linkText === 'Learn more' &&
    dead.teaserId === 'kone-teaser-7ffd379404' && dead.target === 'maintenance-service/digital-communication-tools' && dead.area === 'body',
    JSON.stringify(dead));
  // Two link-integrity fixes, and the made-up page shell's missing meta description.
  t.check('the JSON export counts what is to fix', json.summary && json.summary.fix === 3, JSON.stringify(json.summary));

  // A clean page exports "No deviations".
  await page.fill('#author-html', '');
  await page.fill('#html', '<!DOCTYPE html><html lang="en"><head><title>Contact | KONE Macao</title></head><body><main><h1>Contact</h1></main></body></html>');
  await page.click('#qa-btn');
  await page.waitForFunction(() => !/Dead CTA/.test(document.getElementById('output').textContent));
  const clean = JSON.parse(await t.downloadText(page, () => page.click('#qa-export-json')));
  t.check('no link-integrity finding on a page with none', !clean.findings.some(f => /Dead CTA|Internal path|Link dropped/.test(f.field)), JSON.stringify(clean.findings));
};
