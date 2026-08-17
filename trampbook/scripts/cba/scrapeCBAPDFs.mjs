/**
 * CBA PDF Scraper — Scrapes all 141 IBEW local websites for:
 * - CBA (Collective Bargaining Agreement) PDFs
 * - Working agreements / Inside/Outside agreements
 * - Wage schedules / rate sheets
 * - Storm agreements
 * - Bylaws
 * 
 * Strategy:
 * 1. Hit each local's website
 * 2. Look for links to common CBA-related pages (agreements, contracts, resources, members)
 * 3. Follow those links and find PDF downloads
 * 4. Download PDFs and extract text
 * 5. Upload extracted text to RAG system
 */

import fs from 'fs';
import path from 'path';
import { JSDOM } from 'jsdom';

const LOCALS = JSON.parse(fs.readFileSync('/tmp/all_locals_websites.json', 'utf8'));
const OUTPUT_DIR = '/tmp/cba_pdfs';
const RESULTS_FILE = '/tmp/cba_scrape_results.json';
const PROGRESS_FILE = '/tmp/cba_scrape_progress.txt';

// Create output directory
if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR, { recursive: true });

// Keywords that indicate CBA/agreement pages
const PAGE_KEYWORDS = [
  'agreement', 'contract', 'cba', 'collective', 'bargaining',
  'wage', 'scale', 'rate', 'schedule',
  'resource', 'document', 'download', 'member',
  'bylaws', 'constitution', 'working-rules', 'working_rules',
  'storm', 'emergency', 'mutual-aid',
  'outside-line', 'inside-wiremen', 'linemen', 'journeyman',
  'neca', 'ibew-neca'
];

// Keywords that indicate a PDF is CBA-related
const PDF_KEYWORDS = [
  'agreement', 'cba', 'contract', 'wage', 'scale', 'rate',
  'schedule', 'storm', 'bylaws', 'working', 'rules',
  'outside', 'inside', 'linemen', 'wiremen', 'journeyman',
  'neca', 'ibew', 'classification', 'apprentice', 'foreman',
  'per-diem', 'perdiem', 'subsistence', 'benefit', 'pension',
  'annuity', 'nebf', 'health', 'welfare'
];

const results = [];
let processed = 0;

async function fetchWithTimeout(url, timeout = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      redirect: 'follow'
    });
    clearTimeout(timer);
    return res;
  } catch (e) {
    clearTimeout(timer);
    throw e;
  }
}

function normalizeUrl(href, baseUrl) {
  try {
    if (!href) return null;
    if (href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return null;
    if (href.startsWith('//')) return 'https:' + href;
    if (href.startsWith('/')) return new URL(href, baseUrl).href;
    if (!href.startsWith('http')) return new URL(href, baseUrl).href;
    return href;
  } catch {
    return null;
  }
}

function isRelevantLink(text, href) {
  const combined = (text + ' ' + (href || '')).toLowerCase();
  return PAGE_KEYWORDS.some(kw => combined.includes(kw));
}

function isPDFLink(href, text) {
  if (!href) return false;
  const lower = href.toLowerCase();
  const textLower = (text || '').toLowerCase();
  // Direct PDF link
  if (lower.endsWith('.pdf')) return true;
  // PDF in URL params
  if (lower.includes('.pdf')) return true;
  // Text says PDF
  if (textLower.includes('pdf') || textLower.includes('download')) return true;
  return false;
}

function isCBARelatedPDF(href, text) {
  const combined = ((href || '') + ' ' + (text || '')).toLowerCase();
  return PDF_KEYWORDS.some(kw => combined.includes(kw));
}

async function getPageLinks(url) {
  try {
    const res = await fetchWithTimeout(url);
    if (!res.ok) return { links: [], pdfs: [] };
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return { links: [], pdfs: [] };
    }
    const html = await res.text();
    const dom = new JSDOM(html);
    const doc = dom.window.document;
    const anchors = doc.querySelectorAll('a[href]');
    
    const links = [];
    const pdfs = [];
    
    for (const a of anchors) {
      const href = normalizeUrl(a.getAttribute('href'), url);
      if (!href) continue;
      const text = a.textContent?.trim() || '';
      
      if (isPDFLink(href, text) && isCBARelatedPDF(href, text)) {
        pdfs.push({ url: href, text, source: url });
      } else if (isRelevantLink(text, href)) {
        links.push({ url: href, text });
      }
    }
    
    return { links, pdfs };
  } catch (e) {
    return { links: [], pdfs: [] };
  }
}

async function downloadPDF(url, localNumber) {
  try {
    const res = await fetchWithTimeout(url, 30000);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    // Verify it's actually a PDF
    if (!contentType.includes('pdf') && !url.toLowerCase().includes('.pdf')) {
      // Check first bytes
      const buffer = Buffer.from(await res.arrayBuffer());
      if (!buffer.slice(0, 5).toString().startsWith('%PDF')) return null;
      const filename = `local_${localNumber}_${Date.now()}.pdf`;
      const filepath = path.join(OUTPUT_DIR, filename);
      fs.writeFileSync(filepath, buffer);
      return filepath;
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 100) return null; // Too small to be a real PDF
    const filename = `local_${localNumber}_${path.basename(new URL(url).pathname).replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const filepath = path.join(OUTPUT_DIR, filename.endsWith('.pdf') ? filename : filename + '.pdf');
    fs.writeFileSync(filepath, buffer);
    return filepath;
  } catch {
    return null;
  }
}

async function scrapeLocal(local) {
  const { localNumber, website } = local;
  const localResult = { localNumber, website, pdfs: [], pages: [] };
  
  try {
    // Step 1: Get the homepage links
    const { links: homeLinks, pdfs: homePDFs } = await getPageLinks(website);
    localResult.pdfs.push(...homePDFs);
    
    // Step 2: Follow relevant links (max 10 per local to avoid going too deep)
    const visited = new Set([website]);
    const toVisit = homeLinks
      .filter(l => {
        try {
          const u = new URL(l.url);
          const base = new URL(website);
          return u.hostname === base.hostname || u.hostname.includes(base.hostname.replace('www.', ''));
        } catch { return false; }
      })
      .slice(0, 10);
    
    for (const link of toVisit) {
      if (visited.has(link.url)) continue;
      visited.add(link.url);
      
      const { links: subLinks, pdfs: subPDFs } = await getPageLinks(link.url);
      localResult.pdfs.push(...subPDFs);
      localResult.pages.push({ url: link.url, text: link.text, pdfCount: subPDFs.length });
      
      // Go one more level deep for pages that look very promising
      const deepLinks = subLinks
        .filter(l => {
          try {
            const u = new URL(l.url);
            const base = new URL(website);
            return (u.hostname === base.hostname || u.hostname.includes(base.hostname.replace('www.', ''))) && !visited.has(l.url);
          } catch { return false; }
        })
        .slice(0, 5);
      
      for (const deepLink of deepLinks) {
        if (visited.has(deepLink.url)) continue;
        visited.add(deepLink.url);
        const { pdfs: deepPDFs } = await getPageLinks(deepLink.url);
        localResult.pdfs.push(...deepPDFs);
      }
    }
    
    // Step 3: Deduplicate PDFs
    const seen = new Set();
    localResult.pdfs = localResult.pdfs.filter(p => {
      if (seen.has(p.url)) return false;
      seen.add(p.url);
      return true;
    });
    
    // Step 4: Download PDFs (max 10 per local)
    const downloaded = [];
    for (const pdf of localResult.pdfs.slice(0, 10)) {
      const filepath = await downloadPDF(pdf.url, localNumber);
      if (filepath) {
        downloaded.push({ ...pdf, filepath });
      }
    }
    localResult.downloaded = downloaded;
    
  } catch (e) {
    localResult.error = e.message;
  }
  
  return localResult;
}

// Process locals in batches of 5 for parallelism
async function main() {
  console.log(`Starting CBA PDF scrape for ${LOCALS.length} locals...`);
  const startTime = Date.now();
  
  const BATCH_SIZE = 5;
  for (let i = 0; i < LOCALS.length; i += BATCH_SIZE) {
    const batch = LOCALS.slice(i, i + BATCH_SIZE);
    const batchResults = await Promise.all(batch.map(scrapeLocal));
    results.push(...batchResults);
    processed += batch.length;
    
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    const pdfCount = results.reduce((sum, r) => sum + (r.downloaded?.length || 0), 0);
    const progress = `[${elapsed}s] ${processed}/${LOCALS.length} locals processed, ${pdfCount} PDFs downloaded`;
    console.log(progress);
    fs.writeFileSync(PROGRESS_FILE, progress);
    
    // Save intermediate results
    fs.writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 2));
    
    // Small delay between batches to be polite
    await new Promise(r => setTimeout(r, 1000));
  }
  
  // Final summary
  const totalPDFs = results.reduce((sum, r) => sum + (r.downloaded?.length || 0), 0);
  const localsWithPDFs = results.filter(r => r.downloaded?.length > 0).length;
  const totalFound = results.reduce((sum, r) => sum + (r.pdfs?.length || 0), 0);
  
  console.log('\n=== SCRAPE COMPLETE ===');
  console.log(`Total locals: ${LOCALS.length}`);
  console.log(`Locals with PDFs found: ${localsWithPDFs}`);
  console.log(`Total PDF links found: ${totalFound}`);
  console.log(`Total PDFs downloaded: ${totalPDFs}`);
  console.log(`Time: ${((Date.now() - startTime) / 1000).toFixed(0)}s`);
  
  fs.writeFileSync(RESULTS_FILE, JSON.stringify(results, null, 2));
  fs.writeFileSync(PROGRESS_FILE, `COMPLETE: ${totalPDFs} PDFs from ${localsWithPDFs} locals`);
}

main().catch(e => {
  console.error('Fatal error:', e);
  process.exit(1);
});
