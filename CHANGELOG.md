# Changelog

What changed in WCM Helper, newest first. Each entry is one merged pull request; the build string is what the sidebar shows under the wordmark.





## 2026-12-14c — A missing meta description is a fix

From the SEO agency's findings on the new Macao site: 15 pages had no meta description and 8 had no H1.

- **Missing meta description:** a page with no `<meta name="description">`, or an empty one, is now a **fix** under Metadata, so crawls count and filter it. Before, it showed only as "absent" in the Metadata rows and in the Summary. An `og:description` alone doesn't count.
- **Missing H1:** already a fix ("the page has no visible H1"), unchanged.

## 2026-12-14b — Title suffix for KONE Macao and KONE Philippines

This follows the SEO agency's findings on the new Macao site.

- **Macao (EN), on `kone.com/en-mo`:** titles end " | KONE Macao".
  - "| KONE Corporation" is now a fix, where it passed before.
  - "| KONE Macau" is a fix that names the right ending.
  - "- KONE Macao" is a check.
- **The Philippines now lives on `kone.com/en-ph`,** where its titles end " | KONE Philippines". "| KONE Corporation" is a fix there too. Pages on `kone.ph` still count as the Philippines.
- **New registry field `siteNamesWrong`:** lists spellings of a market's own name that are wrong on its pages.

## 2026-12-14a — The backend always answers in time; Macao on kone.com/en-mo

- **Each page fetch gets one 40-second budget across all its redirects.** Before, each hop had its own 15-second limit with up to 10 hops, so a slow site that redirected a few times could run past Vercel's 60-second limit. Vercel then stopped the backend, and its reply carried no CORS header, so the crawl could only show "the backend did not answer". Now the row says what happened, for example "no final answer within 40 s after 3 redirects".
- **Link checks answer within 45 seconds per batch.** Links not reached in time come back as "not checked", rather than the whole batch getting no reply.
- **The browser says when Vercel's time limit cut a request off,** instead of suggesting the backend is down or misconfigured.
- **Macao (EN) is now `kone.com/en-mo`,** the new English site, so its pages have a market. Macao (ZH) stays at `kone.hk/zh/macao/` until it moves.

## 2026-12-11a — Every market on the country selector

From the KONE GB country selector, compared with Crawl sites.

- **UAE moved to `kone.com/en-ae`.** Its sitemap is read at `kone.com/en-ae/sitemap.xml`, the same pattern as KONE US and India. That address has not been checked from here. `kone.ae` pages still count as UAE's.
- **Four sites split by language:** Egypt (EN/AR), Indonesia (ID/EN), Vietnam (VI/EN) and Thailand (EN/TH). Each language has its own entry, so it can have its own form ID and site name. Both languages keep today's values until those are confirmed, so no result changes.
- **18 markets added, 27 site entries:** China, Hong Kong, Macao, Kazakhstan, Taiwan, Bosnia-Herzegovina, Bulgaria, Croatia, Cyprus, Greece, Hungary, Israel, Macedonia, Montenegro, Romania, Serbia, Ukraine, Mexico.
  - Two-language sites get one entry per language.
  - **Not filled in yet:** no form ID and no site name. Their pages are therefore not form-checked, and their titles score at most amber.
  - **Crawl picker:** they are under a new **TBC** area and frontline until the team assigns them.
- The backend may now fetch the new domains, because it reads the same registry.

## 2026-12-08b — Site script: sign-in redirects

- **Sign-in check first.** Before reading anything, the site script checks that your sign-in reaches its requests. If the site sends them to Microsoft sign-in, it stops at once and says to reload the page and run it again, instead of producing an empty scan.
- **"Sent to sign-in" in the report.** A page or link the site redirects to sign-in during a scan is marked that way. It is not counted as broken, and not left as an unexplained "no answer". The overlay gives the count, and explains the CORS errors the browser logs for them.
- **Expired sign-in.** Ten such redirects in a row means the sign-in expired mid-scan. The script stops, saves what it read, and notes where it stopped.

## 2026-12-08a — Site script: every QA check, across a whole site behind sign-in

- **Site script now under QA.** "What to QA" gains a fourth source, **Site script**, which replaces the Site scan tab. It is offered even with no backend.
- **Every QA check on every page.** The script now keeps the scripts the checks read (`<script src>`, `digitalData`, JSON-LD). Title format, metadata, hreflang, H1, images, link text, forms and their market, and link integrity all run on each page.
- **Results show as a crawl:**
  - a row per page, with filters and the CSV;
  - a broken-links table;
  - each page's full report;
  - link integrity across the site above the table.
- **Tridion preview too.** The script finds the sitemap from `robots.txt`, then `/sitemap.xml`, and reads live-host sitemap entries on the preview site. You can paste a list of URLs instead.
- **Load time** for each page, as measured in your browser.

## 2026-12-04b — Site scan: link integrity across a whole site behind sign-in

- **Site scan** (`site-scan.html`): a scanner to run in your signed-in tab on a site the tool cannot fetch, such as the AEM test site. It installs as a bookmarklet, or as code to paste into the console.
  - It reads the sitemap, every page in it, and each same-site page they link to.
  - It sends GET requests to that site only, and downloads one file.
- **Site scan tab:** imports that file and judges each page with QA's own checks. The report groups:
  - cards that link nowhere, by card;
  - links to pages that are gone (404), by target;
  - internal paths, by URL;
  - links the sitemap does not list.

  Any page opens its full QA report. The report exports as CSV and JSON.

## 2026-12-04a — Link integrity, one page at a time

What unpublishing leaves behind on the pages that linked to it, under Hyperlinks.

- **Dead CTA** (fix): a teaser card whose "Learn more" and arrow link nowhere, because AEM dropped the link on publish. It names the card's heading, link text, teaser ID and area. A decorative arrow with no link around it is caught too. Found on the KONE Macao test site.
- **Author HTML**, optional, in the Page card: cards are matched by teaser ID, and a dead card names the link it lost (`maintenance-service/digital-communication-tools`). A linked card on author that the page lacks is **Link dropped on publish** (fix).
- **Internal path** (fix): AEM content paths and author URLs over the whole page, header, footer, hreflang and the language selector included. `/content/dam/` assets and `jcr:content` endpoints are no longer flagged.
- **Not in sitemap** (check): now counted under Hyperlinks, not only in the Summary. Sitemaps listing `/content/frontlines/<cc>/<lang>/` paths are read as `/<lang>-<cc>/`.
- **AEM publish (test site)** environment for `prod-corp-publish.kone.com`.
- **Export findings (JSON)** on every QA report.

## 2026-11-11a — Safety net: automatic tests, browser tests, security headers

Nothing changes in what the tool reports.

- **Tests run on every pull request**: the code-style check, the unit tests and the browser tests (`.github/workflows/test.yml`).
- **Browser tests are in the repo** (`test/e2e/`): the real tool in a real browser against the real backend code and stand-in KONE sites. They cover sign-in, Live URL, crawls, forms, redirects and load time, link checking, the Summary, the no-backend mode, Analyse and the mock page, and the bookmarklet.
- **Security headers on the tool's own site**, including a Content-Security-Policy that runs scripts from the site only. The inline scripts moved into `gate.js`, `login.js` and `bookmarklet.js`.
- **Test files, scripts and Markdown files are no longer published** with the site, and `/backend/` is redirected away.
- **A code-style check** (ESLint, parsing the tool as ES5). It found a handful of unused variables and one unused function, now removed.
- **One command sets the build string**: `npm run version:set -- <build>`.
- The README gains a Development section; design notes moved to `docs/design-notes.md`.

## 2026-10-27b — KONE US and India on kone.com (#8)

- **Markets under a path on a shared domain**: United States is `kone.com/en-us` and India `kone.com/en-in`, beside the corporate site. Each market's own sitemap is read first.
- **AEM's native forms are read**: form path, the market they post to, the lead fields, and the topic they sit behind. A **Form market** check replaces the FormAssembly ID comparison on AEM-only pages.
- **New checks**: form accessibility (labels, empty legends), links that leave the market on a shared domain, header and footer belonging to the market.
- **Titles**: `Page name | KONE US`; "KONE Corporation" is a fix on US and India pages.
- **Open in AEM** link for US and India pages.
- **Crawl picker** uses KONE's own areas and frontlines; Australia and New Zealand added; a crawl URL list accepts area and frontline codes.

## 2026-10-21e — Redirects, load time and FormAssembly forms (#7)

- **Redirects**: the full chain with each hop's status and time; more than three redirects, or a loop, is a fix.
- **Load time**: time to first byte and HTML load time, with a check when slow, and an option to average three fetches.
- **FormAssembly forms are read from the page itself** — AEM's form component, an embed script or iframe, or rendered markup — so AEM pages are checked against their market's form ID. A crawl URL list can name the expected form ID per URL.

## 2026-10-21c — Broken links say where they are (#6)

- A broken link is reported with the component, block and heading it sits under.

## 2026-10-21b — pass / check / fix (#5)

- Verdicts read **pass / check / fix** instead of green / amber / red.
- A generic call-to-action ("Explore options") is judged by the component it sits in.
- A **Link suggestions** option on every QA source: pasted page, Live URL and crawl.

## 2026-10-20 — The Summary (#4)

- **Summary card**: spelling and wording, sitemap-aware link suggestions, lists and numbering, metadata, with Copy summary.
- " - KONE country" titles; a clearer sign-in error when the backend refuses the site's address; plainer hints.

## 2026-10 — The backend (#2, #3)

- **Live URL and crawl**: a small backend fetches live KONE pages, sitemaps and link statuses, behind one shared password. The tool is connected to its deployed backend.
- Two tabs, **Analyse** and **QA**, and a title-format score.

## 2026-09 — Build stamp (#1)

- The sidebar says which build is running, and every script is loaded by version so a browser cannot serve an old one.
