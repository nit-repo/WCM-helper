# WCM Helper

Two tools behind one page, one per input.

**Analyse** — a work brief in: what kind of job it is, how to do it, what is missing — and a mock of the page it describes.
**QA** — a built page in: is it sound on its own, and, with the brief alongside, is everything the brief asked for on it. Or, with no brief, write one from the page. With the backend deployed, QA can also fetch a live URL itself, or crawl whole sites.

## Analyse

Paste a work brief. Get back four things:

1. **What kind of job this is**, and which CMS the target site is on
2. **What that kind of job needs**, and what the brief already has
3. **The steps to do it** in that CMS
4. **What is still missing**, as questions to send back

Nothing else. A two-line redirect request gets two questions at most — not a checklist about components, assets, markets and approvers that belong to a different kind of job.

**A fifth thing, on a multi-market brief only: row quality.** `checkNeeds` only ever asked whether something existed anywhere in the brief — never whether a row was actually filled in correctly. Confirmed against a real Spain/Italy/Portugal brief: the English master read "70%" and every translated column read "74%" for one section, while a different section correctly read 70% throughout, and nothing before this caught it. Three checks run over every row once a brief declares two or more market columns:

- **number mismatch** (break) — the numbers in a market's cell differ from the numbers in the English master's, naming both.
- **ragged** — the English master has content on a row a market left empty (break, unambiguous); or no master exists on a row and the market columns don't even agree with each other (check) — the shape a translated cell makes landing one row down from where it belonged. A row with no master where every market legitimately shares the same value (an image URL, say) stays silent on purpose.
- **untranslated** (check) — a market's cell reads identical to the master. Sometimes deliberate for brand and product names, so it's offered for a glance, never asserted as wrong.

A single-market brief is never checked for this, and says so rather than rendering as if it were checked and found clean.

### Mock page

**Build mock page** draws the page a brief describes. `page-model.js` reads the brief the same way QA's comparison does (front matter, sections, market columns) and infers a component for each section — hero, content, cards, steps, table, accordion, cta, image, or generic-for-review — using the brief's own evidence in priority order: an explicit component name first, then a recognised field label, then shape (a heading with an image and a short intro reads as a hero; repeating title/body pairs read as cards; repeating questions read as an accordion), and only as a last resort a generic block marked for review. Nothing is typed silently: every predicted component shows its confidence and the rows it came from, in the outline above the preview.

`page-model.js` also reads an already-built page the same way, from its own Tridion component markers (or the CSS-class map on a live page with none) when it has `<section class="module-…">` markup, or from its own real heading hierarchy and `<details>/<summary>` blocks when it does not — the same model either way, so the mock renderer never has to know which one produced it.

The preview renders inside a sandboxed frame — no script can run in it, and no image is ever fetched from an external URL; an asset renders as a labelled placeholder box instead, matching the tool's zero-external-requests rule. It resembles the structure of a real KONE landing page — a hero band, numbered cards, an accordion — without pretending to reproduce the production design. Switching the market re-renders it immediately.

**Send to QA** hands the mock's HTML across to the QA tab — to check it, or to turn it back into a brief.

**A brief naming several markets has a target, not a "last column".** A localization sheet carrying English, Spain, Italy and Portugal side by side used to be read from whichever column happened to be last — confidently wrong on every market but one. The target market is read from the brief's own front matter (`Level 2 / SPAIN`) and shown in a dropdown that lists every market the brief declares; switching it needs no re-paste. A brief naming markets with no declared target asks rather than guesses.

## QA

A built page in — pasted, uploaded, or captured with the bookmarklet — and **Run QA**. On its own it asks **is this page sound by itself?** With a brief in the optional Brief box, the same run also asks **is everything the brief asked for on the page?** And with no brief at all, **Generate brief** writes one from the page.

The results follow the WCM Page QA Framework's own layout:

- **The page itself, first.** Its environment, read off the canonical host — Tridion preview, AEM author preview, AEM publish (test site), or production, and "unknown" when there is no canonical rather than assuming live. Its **TCM ID** from `<meta name="pagetcmid">`, with links that open it straight in the CME, new UI and old (patterns in `config/work-types.json` under `qa.cme`), and a copy button. For an AEM page, its **AEM** author path with **Open in AEM** and a copy button: the market's `aemContentRoot` in `sites.json` plus the page's path after its `langPath`, without `.html` — `kone.com/en-us/explore-by-industry.html` opens `…/ui#/aem/sites.html/content/frontlines/us-temp/en/explore-by-industry`, and `/en-us.html` the root itself. The author tree (`us-temp`, `in-temp`) is not the published one (`frontlines/us/en`), so it cannot be read off the page and is configured per market (US and India so far); the author host is in `config/work-types.json` under `qa.aem`. The crawl table shows the same link, and the CSV carries AEM path and Open in AEM. Its market and language.
- **The framework's five categories** — Metadata, Body text, Images, Hyperlinks, Structure. Every finding the page makes about itself that Compare already knew (placeholder links, dead CTAs, CME and author links, images with no alt, a field published empty, duplicate headings, the Form Assembly ID for the market) plus the framework's must-haves: robots against the `digitalData` object's own INDEX/FOLLOW, title duplication, links and resources pointing at preview, staging or CMS hosts, mixed content on an `https` page, hreflang (missing, invalid, repeated, or not pointing back at the page), exactly one visible H1 counted across the whole document rather than only the main region, a meta description (missing or empty is a fix; an `og:description` alone does not count), and link text a screen reader can use — "Leer más" and an icon link with no alt are both caught, in six languages.
- **Known template issues, kept apart.** The framework's own list of defects a template causes on every page — a doubled `- KONE India` title suffix, an empty keywords tag, an `.aspx` canonical, robots disagreeing with `digitalData` — are listed in their own card and never counted against the page. A page is not failed for its template.

Metadata always shows what the page carries — title, `og:title`, description, canonical, robots, the `digitalData` indexing values, hreflang — whether anything is wrong with it or not. A category QA cannot judge from the page alone says so instead of reading "No deviations": body copy is checked against a brief — add one in the Brief box — so with no brief, on a page with no Tridion field markers, Body text states that nothing was checked.

A preview build is read as one. `noindex` is expected there and stays silent; links to preview hosts are expected too, and QA says to run it on the live page rather than flagging each one.

### Site script: a whole site behind sign-in

The AEM test site and Tridion preview sites are behind sign-in, so neither the tool nor its backend can fetch them. The **site script** runs in your own signed-in tab instead, and **QA → Site script** runs every QA check on what it read. This source shows even with no backend.

1. **Install** the script from [site-scan.html](site-scan.html). You can drag it to the bookmarks bar, or copy its code into the browser console if the site will not run a bookmarklet.
2. **Run it** on any page of the site, signed in.
   - **Which sitemap:** it asks, and suggests one.
     - On an AEM page the path gives it: on `/en-mo/…` it suggests `/content/frontlines/mo/en.sitemap.xml`.
     - Elsewhere, such as a Tridion preview site, it reads the `Sitemap:` lines of the site's `robots.txt`, then tries `/sitemap.xml`.
     - You can paste a list of page URLs instead.
     - Sitemap entries on the live host are read on the site the script runs on, by the same path.
   - **What it reads:** every page, two at a time, then each page on the site those pages link to, once, for its status.
   - **Requests:** GET only, to that site only, with your sign-in. Nothing is sent anywhere else.
   - **Sign-in:** before reading anything, it checks that your sign-in reaches its own requests. If the site sends them to Microsoft sign-in, it stops and says to reload and run again. A page or link the site sends to sign-in during the scan is marked "sent to sign-in", not counted as broken. The console logs each one as a CORS error, which is expected. Ten in a row means the sign-in expired: it stops and saves what it read.
   - **Stop** keeps what was read so far.
   - **What it saves:** one JSON file. Each page keeps the scripts QA reads (every `<script src>`, the `digitalData` object, JSON-LD) and drops styles, SVG and other inline scripts, so a few hundred pages make a few megabytes. The file can hold unpublished copy.
3. **Import** the file under **QA → Site script**.
   - **Every page gets every check a pasted page gets.** Each page is judged where it was read, with the script's sitemap and the statuses of its same-site links. The environment comes from the page's own host: Tridion preview, or AEM publish (test site).
   - **Results show as a crawl:** a row per page, with status, load time (from your browser), title format, Form ID and form market, fixes, checks, broken links and TCM ID / Open in AEM.
   - **The usual crawl tools apply:** the filters, the CSV, the broken-links table, and a click on any row for that page's full report.
   - **Above the pages, Link integrity across the site:**
     - **Cards that link nowhere** (fix), by card: heading and link text, then the pages it is on, with area and teaser ID. The site has dropped these links, so where each pointed cannot be read from it. To name a card's removed target, paste that page and its author HTML into Pasted page.
     - **Links to pages that are gone** (fix), by the page they point to: 404 or 410.
     - **Internal paths** (fix), by URL. An internal path that also answers 404 is listed here only.
     - **Links the sitemap does not list** (check), by path. A 404 link is listed under gone pages instead.
     - Link integrity exports as its own CSV and JSON.

   Only links to the scanned site are checked, because the script reads that site alone. Pages that did not answer 200 are listed and not judged.

### Live URL and crawl

With the backend deployed (see [The backend](#the-backend)), QA has three sources instead of one — **Pasted page**, **Live URL** and **Crawl sites**. The backend only ever *fetches*; every page is still judged here in the browser, by the same checks as a pasted one, so there is one rulebook.

- **Live URL** fetches one KONE page. Its HTML lands in the page box — so a brief comparison and Generate brief work on it exactly as on a paste — and the fetch joins the report: the HTTP status, where it was served after redirects, and the certificate it was served with. A certificate that is not valid is a break, one expiring within 30 days a check; plain `http` is a break; redirects and load time are judged as below; a page served at one URL whose canonical names another is a check (not on a preview build, whose canonical names the live page on purpose). **Check its links** sends every link on the page — KONE and external — for a status check: broken is a break, no usable answer is a check, each labelled KONE or external.
- **Redirects and load time.** Every redirect is followed one hop at a time and shown as a chain — `A (301) → B (302) → C` — with each hop's status and the time spent on redirects. More than **3** redirects is a fix, 2–3 a check; a **redirect loop** stops the fetch and is reported dead with the loop spelled out (or unverified when the server sets a cookie on the way round, since a browser carrying the cookie may get through); a final page that answers anything but **200** is a fix. Load time is the page's **TTFB** (request sent to first byte — connection and TLS included) and the **total** time to download its HTML, redirects included, plus its size: over **3 s** total or **0.8 s** TTFB is a check. **Time it 3 times** fetches the page three times and averages. These are server and network timings of the HTML alone, measured from the backend's server rather than the market's country — real browser metrics (LCP, INP, CLS) still need PageSpeed Insights, which the report links to. The thresholds are `speed` in `DEFAULT_QA` (`qa.js`), or `qa.speed` in `config/work-types.json`.
- **Where a broken link sits.** Links are checked across the whole page, header and footer included, so every broken or unverified link says exactly where it is, at each place it appears: the component, which block of it, and that block's title — `Content blocks #3 › block 4 — "Built for heavy loads and tough conditions"` — or `Header`, `Footer` or `Breadcrumbs` outside the content, with `(hidden)` when it sits in something the page hides (`display:none`, the `hidden` attribute). A hidden link is still reported: hidden is where it is, not an excuse. The component's `#item-…` anchor rides alongside, to jump to it in the browser.
- **Crawl sites** works the way the sample site auditor does. Pick **every site, an area, a frontline, or single markets** (or give one sitemap, or a list of URLs), set **pages per site** (default 50; 0 = every page its sitemap lists) and an optional path prefix. The backend reads each site's `robots.txt` and sitemaps — following sitemap indexes, keeping only the site's own host and, on `kone.be`, `kone.ch` and `kone.ca`, its own language path — and fetches the pages a few at a time, never more than two at once per site. Results stream into a table you can filter (dead, unverified, to fix, title format, Form ID wrong, redirects, slow, broken links) — with each page's redirect count and TTFB / load time, with a per-site rollup when more than one site was crawled. Click a row for that page's full QA report. **Check links** adds a second pass: every link found anywhere in the run is checked once, and broken links and links that could not be verified are listed apart, each with the pages that carry it and where on each page it sits. **Export CSV** writes one row per page, redirect chain and timings included — it carries CME and AEM author links, so keep it within the team. **Stop** works at any point.

Every fetch has one of four outcomes, kept apart on purpose: **ok**; **dead** (404, 410 or 5xx); **unverified** (blocked, rate-limited, timed out, or behind a login — never counted as broken, never as fine); **refused** (the backend would not fetch it, and says why). A preview page behind login comes back *"behind login — capture it with the bookmarklet instead"*, never a pass. URLs a site's `robots.txt` disallows are skipped and counted.

The areas and frontlines in `config/sites.json` under `regions` are KONE's own codes, confirmed by the team: **EU** (ITIB — Italy, Spain, Portugal; EEM — Germany, Austria, Switzerland, Poland, Czech Republic, Slovakia, Slovenia; GIN — Great Britain, Ireland, Netherlands; NORD — the Nordics and Baltics; FBL — France, Belgium), **APM** (KANZ — Australia, New Zealand; KMTA — Middle East, Turkey, Africa; KSEA — Southeast Asia; KEI — India) and **AME** (USCA — United States, Canada). A fourth group, **TBC**, holds the 27 site entries added from the country selector on 2026-12-11, whose area and frontline the team has not confirmed yet. Each chip shows its code and site count, and its tooltip names its markets.

**The markets (81 site entries).**
- **UAE** is on `kone.com/en-ae`; `kone.ae` pages still count as UAE's.
- **Split by language:** Egypt (EN/AR), Indonesia (ID/EN), Vietnam (VI/EN) and Thailand (EN/TH) have one entry per language. Each still carries the single entry's form ID and site names until each language's own are confirmed.
- **Added from the country selector** with no form ID or site name until the team gives them, so their pages are not form-checked and their titles score at most amber:
  - **Asia:** China and Hong Kong (each ZH/EN), Macao (English on `kone.com/en-mo`, live since 2026-12-14; Chinese still under `kone.hk/zh/macao/`, where it wins over Hong Kong by the longer path), Kazakhstan, Taiwan;
  - **Europe:** Bosnia-Herzegovina, Bulgaria (EN/BG), Croatia (HR/EN), Cyprus (EL/EN), Greece (EL/EN), Hungary, Israel, Macedonia, Montenegro, Romania (RO/EN), Serbia (SR/EN), Ukraine;
  - **Americas:** Mexico. Countries keep their plain names. A crawl URL list accepts the codes too: a line reading just `ITIB` (any case) crawls those sites as the picker would — sitemap, pages per site — beside the URLs listed; a bare word that is neither a URL nor a code is skipped and named, never fetched.

A market can live under a path on a shared domain: **KONE US is `kone.com` + `en-us`** and **KONE India `kone.com` + `en-in`**, beside the corporate site at `kone.com/global` (kone.us is retired; pages still on kone.in resolve to India through `formerDomains`, but crawls use kone.com/en-in). A page belongs to the registry entry whose `langPath` its path starts with — whole segments, longest first, so `/en-usa` is not `/en-us` and a multi-segment path such as `au/de` works. A kone.com page under no registered path belongs to no market — never guessed to be US. One market's languages on one domain (`kone.be`, `kone.ch`, `kone.ca`) work as before: without a matching path segment the page is ambiguous between them. Such a market keeps its own sitemap under its path — the root robots.txt and sitemap of kone.com are the corporate site's — so discovery reads, first, the market's `sitemap` from `sites.json` (`https://www.kone.com/en-us/sitemap.xml`, `https://www.kone.com/en-in/sitemap.xml`), then `/<langPath>/sitemap.xml` and any robots.txt sitemap under the path; only if those list no page under the path does it fall back to the root. It keeps only the market's own URLs (the home page `/en-us.html` included), robots.txt still applies, and when nothing can be read the error names every sitemap tried.

**Title format, scored.** KONE's naming rule for a page title is `Page Name - KONE <country>`, with the page's own country in that market's own spelling, or `Page Name - KONE Corporation`. The live kone.in page `Introducing One Week Modernization - KONE India` is the model (`test/fixtures/kone-in-one-week-modernization.html`). ` | ` is accepted in place of ` - `. Each title the page carries (the window title, and og:title when it differs) gets a row in Metadata:

| Title ends in | Score |
|---|---|
| `- KONE Corporation` | pass — except on a market marked `corporateTitle: false` (KONE US, KONE India, KONE Macao, KONE Philippines): fix |
| KONE US: `Page name \| KONE US` | pass — US names its separator (`titleSeparator: "\|"`), so `- KONE US` is a check, and `KONE USA` is not a confirmed name |
| KONE Macao (`kone.com/en-mo`) and KONE Philippines (`kone.com/en-ph`): `Page name \| KONE Macao`, `Page name \| KONE Philippines` | pass — like US, they name their separator, so `- KONE Macao` is a check (SEO agency, 2026-12-14) |
| a known misspelling of the market's own name (`\| KONE Macau`, listed under `siteNamesWrong`) | fix — the reason names the right ending |
| `- KONE <name>` — a confirmed name for the page's own market | pass |
| `- KONE <name>` — another market's confirmed name ("KONE India" on kone.es) | fix |
| `- KONE`, no country | check |
| two site names (`X - KONE Corporation - KONE Bahrain`) | check — keep the last |
| no site name, or one after a long dash (`–`, `—`) | check |
| a name not yet confirmed for the market, or a market that cannot be determined | check — "not verified" |
| no title, or a doubled site name | fix |

An og:title that is the page name alone (`Introducing One Week Modernization`) passes: a share title does not need the site name, the page title carries it.

The page's market comes from the brief's `Market` row when there is one, else from its canonical host — a preview host (`preview.kone.es`) counts as its live market. Accepted names live in `config/sites.json`, one list per market: `siteNames` are confirmed, `siteNamesDraft` are spellings still to be confirmed. A title using a draft spelling is a check, never a fix, so a guessed spelling can never fail a page; move it into `siteNames` once it is confirmed. A doubled site name stays a known template issue, so it is not counted against the page twice.

### The Summary: link suggestions and proofreading

Every verdict reads **pass**, **check** or **fix** — green, amber and red — the same words as the "to fix / to check" tally.

Every QA run ends with a **Summary** card: what a reviewer would mark up, in one place, each item with a suggested fix where one can be made, and **Copy summary** to paste it into a ticket. It sits beside the five categories, not inside them — nothing in it changes the "to fix / to check" tally above.

- **Link suggestions.** With the site's sitemap, QA judges every link in the page content:
  - **fix:** no destination; a call to action written as bare text; a path missing the language prefix every page on the site carries (`/new-buildings/builders/#item-147220` on kone.bh, where pages live under `/en/`). The suggested fix is the corrected path, or just `#item-147220` when it points back at the page itself.
  - **pass:** the page it goes to is the page its text names ("Learn more about KONE JumpLift" → `…/kone-jumplift.aspx`).
  - **check:** it goes to a listing page when a dedicated page exists ("KONE MonoSpace® 100 DX" → `/elevators/`, while `kone-monospace-dx` exists), to a page about something else, or to a path the sitemap does not list. The closest dedicated page is suggested, or it says that none matches.
  - **Generic call-to-action text** ("Explore options", "Learn more", "Start now") names nothing, so the link is judged by the **component it sits in** — its title and the paragraphs before the link. On the real kone.in page, "Explore options" sits under "Smart, flexible elevator upgrades for all major brands" and goes to `…/elevator-upgrades/`: it passes, and the Summary's "links that pass" says it was judged by its component. Pointed at a page the component is not about, it is a check, with the page the title names suggested. With nothing firm to compare against it is left alone. Link text that names something specific is still judged by its own words ("KONE 2000" → `/elevators/` stays a check however the card around it reads).
  - When a check says the text names something the page does not, the page **exists** — its address is just not about those words; the reason says so.
  - Links to other sites are not judged for relevance; that is the link-status check's business. Press releases, stories and references are never suggested for product text.
  - Dead calls to action and empty links in the **Hyperlinks** card gain a **Suggest** line too.
  - **The option.** All three QA sources — Pasted page, Live URL and Crawl sites — carry the same option, **Link suggestions — read the site's full sitemap**, ticked by default and remembered per source in your browser. Unticked, no sitemap is read for that source (fetched or pasted), and the Summary's Link-suggestions group says so, with a **Fetch sitemap** button that reads it once for the page on screen without changing the option.
  - **Where the sitemap comes from:** with the option on and signed in to the backend, the page's own market's sitemap is fetched automatically the first time you run QA on it, kept for the session, and QA re-runs when it lands — the report never waits for it. Or paste a sitemap.xml, or a list of the site's URLs, in **Sitemap for link suggestions** in the Page card; a pasted one always wins. With neither, only what needs no sitemap is reported, and the group says why: still fetching, could not be fetched (with the reason, and a **Try again** button), or the page's market could not be told.
  - **In a crawl:** the **Link suggestions** option (on by default) reads each site's whole sitemap — not just the pages being crawled — and keeps it, so every crawled page's report has link suggestions, and a page you QA on its own afterwards needs no second fetch. Pages per site and the path prefix still decide which pages are crawled. With the option off, a crawled page's Summary offers **Fetch sitemap**: it fetches that site's sitemap and the page again (a crawl keeps no page HTML) and re-runs its checks.
- **Rulings.** A team decision about a link ("MonoSpace 100 DX → the elevators listing is a check; MiniSpace DX High-Rise → the MiniSpace DX page passes") lives in `config/link-rulings.json`: the link text as a pattern, the target path, the verdict and a note. A ruling applies only while both still match — change the link and it is judged afresh, not excused by an old decision. The four kone.bh rulings are in the file; the matching reaches the same verdicts without them.
- **Spelling & wording:** a built-in list of common misspellings (`Commerical`); KONE product names written wrong (`TransSys` → `TranSys`) or cased wrong; a word the page spells two ways, but only where the difference is two swapped letters or a doubled one, the shape of a typo (`protects`/`projects` are both words and are never flagged); UK and US spellings mixed on one page. **There is no dictionary** — the tool ships no large assets and makes no external requests — so a one-off misspelling that is on no list is not caught; the card says so. The list and the UK/US check run on English pages only. `config/proofreading.json` adds misspellings, product names, UK/US pairs and words to ignore.
- **Lists & numbering:** FAQ questions or headings with numbers typed into the text (a fix when they skip or repeat); bullets typed as characters; a list written as separate paragraphs ("Residential elevator types include:" then one link per paragraph); sub-points flattened into their parent list (FAQ 7 on the kone.bh builders page); mixed end punctuation; typed numbers inside a numbered list; empty and single-item lists.
- **Metadata:** one row for everything wrong with the title — leading or trailing spaces, a doubled site name, more than 60 characters — with one proposed title (`Construction Elevators for Builders - KONE Corporation - KONE Bahrain` → `Construction Elevators for Builders - KONE Bahrain`); a missing or out-of-range description; stray spaces in keywords; an empty site-search (Swiftype) title; `og:url` against the canonical; a share image shown as a small `summary` card; different share images for X and the rest; an H1 broken with `<br>`, or sharing no word with the title.

Built against the real kone.bh builders page and the kone.bh sitemap (`test/fixtures/kone-bh-*`); every other real fixture — Slovenian, Italian, an Indian FAQ page, an agency mockup — comes back with no spelling or list findings.

**Fixed on the way:** a CTA module whose link sits in its own `.actions` block inside it (the kone.bh "Get in touch early" band) was reported as a call to action with no link — the check stopped reading at the first closing tag. Only a genuinely single-level container counts now.

### With a brief

Put a brief in QA's Brief box and Run QA answers one more question, first — **is everything the brief asked for actually on the page?** It is one report: the brief's findings and the page's own land in the same five categories, each labelled by where its expectation came from (*Brief*, or *Expected* for a config table or a naming rule).

That is the headline. *"All 74 items from the brief are on the page"*, or *"61 of 74 — 13 missing"*. Underneath it sit the differences, in the five groups. A group with nothing wrong says "No deviations."

Counting coverage is what makes the tool's two worst failures legible without a special rule for each. `0 of 0` is a brief that did not parse; `2 of 74` is a brief that parsed wrongly. Both used to need a bespoke guard to interpret, because a report that shows only failures cannot tell "nothing was wrong" from "nothing was checked".

**A brief it cannot read is never reported as clean.** If the parse yields no expectations, the tool says so instead of showing five green ticks — a comparison that never ran must not look like one that passed. This was a real failure: a Portuguese brief and its live page came back "No deviations" while the page carried eight defects.

**Nor is a brief it read wrongly reported as a broken page.** The same brief later came back with 78 findings, of which about three were real. A brief can parse into plenty of expectations and still have been misread — a torn row, a shifted column — and then nearly all of them fail. A real page fails some checks; it does not fail all of them. So when 90% or more of at least eight expectations come back missing, the tool says the brief was probably read wrongly and names the shape it read. It shows the findings rather than hiding them: with the coverage count on screen, the number is what explains them.

**Metadata always shows what the page carries**, brief or no brief. Each field reads as matches / differs / not on the page / not defined in the brief, so a blank brief still tells you what the page is serving. Comparison itself is word for word — only the punctuation a CMS rewrites is folded, never case.

**Three fields that are not the same field.** These were conflated, and the brief's meta title was being compared against the wrong one:

| | Read from |
|---|---|
| **Meta title** | `og:title` |
| **Page name** | the `<title>` tag |
| **Page path** | the last segment of the URL |

`og:title` was never extracted at all — the meta reader matched `name="…"`, and Open Graph uses `property="…"`. Where a template ships no Open Graph, the meta title falls back to the window title and says so as a **check**, rather than reporting every such page as missing a title. The page path is shown as its segment but compared as a whole path, so a preview host or an `.aspx` extension never registers as a difference.

**Briefs are split into rows honouring quotes.** Excel and CSV wrap a cell holding more than one paragraph in quotes and keep its newlines inside. Splitting on newlines first tears that row in half, which is what made the tool read a perfectly good table as prose and invent 74 findings from it. Rows are now parsed with the quoting rules the exports actually use.

Localization briefs arrive as a tab-separated table or as prose, and both work — the result names which shape it read and how many things it is checking. **Prose asserts nothing about structure**: a short line in a prose brief is as likely to be a stat, a CTA label or a market name as a heading, and treating every one of them as a section heading is where 39 of those 78 phantom findings came from.

Every finding is either a **break** — a real defect — or a **check**, something expected to fire on correct pages that a human should glance at. Breaks sort first, and the tally at the top reads "*2 to fix, 1 to check by eye*". The distinction exists because a comparer that cries wolf gets ignored.

**Findings are placed by their Tridion component, not just a CSS label.** A CMS preview page's `<!-- Start Component Field -->` comments already name the exact component and field a piece of content lives in ("*FAQ · Accordion/items[1]/title*"). A live production page has none of those comments — they're stripped before publish — so a `tridionComponents` mapping (in `config/work-types.json`, documented in full in `tridion-component-taxonomy.md`) reads the section's CSS classes and names the same component anyway ("*FAQ · Accordion*"). Field markers, when a page has them, always win over the CSS guess.

It works on the four jobs that produce a page to read — new page, localization, content update, keyword update. Redirect and removal are checked by following the URL, so QA says there is nothing to compare rather than inventing findings, and still checks the page on its own.

Two limits worth stating plainly:

- **The tool cannot fetch the page.** A static browser app is blocked by CORS from reading a live KONE URL, which is why the HTML is pasted or uploaded. It follows that it cannot tell you an image is *broken* — only that the brief named an asset the page does not carry. The [bookmarklet](bookmarklet.html) is the alternative to doing that by hand: paste the page URL into QA and click **Open page**, then click the bookmarklet on the tab that opens. It runs inside the KONE page itself, in your own already-authenticated browser tab — including CMS preview pages behind login that no fetch could reach anyway — and posts the markup straight back into the QA tab you were already working in, **with the brief you pasted still there**. Opening the page from QA is what makes that possible: it makes this tab the page's `window.opener`, so the capture has somewhere to report to. The bookmarklet opens and navigates nothing: the capture goes into the tab you are already working in, or it does not go and the page tells you why. Opening from Compare is required rather than a convenience — a browser gives a page no other way to reach a tab on a different site.
- **Body text is compared verbatim after normalising.** Whitespace, `&nbsp;` and curly quotes are folded, then the match must be exact. A reworded sentence is reported; whether the rewording was deliberate is a judgement left to you.

**URLs are compared as paths.** `preview.kone.in/services/index.aspx` and `www.kone.in/services/` are the same page, so the scheme, host, `.aspx`/`.html` extension, directory `index`, and trailing slash are all dropped before comparing — the query string is kept, because it can be meaningful. An environment difference is never reported; a genuinely different path still is.

**Images are matched on asset identity, not filename.** A DAM or Scene7 embed URL is often a crop of the briefed asset with a variant suffix and preset parameters, so `shutterstock2335854375` in the brief resolves to `shutterstock2335854375-1?$hero-desktop$` on the page. When no image resolves, that is a **check** rather than a break — embed URLs frequently carry none of the brief's asset name, so it is a prompt to look, not a defect.

**What the brief asks for twice, the page has to carry twice.** Every check used to ask whether something appeared *at all*, so two brief rows carrying the same line both resolved against a single occurrence and a page missing a whole component reported as complete — a real brief with two `74%` rows against a page with one came back "All 53 items from the brief are on the page". Matching is now by count, in all four categories: body copy, headings, CTAs and assets.

A shortfall is a **break** — the brief asked for content that is not all there — and the finding names where each copy was asked for, so you can open both places rather than guess which is short:

> *the brief asks for this 2 times and the page carries it 1 — Proof point, row 34; Sustentabilidade, row 51*

The reverse — the page carrying more copies than the brief asked for — is a **check**, because templates legitimately repeat copy in teasers and related-content rails.

**Some defects need no brief at all.** A link still pointing at `href="#"` and a call to action that is bare text with no link are reported from the page alone. Both were found on a real KONE page.

Anchors that are legitimately `href="#"` are left alone: back-to-top and skip links by label, accordion and tab toggles by their ARIA attributes. Add market-language labels to `compare.safeAnchorLabels` in the config.

**Findings that need no brief survive a brief that could not be read.** Placeholder links, dead CTAs, contradictory stats and a heading used twice are reported under both guards. Categories that found nothing are withheld rather than shown empty, because an empty category reads as a pass and nothing in it was checked.

**Body text is matched paragraph first, then sentence by sentence.** A brief cell holding two sentences is often rendered by the page in two separate elements, so the paragraph never appears as one continuous string. Only when the whole paragraph fails does the tool descend to sentences, which keeps a fragment from matching by accident while letting correctly-built pages pass.

Lazy-loaded images resolve to the asset rather than the loading placeholder, whichever order `src` and `data-src` appear in.

Where the comparer reads the page content from is shown above the results. If it says "body minus nav, header and footer" and the Body Text group fills with menu labels, add the template's content wrapper class to `compare.contentSelectors` in `config/work-types.json`.

**Picking which of several briefs matches a pasted page.** The comparison has always assumed one brief goes with one page — `pickBrief(candidates, html)` answers "which one" when there's more than one candidate, and never picks silently. A brief's declared URL Path or target market (resolved to a domain) against the page's own canonical URL is a near-certain signal and decides it outright when exactly one candidate matches; with no declared match, or more than one, every candidate is run through the ordinary coverage calculation above and ranked by how much of itself it finds on the page. A result always names `how` it decided (`declared-url` / `coverage` / `ambiguous` / `none`) and carries every candidate's evidence, so a close call is visible rather than resolved for you — the same shape Fill's closest-match lookup already uses. The multi-brief input in the UI is a follow-up pass; the logic and its tests ship first.

**A localization table can be read either way round, and the tool used to know only one of them.** Every localization brief handled so far was *rows = content fields, columns = markets* — a `Headline` row, a `Body` row, one cell per market. A real KONE sheet is the transpose: *rows = markets, columns = content fields* — one row per country, with its own translated header and body columns. Read against the wrong assumption, every row's first cell is a country name, never `Headline`/`Body`, so nothing was extracted and a fully correct, live-and-matching translation reported as **unreadable**. `Brief.detectOrientation` now reads a tabular brief's shape from evidence rather than a fixed label vocabulary: a column of short, distinct identifiers (a country, a language — under 30 characters, four words or fewer, no sentence punctuation) next to a column that reads as real prose is read as *markets-by-field*, with the header row itself found by which row's own cells read most like column labels rather than assumed to be whichever comes first — real sheets carry stray front matter above the real header. A configured market name corroborates when it's there; it is never required, since most real markets (Bulgaria, Croatia, Germany, ...) aren't and can't practically all be in `config/work-types.json`'s `markets` list. A shape that fits neither known orientation says so, with its reasoning, rather than guessing.

**A row that's two-thirds right must not read as entirely wrong.** Sentence-descent already existed to catch a paragraph split across page elements — but a row's status was `found` only if *every* sentence matched; anything less read identically to zero found. A market's own row-identity text (the country name, prefixed onto the row before the real copy) failing to match while the actual sentences underneath it are genuinely on the page used to report as a total miss. The ledger now has a third status, `partial`, naming exactly what's missing (*"partly found in Bulgaria — 1 of 2 sentences missing"*) rather than folding a mostly-correct row into either a clean pass or a total failure.

**Form Assembly ID — independent of the brief.** The tool reads which FormAssembly form the page carries and checks it against the country's expected one. The form is read from the page itself, whichever way it arrives: AEM's form component (`data-target-id` and the `kone.tfaforms.net/publish/<id>` script that injects the form when the page loads — the served HTML holds no form markup), a bare embed script or iframe, or FormAssembly's rendered markup (the `<form>` id, the hidden `tfa_dbFormId`, the `<id>-WRPR` wrapper). Only a page with none of those falls back to the id its `var digitalData = {...}` script names (Tridion). The id is checked from the site registry in `config/sites.json`. It reports under Structure, and is a different claim from the brief's findings — not "does the page match this brief" but "does this page carry the right country's form" — so it never inflates or dilutes the coverage count. The country is resolved from the brief's own declared `Market` row when one is present, else from the page's canonical domain (three domains — `kone.be`, `kone.ch`, `kone.ca` — carry two languages each and are told apart by the first path segment; KONE US lives at `kone.com/en-us`). A handful of campaign pages carry their own id instead of their country's default; add those to `sites.json`'s `pageOverrides` as they come up. A page whose market cannot be determined is reported as **not checked** (the id it carries is still shown), never as a silent pass. A page with no form at all reads **No forms found** — a fact, not a failure — unless a crawl's URL list named a form for it.

**AEM forms (KONE US on kone.com/en-us).** The new AEM sites use AEM's own form component, not FormAssembly: a `<form data-nc="Form" class="cmp-form">` posting to the experience fragment that defines it, `/content/experience-fragments/frontlines/<country>/<lang>/forms/<path>/_jcr_content/…koneformsubmit.json`. The tool reads each one — its **form path** (`sales-form-with-sfdc/sales-master`), the AEM site it posts to (`us/en`), the hidden lead fields (`koneCountry`, `businessType`, `leadSource`, `sourceIdentifier`, `recordTypeId`), its error redirect, reCAPTCHA v3, submit button, step count, honeypot, and the **topic** of the layout switch it sits behind (`Customer service › Invoices`); a form behind a topic is on the page, not hidden. The Forms block lists each distinct form once, with the topics it is used under. On a page with only AEM forms the Form Assembly ID row reads **AEM forms — FormAssembly 1488 not applicable**; a crawl URL list may name an AEM form path instead of a number (`https://www.kone.com/en-us/contact.html, customer-service-master-variation/master`).

**Form market** (Structure) checks each AEM form belongs to the page's market, from two fields in `sites.json`: `aemSite` (`us/en`) and `koneCountry` (`USA`). A form posting to another market's `frontlines/<cc>/<lang>` is a **fix**, a `koneCountry` other than the market's is a **fix**, forms from two AEM sites on one page are a **fix**, and a form sending no `koneCountry` at all is a **check** — confirm its leads route to the market. With no `aemSite` configured for the market (every market but US so far), it reads **not checked**. Any other form that posts somewhere is listed as an **unrecognised form**, never hidden behind "No forms found"; a GET form (the header search) is not a form.

**Link integrity** (Hyperlinks). What unpublishing leaves behind on the pages that linked to it. On publish, AEM's link checker drops a link to a page that is not published and keeps its words, so a card still says "Learn more", still shows its arrow, and goes nowhere. No crawler sees that: there is no broken link, only a missing one.

- **Dead CTA** (fix): a teaser card (`cmp-teaser`) whose "more" row has words or an arrow and no link around or inside it. It names the card's heading, its link text, its teaser ID (`kone-teaser-…`) and where it sits (header, body or footer). An `<a>` that lost only its `href` is reported once, as the card. A decorative arrow (`kone-icon-button--icon-arrow-right` with `tabindex="-1"` or inside `aria-hidden`) with no link around it, outside any card, is reported too. It is read by structure, not by the words, so it works in every language.
- **Author HTML** (optional, in the Page card): the same page from AEM author — View as published, then View Source. Cards are matched by teaser ID, and a dead card then names **the link it lost**, as the path under the site root (`maintenance-service/digital-communication-tools`), so the author folder is never needed or shown. A linked card on author that the page does not carry at all is **Link dropped on publish** (fix).
- **Internal path** (fix): an AEM content path (`/content/frontlines/…`, `/content/experience-fragments/…`) or an author-host URL on a published page, read over the whole page — header and footer links, hreflang alternates, and the language selector's `data-locales`. Not flagged: `/content/dam/` assets, `/etc.clientlibs/`, `jcr:content` and `_jcr_content` endpoints, any path with a `:`, and other `data-*` settings such as `htmlPath`. On an author or Tridion preview build these are expected, and QA says so once.
- **Not in sitemap** (check): with a sitemap, a link to a site page the sitemap does not list — it may be unpublished, or new and not in the sitemap yet. A sitemap that lists pages by their content path (`/content/frontlines/mo/en/…`) is read as the short form the site serves (`/en-mo/…`).
- **AEM publish (test site)**: a page whose canonical is on the AEM test site (`prod-corp-publish.kone.com`) is labelled so, not as production.
- **Export findings (JSON)**, under the tally: the page, build and date, then every finding with its field, severity (fix or check), area, card heading, link text, teaser ID, target, href and note — or "No deviations". It is built and saved in the browser; nothing is sent.

The Macao card in `test/fixtures/kone-mo-test-dead-card.html` is real; the author card, the header link, the `data-locales` shape and the Macao sitemap in the tests are made up, and labelled so, until real ones are shared.

**Form accessibility** (Structure, check): a field a visitor fills in with no `<label for>`, wrapping `<label>` or `aria-label(ledby)`, and an empty `<legend>`, once per distinct form. The real US contact page has empty legends on every form.

**AEM page checks for a market on a shared domain.** **Cross-market link** (Hyperlinks, check): on a KONE US page, a link to another path on kone.com — `/en-in/…`, `/global/…` (the corporate site; the header's "KONE global" item is one) — grouped per destination; hreflang alternates are not links. **Header/footer market** (Structure, fix): the shared header and footer must be the market's own — the search overlay's `data-search-country` / `-language`, where the header and footer KONE logos link, and the language button (`US - EN`); markers not found are not graded.

- **Each form, in the Page card:** its id and where it was read from, how it arrives (AEM component, embed script, iframe, markup), where it sits on the page and its anchor (`#form-assembly` on kone.ae), and — when the rendered markup is there, as in a pasted outerHTML from Inspect — the host it posts to, its version (`tfa_dbVersionId`), title (`h3.wFormTitle`), language (`data-language` and the `localization-xx_XX.js` file), the submit button and the CAPTCHA.
- **Wiring.** The parts of one form must name the same form: the `<form>` id, `tfa_dbFormId` and the `-WRPR` wrapper, or AEM's `data-target-id` and its publish script. Any that differ is a fix, each part named. A page whose `digitalData` names a different form from the one it embeds is a check.
- **Expected form per URL.** A crawl's URL list takes an optional form id after each URL — `https://www.kone.ae/contact/, 752` (comma, tab or space; a header line is skipped). It is checked instead of the market's id: a different form, or no form, is a fix. The crawl table shows each page's form id, and the CSV adds the expected id, embed type, id source, post host, version, title, language, submit button and CAPTCHA. With no brief it reads the market from the page's own host (a preview host counts as its live market) and, in Analyse, surfaces as a suggestion — *"this brief declares a Form component for Italy; Italy pages are expected to carry id 733"* — rather than a check, since there is no real page there to check it against.

### Generate a brief

The other direction: a built page — or an agency's HTML mockup, or the mock page Analyse built — in, and **Generate brief** writes the brief that describes it. For re-briefing a page into another market, for handing a translator a source of truth, or simply for a page whose brief was never kept.

It reads the page's own metadata, section headings, copy, assets and internal links, and writes them out in the order the page renders them — in the same format the comparison reads, so the draft lands in the **Brief** box ready to edit — and Run QA then checks the page against it. Headings become `[n.m]` markers, assets become `AEM Assets - <name>`, and only links on the page's own host are briefed.

**It never invents.** A field the page does not carry produces no row at all, rather than an empty one — an empty `Keywords` row would read as *"the brief asked for nothing here"*, which is a different claim from *"the page defines nothing here"*. An asset whose name cannot be read out of its URL is reported in the results pane rather than guessed at. Headings the template stamps in with `display:none` are skipped, and a link into the CME is never briefed: that is a defect the comparer reports on the page itself, and briefing it would ask the next page to reproduce the bug.

**Page → brief → QA is a round trip, and it is the test.** Generate a brief from a page, compare it back against that same page, and nothing the generator wrote should fail to match. Two fixtures assert exactly that. What the round trip does *not* have to explain is the page's own defects — a missing H1, a field published empty, a CME link — which exist whether or not anyone wrote a brief, and are excluded by `fromBrief`.

**Component-mapped field tables.** The plain draft above is what the comparison actually reads, untouched. Alongside it, the results pane shows the same page read a second way — through the shared model Analyse's mock page already uses — laid out the way a person writes a Tridion content brief by hand: one card per component, headed by how it was identified (`HeroBanner (Component Field marker)` on a CMS preview page, `HeroBanner (.hero-banner-wrapper › CSS-class match)` on a live one, or `hero (read from page structure — no named component identified)` on a page with neither, from `config/tridion-taxonomy.json`'s real component/field-slot data), a Field slot | Content table in the component's own documented order, an image placeholder wherever it carries one, and any quoted text flagged *do not paraphrase*. Content that fits no documented slot — a stat row or a bullet list built from bare `<div>`s, which no `<p>`/`<li>`-only reading ever sees — is never dropped or forced into the wrong field: it lands in its own **Unmapped content** block, always shown. An **Open items** section below it collects both the component-placement failures and any literal `to be aligned with KONE`/`to confirm`/`TBD`-style note already in the text, never invented. Verified against a real eleven-page agency mockup the tool has never seen a KONE class name or Tridion marker in — the generic tier that makes this work on any pasted page, not only KONE's own markup.

## Briefs as files

**Upload brief** accepts `.docx`, `.xlsx`, `.csv`, `.txt` and `.md`. Word and Excel files are ZIP containers and are read with the browser's native `DecompressionStream` — no library, so the project still has zero dependencies.

Word tables and spreadsheets come out **tab-separated**, which is the shape the localization and keyword playbooks already parse, so a spreadsheet brief feeds them unchanged. Old binary `.doc`/`.xls` cannot be read and say so; re-save as `.docx`/`.xlsx`.

Pasted-from-Word briefs are checked for paste damage — bullets that arrived as literal `●` characters, leftover `mso-list` markup, mixed smart and straight quotes. These are reported as **brief quality** notes above the results, because the brief is what is malformed, not the page.

**A cell holding more than one paragraph now survives the trip out of the spreadsheet.** Excel's Alt+Enter keeps a multi-paragraph cell's line break as a literal character in the cell text, and the tab-separated text `readXlsx` emits used to pass that newline straight through with no quoting at all — so the row-splitter downstream, which only protects a newline from ending a row when it sits inside `"…"` quotes the way a real CSV/Excel export already quotes it, tore the row apart at the blank line. A real 27-row localization sheet came out as 63 rows, every multi-paragraph translation split and misaligned. `readXlsx` now quotes a cell containing a newline, tab or `"` on the way out, the same escaping the row-splitter already expects.

## Running it

```
npm start            # the tool at http://localhost:3600
npm test             # the unit tests
npm run test:e2e     # the browser tests (needs: npm install, npx playwright install chromium)
npm run lint         # the code-style check (needs: npm install)
```

The tool itself has no dependencies and no build step: `npm start` works on a fresh clone. It has to be *served* rather than opened from disk, because the playbooks are fetched at runtime and browsers block `fetch` over `file://`. The page itself needs no backend: with none configured it is paste and bookmarklet only, as it always was.

## Development

**Every pull request runs the tests.** `.github/workflows/test.yml` runs the code-style check and the unit tests on Node 20 and 22, and the browser tests on Node 22. (Node 20 or newer is needed for the tests: reading `.docx` and `.xlsx` briefs uses a decompression format older Node versions lack. Browsers have it.) The packages in `devDependencies` (ESLint, Playwright) are for those checks only; nothing the tool or the backend runs depends on them, and deploying installs nothing.

**Unit tests** (`test/*.test.js`) load the same files the browser does and run them in Node. Fixtures are real KONE pages and briefs first; a made-up case is labelled as one.

**Browser tests** (`test/e2e/`) drive the real tool in a real browser against the real backend code and stand-in KONE sites, all on localhost (`harness.js` says what each port is). One spec per area in `specs/`; `npm run test:e2e -- crawl` runs only the specs whose file name contains "crawl". A Content-Security-Policy violation or an uncaught page error in any spec fails the run.

**Code style.** The tool is plain ES5 scripts that run unbuilt in the browser, and the linter parses them as ES5 on purpose: syntax a browser would need a build step for is an error (`eslint.config.js`).

**Security headers.** `vercel.json` sends a Content-Security-Policy (scripts from this site only, connections to this site and the backend only), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy` with every file, and `serve.js` sends the same locally. So no page may carry an inline `<script>` or an `onclick=`: page scripts are files (`gate.js`, `login.js`, `bookmarklet.js`). If the backend moves, its address changes in two places — `config/backend.json` and the policy's `connect-src` in `vercel.json` — and `test/site.test.js` fails until they agree.

**What is published.** The site is the repo's files served as they are, so `.vercelignore` keeps `test/`, `scripts/`, `.github/` and the Markdown files out of it, and `vercel.json` redirects `/backend/` away. `backend/` and `config/` are not ignored, because the backend project deploys from this same repo and needs both.

**Releasing.** `npm run version:set -- 2026-11-11a` sets the build string on every script tag of every page (`npm run version:set` alone prints the current one). Add the release to `CHANGELOG.md`. Merging to `main` deploys the tool; the backend project redeploys from `main` too.

Design notes that explain *why* parts of the tool work the way they do are in [`docs/design-notes.md`](docs/design-notes.md).

## The backend

`backend/` is a small service that fetches live KONE pages, sitemaps and link statuses for QA — Node core only, no dependencies, deployed as **its own Vercel project** from this same repo. It does no judging: it fetches, and the browser runs the checks.

| Endpoint | Does |
|---|---|
| `GET /api/health` | `{ ok, configured }` |
| `POST /api/login {password}` | the shared password → a signed session token (12 h) |
| `GET /api/session` | is this token still good |
| `POST /api/fetch {url}` | one KONE page: status, final URL, redirects, certificate, HTML |
| `POST /api/discover {site, perSiteLimit, pathPrefix}` | a site's URLs, from its robots.txt and sitemaps |
| `POST /api/sitemap {url}` | the URLs in one sitemap |
| `POST /api/link-status {urls}` | up to 40 links, any public host, status only — the body is never read |

**What it will fetch.** Page bodies and sitemaps come only from KONE: a host that is a domain in `config/sites.json` (or `kone.com`), or a subdomain of one — the backend reads the same file the browser does, so adding a market there is what makes it crawlable. Only `http`/`https` on ports 80 and 443, no credentials in a URL, no bare IP addresses. Every host is resolved first and refused if any of its addresses is private, loopback, link-local, CGNAT or multicast (IPv4, IPv6 and IPv4-mapped forms alike), and the connection goes to the address that was checked, so a DNS answer that changes in between cannot slip past. Redirects are followed by hand, at most ten, each hop checked again and timed, and a loop is stopped the moment it comes round; a page that redirects off KONE stops there, with no body. Ten seconds to the first byte, fifteen in all, 4 MB per page. It identifies itself honestly (`WCM-Helper-QA/1.0`) and never logs a page or the password.

**Sign-in.** One shared password, no user names. Once `config/backend.json` names a backend, the whole tool sits behind it: `login.html` asks for the password, the backend checks it (constant-time, with a pause after a wrong one and a lock-out after five), and hands back a signed token that every call carries. The token is kept in the browser for 12 hours; **Sign out** in the sidebar drops it. The page's own code is public in this repository, so what the password truly protects is the fetching. If the backend is down, nobody can get in. A backend with no password set refuses everyone rather than running open.

**Deploying it** — once:

1. In Vercel, create a second project from this repository, with **Root Directory** `backend`.
2. Set its environment variables: `WCM_PASSWORD` (the team's password), `WCM_SESSION_SECRET` (32 or more random characters — `openssl rand -hex 32`), and `ALLOWED_ORIGINS` (WCM Helper's own URL, comma-separated if more than one; `*` stands for one run of host-name characters, so `https://wcm-helper-*-nit-repos-projects.vercel.app` covers every preview build).
3. Put the backend's URL in `config/backend.json` as `url`, and deploy the tool.

To run it locally: `WCM_PASSWORD=… WCM_SESSION_SECRET=… node backend/server.js` serves the same routes on :3700, and setting `devUrl` in `config/backend.json` to `http://localhost:3700` points the tool at it while it is served from localhost.

**Still out, permanently** — whatever the backend can reach: submitting forms, testing where a form routes, observing consent banners or tags firing, rendering pages across breakpoints, Core Web Vitals, and anything inside a cross-origin iframe.

**Which build am I looking at?** The sidebar says, under the wordmark — `BUILD 2026-09-11A`. It is worth knowing, because a deployed page that looks current can still be running older code: the shell comes from `index.html` and the behaviour comes from separate `.js` files, and a browser can hold an old copy of any one of them. So every script is referenced with the version on its URL (`<script src="compare.js?v=2026-09-11a">`) — a changed query is a different URL, which no cache can satisfy from the old entry — and `app.js` reads that same value back out of its own `src` to display it. One string, set on every tag by `npm run version:set`, and what the sidebar shows is necessarily the file that ran. `vercel.json` sets `Cache-Control: public, max-age=0, must-revalidate` for the one file the query strings cannot protect, `index.html` itself.

**On Vercel, use the branch alias.** A URL like `wcm-helper-<hash>-<team>.vercel.app` is a *per-deployment* URL, frozen to the commit that built it — it will never show anything newer however many times it is reloaded. The alias that follows the newest build on a branch is the `-git-<branch>-` one, which is the link the Vercel bot posts on the pull request. If the two ever disagree, the sidebar stamp settles it.

## The six playbooks

| Job | Needs | Where the work happens |
|---|---|---|
| **Redirect** | source URL(s), destination URL(s) | AEM: ACS Commons Redirect Manager. Tridion: a redirect component in Building Blocks, or the source page's metadata |
| **Page removal** | page(s) to remove, replacement URL | The page is unpublished — it stays in the CMS — and its old URL is redirected to whatever supersedes it |
| **Content update** | target URL, what to change | The page's component. Covers copy, images, links, and components added, removed or moved |
| **New page** | URL path, meta title, meta description, section content | Page created from a template, then built section by section down the brief |
| **Keyword update** | page(s), primary keyword each | The keyword field is set from a mapping sheet — title, description and copy are left alone |
| **Localization** | target market site, page path, localized content | The English master already exists — each component's text is replaced with the market's own language |

Everything lives in `config/work-types.json`: the signals that identify each job, the fields it needs, and its step-by-step recipe per CMS. Adding a job, or fixing a recipe, is a JSON edit — `engine.js` knows how to match, not what to match.

## Two things worth knowing

**CMS detection reads the site URL only, and AEM is the exception.** The estate is mid-migration and most of it is still Tridion, so a market is treated as AEM only once it is listed in `aemMarkets` — currently `.in`, `.ae`, `.us`, `.fr`. Everything else is Tridion. **Add a market to that list when it migrates.** A page ending `.aspx` is Tridion whatever market it sits on, which is what an un-migrated page on an otherwise-migrated site looks like.

**A brief naming several markets is resolved per market, not from the first URL.** A redirect or removal sheet can legitimately cover more than one country's pages, and reading the CMS off `hostOf(urls[0])` alone used to judge every market after the first by whichever happened to be listed first. Each distinct host is now resolved on its own; markets that agree still get one answer, markets that split resolve to `Mixed` and hold the brief as not ready until a platform is chosen for the market being actioned. A localization brief that names its markets as column headers and carries no site URL at all resolves the same way, from the target market's configured domain in `config/work-types.json`'s `markets` list.

**A count is not the same as a presence.** A redirect need used to be satisfied by "two site URLs exist somewhere in the brief" — true the moment any one row was complete, so a ten-row sheet with seven rows missing a destination still reported ready. Needs that are inherently per-row are checked per row now.

Assets now live in Adobe DAM whichever CMS serves the page, so a `adobecqms.net` or `/content/dam/` link never counts as evidence — a Tridion brief full of AEM DAM links is still a Tridion brief.

**Every call shows its working.** Each classification carries the signals that produced it and their weights, so you can check the tool rather than trust it. The same brief always analyses identically. When nothing clearly identifies a brief, it says so instead of guessing, and the work type and CMS can both be set by hand.

**A confident call needs real evidence, not just a positive score.** A country-by-country rollout-tracking sheet — no content brief at all — used to classify as `content-update`, confident, off a single weight-1 hit: the word "update" appearing once in a column header, with every other playbook scoring 0. Beating the runner-up isn't enough on its own any more; the winning score also has to clear `classification.minConfidentScore` in `config/work-types.json` (2, by default) — a lone weak (weight-1) signal is not enough, the way a lone structural or strong signal already was.

## Structure

```
index.html                    UI, two tabs — Analyse, QA (pasted page, Live URL, crawl, site script)
login.html, login.js          the password page, once a backend is configured
bookmarklet.html, .js         the bookmarklet's install page
site-scan.html, .js           the site script's install page: a bookmarklet and the same code for the console
site-scan-snippet.js          the site script itself, run on a site behind sign-in: reads, never judges
sitescan.js                   a site script's file judged page by page with qa.js: crawl rows, link integrity
gate.js                       hides the tool until the sign-in is checked
app.js                        renders what the modules return — no analysis of its own
backend-client.js             the browser's one way to the backend: sign-in, fetch, crawl, link status
brief.js                      one parse shared by the others: rows, sections, markets, target
engine.js                     classify → detect CMS → check needs → return steps
compare.js                    read the page → read the brief → diff → group by category
filler.js                     each market's text out of a brief, markup carried across — fills the mock page
readers.js                    .docx / .xlsx / .csv → text, with no dependencies
page-model.js                 one neutral component model, from a brief or from a page
mock-page.js                  draws the page-model.js model as a sandboxed HTML preview
qa.js                         QA a page: the framework's checks, the title format, and the brief comparison when given one
linkmatch.js                  links against the site's sitemap: suggested destinations, relevance, rulings
proof.js                      the proofreading pass: spelling, lists and numbering, metadata
config/work-types.json        the six playbooks, the compare settings, the market list
config/mock-components.json   the render-type vocabulary page-model.js infers components into
config/tridion-taxonomy.json  real Tridion component names → their documented field slots
config/sites.json             the site registry: market, domain, Form Assembly ID, accepted site names,
                               areas and frontlines for the crawl picker
config/backend.json           where the backend is — empty means none, and no sign-in
config/link-rulings.json      the team's decisions about where particular links should go
config/proofreading.json      additions to the built-in misspellings, product names and UK/US pairs
backend/                      the live-fetch service: lib/guard.js (what may be fetched), lib/fetcher.js,
                               lib/sitemap.js, lib/auth.js, lib/handlers.js (the routes); api/index.js
                               for Vercel, server.js for plain Node
test/*.test.js                the unit tests, one file per module — real briefs and real KONE pages
                               as fixtures (test/fixtures/), made-up cases labelled as such
test/site.test.js             the deployed site's own rules: no inline script, the security policy,
                               one build string, what is published
test/e2e/                     the browser tests: harness.js (the tool, the backend and stand-in KONE
                               sites on localhost), run.js, and one spec per area in specs/
scripts/set-version.js        sets the build string on every script tag
eslint.config.js              the code-style check
.github/workflows/test.yml    runs lint, unit and browser tests on every pull request
vercel.json, .vercelignore    the site's response headers, and what is left out of it
docs/design-notes.md          why parts of the tool work the way they do
CHANGELOG.md                  what changed, release by release
serve.js                      local static server, sending the deployed site's headers
```
