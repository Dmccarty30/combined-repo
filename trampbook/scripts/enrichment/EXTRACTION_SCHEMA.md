# Extraction schema for locals_data.json enrichment

## Output file
Write JSON array to the path given in your goal. One object per local researched.

```json
{
  "localNumber": 683,
  "updates": {
    "state": "OHIO",
    "city": "COLUMBUS",
    "address": "...",
    "email": "...",
    "phone": "...",
    "website": "https://...",
    "bookSignReq": "...",
    "signBook2": "...",
    "dispatchInfo": "...",
    "signResignInfo": "https://... or text",
    "resignDates": "10th - 16th",
    "resignProcedure": "...",
    "referralPolicies": "https://... or text",
    "outsideAgreements": "https://... or text",
    "jobBoard": "https://... preferred",
    "jobLine": "phone or url"
  },
  "sources": ["https://...", "tavily:query"],
  "confidence": "high|medium|low",
  "notes": "what could not be found"
}
```

## Rules
1. ONLY include keys in `updates` that are currently EMPTY on the worklist (`missing` array). Do not overwrite existing filled fields.
2. Prefer full absolute https URLs for website, forms, PDFs, job boards.
3. Use official local hall sites when possible. Reject train/JATC-only pages unless lifestyle has no hall site.
4. For bookSignReq: how a traveler first gets on books (IN PERSON / LOI / ONLINE / PHONE + requirements).
5. signBook2: Book 2 traveler specifics if distinct.
6. resignDates: calendar window like "10th - 16th" or quarterly.
7. jobBoard: best URL for open calls, NOT just homepage if a jobs subpage exists.
8. jobLine: recorded phone line if any.
9. If field truly not found, omit it; note in `notes`.
10. Fix known typos only when contact fields empty: CORNITH→CORINTH etc only if filling city.
11. website field should be clean URL (https://www.example.org) not "Local Name (example.org)" branding text when you can improve an empty website; if website already set as www. without scheme you MAY still set cleaned URL only if website is in missing.

## Tooling (Windows — REQUIRED setup)
```bash
# Tavily (isolated tool env — NEVER use hermes venv python for tvly)
export PATH="/c/Users/david/AppData/Roaming/uv/tools/tavily-cli/Scripts:/c/Users/david/.local/bin:$PATH"
unset PYTHONPATH
set -a; source /c/Users/david/AppData/Local/hermes/profiles/tank-top-tony/.env; set +a

tvly search "IBEW Local 683 hall Columbus address phone" --depth advanced --max-results 5 --json
tvly extract "https://example.org/referral" --json

# Crawl4AI (hermes venv)
export PY=/c/Users/david/AppData/Local/hermes/hermes-agent/venv/Scripts/python.exe
# Script pattern below
```

Crawl4AI single page:
```python
import asyncio, json
from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig, CacheMode

async def crawl(url):
    browser = BrowserConfig(headless=True, text_mode=True)
    conf = CrawlerRunConfig(cache_mode=CacheMode.BYPASS, page_timeout=45000, word_count_threshold=10)
    async with AsyncWebCrawler(config=browser) as c:
        r = await c.arun(url, config=conf)
        md = r.markdown.raw_markdown if hasattr(r.markdown,'raw_markdown') else str(r.markdown)
        return {"ok": r.success, "url": r.url, "md": (md or '')[:12000], "links": r.links}

asyncio.run(...)
```

## Workflow per local
1. Read worklist entry: known phone/email/website_url/missing.
2. If no website: `tvly search` "IBEW Local {N} {city} {state} official website"
3. `tvly map` or search site for: referral, books, resign, out of work, dispatch, job calls, job board
4. Crawl4AI or tvly extract those pages
5. Extract fields; write object
6. After all locals, write full JSON array file; report count high/med/low confidence
