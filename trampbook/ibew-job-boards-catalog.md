# IBEW Local Job Board Catalog

**Generated:** 2026-07-22
**Source:** IBEW Tramp Workbook PWA locals database (MySQL via Drizzle ORM)
**Total locals in DB:** 764
**Locals with job board URLs:** 314
**Valid boards cataloged:** 244
**Junk/spam URLs excluded:** 70

---

## Data Sources

1. **National IBEW API** (`ibewapp.org/ludSearch/DataIO.ashx`) — The official IBEW directory API. Provides local numbers, cities, states, addresses, website URLs, and trade classifications per local. Used to populate the 764-locals database.

2. **Website scraping** (`scripts/scrapeAllIBEWLocals.mjs`) — Scrapes each local's website homepage to find links containing "job", "dispatch", "referral", "workingsystems", "unionactive", etc. The job board URL is the first matching link found. This process is imperfect — 70 URLs are junk (news articles, social media, CSS files, etc.).

3. **National IBEW Job Board** (`ibew.org/jobs-board/`) — JavaScript-rendered district-level board. Links out to individual local boards. Not a scrape target itself but useful as a directory.

---

## Platform Breakdown

| Platform | Count | Description |
|----------|-------|-------------|
| UnionActive | 61 | Legacy ColdFusion platform. Server-rendered HTML with tables/panels. Most common. |
| WorkingSystems | 12 | Server-rendered tables. Use `?contentonly=T` for clean HTML. |
| WSI JobRef | 10 | Legacy WSI job referral system. `jobref.dll` / `jobrefisapi.dll`. |
| UnionWorx | 4 | Modern React-based cloud platform. JS-rendered. May have API endpoints. |
| WordPress/Webflow | ~30 | Various CMS-based pages. Mix of static and JS-rendered. |
| Facebook | 2 | Only posts jobs on Facebook. Very hard to scrape. |
| Google Sheets | 1 | Public view-only spreadsheet. Scrape via CSV export. |
| NepConnect | 1 | Members-only platform. Requires login. |
| Custom/Unknown | ~62 | Unique local websites. Need individual evaluation. |
| IBEW National (fallback) | 51 | National directory URL assigned when no local board found. Not a real local board. |

---

## Access Summary

| Access Level | Count |
|-------------|-------|
| Public | 157 |
| Unknown (needs review) | 62 |
| Semi-public | 20 |
| Members-only | 1 |
| Login required for full access | 2 |
| Public (read-only) | 1 |
| Login required | 1 |

---

## Scrape Approach Recommendations

### Tier 1: Easy (static HTML, cheerio/fetch)

- **UnionActive** (61 locals): Server-rendered CFM pages. Parse with cheerio. Tables/panels with job info.
- **WorkingSystems** (12 locals): Server-rendered tables. Use `?contentonly=T` for clean HTML payload.
- **WSI JobRef** (10 locals): Similar to UnionActive but older. Fetch + cheerio.

### Tier 2: Medium (JS-rendered, needs headless browser)

- **UnionWorx** (4 locals): React SPA. Use Playwright/Puppeteer. Check for API endpoints.
- **IBEW National** (51 locals): JS-rendered district-level. Not local job listings. Limited scraping value.

### Tier 3: Hard/Impossible

- **Facebook** (2 locals): Aggressive anti-bot. Use Facebook API (limited) or not worth it.
- **NepConnect** (1 local): Login wall. Not scrapable without credentials.

### Tier 4: Needs Manual Review (62 locals)

- Custom-built local websites, unknown render methods. Must check each individually.

---

## Robots.txt / ToS Notes

- **Most IBEW local websites** have no robots.txt or allow crawling. Sample: ibewlocal15.org allows all bots. ibew104.org blocks only calendar calendar spam paths.
- **WorkingSystems** — No robots.txt found (404). No explicit crawl restrictions.
- **UnionWorx** — No robots.txt found. Likely fine to scrape responsibly.
- **ibew.org** — No robots.txt found. National site. Rate limit appropriately.
- **Facebook** — ToS explicitly prohibits scraping. Do not scrape.
- **Google Sheets** — Google ToS applies. Respect rate limits.

**General guideline:** All public job board information is intended for wide dissemination. Respectful scraping (1-2 second delays, reasonable hours, identifiable user-agent) is unlikely to trigger issues. Always check per-site robots.txt before deploying automated scrapers.

---

## Key High-Value Locals (top boards by platform/activity)

See the full CSV for detailed per-local information.

## Files

- `ibew-job-boards-catalog.csv` — All 244 boards with full metadata
- `ibew-job-boards-catalog.json` — Machine-readable version with platform summaries
- `locals-with-jobboards.json` — Raw database dump of all 314 locals with jobBoardUrl
