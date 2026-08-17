#!/usr/bin/env node
/**
 * scrapeAllIBEWLocals.mjs
 * ========================
 * Autonomous background scraper that expands the IBEW locals database from 141 outside locals
 * to ALL ~764 IBEW locals (inside + outside) using the IBEW.org DataIO API.
 *
 * For each local found:
 * 1. Fetches local info (city, state, address, phone, email, website, classifications)
 * 2. Adds to the `locals` DB table if not already present
 * 3. Attempts to scrape the local's website for job board URL, CBA links, contact info
 * 4. Uploads any found CBA/agreement data to the RAG system
 *
 * Run: nohup node scripts/scrapeAllIBEWLocals.mjs > /tmp/all_locals_scrape.log 2>&1 &
 * Check: tail -f /tmp/all_locals_scrape.log
 *
 * Rate-limited: 2 second delay between API calls, 5 second delay between website scrapes
 * Estimated runtime: 2-4 hours for full 764 locals
 */

import mysql from 'mysql2/promise';
import https from 'https';
import http from 'http';
import { URL } from 'url';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '..', '.env') });

// ============================================================
// CONFIGURATION
// ============================================================
const IBEW_API_BASE = 'https://www.ibewapp.org/ludSearch/DataIO.ashx';
const DELAY_BETWEEN_API_CALLS = 2000;   // 2s between IBEW API calls
const DELAY_BETWEEN_SCRAPES = 5000;     // 5s between website scrapes
const MAX_RETRIES = 3;
const REQUEST_TIMEOUT = 15000;          // 15s timeout per request

// All US states + Canadian provinces from IBEW directory
const ALL_STATES = [
  'AL','AK','AB','AZ','AR','BC','CA','CZ','CO','CT','DE','DC','FL','GA','GU','HI',
  'ID','IL','IN','IA','KS','KY','LA','ME','MB','MD','MA','MI','MN','MS','MO','MT',
  'NE','NV','NB','NH','NJ','NM','NY','NL','NC','ND','NT','NS','NU','OH','OK','ON',
  'OR','PA','PE','PR','QC','RI','SK','SC','SD','TN','TX','UT','VT','VI','VA','WA',
  'WV','WI','WY','YT'
];

// ============================================================
// LOGGING
// ============================================================
function log(msg) {
  const ts = new Date().toISOString();
  console.log(`[${ts}] ${msg}`);
}

function logError(msg) {
  const ts = new Date().toISOString();
  console.error(`[${ts}] ERROR: ${msg}`);
}

// ============================================================
// HTTP HELPERS
// ============================================================
function fetchJSON(url, timeout = REQUEST_TIMEOUT) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const client = parsedUrl.protocol === 'https:' ? https : http;
    
    const req = client.get(url, { timeout }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`JSON parse error: ${e.message}`));
        }
      });
    });
    
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

function fetchHTML(url, timeout = REQUEST_TIMEOUT) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const client = parsedUrl.protocol === 'https:' ? https : http;
    
    const options = {
      timeout,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; IBEWTrampGuide/1.0; +https://ibewtrampguide.com)',
        'Accept': 'text/html,application/xhtml+xml'
      }
    };
    
    const req = client.get(url, options, (res) => {
      // Follow redirects
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const redirectUrl = res.headers.location.startsWith('http') 
          ? res.headers.location 
          : new URL(res.headers.location, url).toString();
        fetchHTML(redirectUrl, timeout).then(resolve).catch(reject);
        return;
      }
      
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    });
    
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================================
// DATABASE
// ============================================================
let db;

async function getDB() {
  if (!db) {
    db = await mysql.createConnection(process.env.DATABASE_URL);
  }
  return db;
}

async function localExists(localNumber) {
  const conn = await getDB();
  const [rows] = await conn.query('SELECT id FROM locals WHERE `localNumber` = ?', [localNumber]);
  return rows.length > 0;
}

async function insertLocal(localData) {
  const conn = await getDB();
  const {
    localNumber, city, state, address, email, phone, website,
    classifications, vpDistrict, jobBoardUrl, contactDispatch
  } = localData;
  
  await conn.query(`
    INSERT INTO locals (\`localNumber\`, city, state, address, email, phone, website, \`jobBoardUrl\`, \`contactDispatch\`)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      city = IF(city = '' OR city IS NULL, VALUES(city), city),
      state = IF(state = '' OR state IS NULL, VALUES(state), state),
      address = IF(address = '' OR address IS NULL, VALUES(address), address),
      email = IF(email = '' OR email IS NULL, VALUES(email), email),
      phone = IF(phone = '' OR phone IS NULL, VALUES(phone), phone),
      website = IF(website = '' OR website IS NULL, VALUES(website), website),
      \`jobBoardUrl\` = IF(\`jobBoardUrl\` = '' OR \`jobBoardUrl\` IS NULL, VALUES(\`jobBoardUrl\`), \`jobBoardUrl\`),
      \`contactDispatch\` = IF(\`contactDispatch\` = '' OR \`contactDispatch\` IS NULL, VALUES(\`contactDispatch\`), \`contactDispatch\`)
  `, [localNumber, city, state, address || '', email || '', phone || '', website || '', jobBoardUrl || '', contactDispatch || '']);
}

async function insertRAGDocument(title, content, localNumber, docType) {
  const conn = await getDB();
  
  // Check if document already exists
  const [existing] = await conn.query(
    'SELECT id FROM rag_documents WHERE title = ? AND local_number = ?',
    [title, localNumber]
  );
  if (existing.length > 0) return null;
  
  // Insert document (rag_documents uses snake_case)
  const [docResult] = await conn.query(
    'INSERT INTO rag_documents (title, category, local_number, state, description, source_url, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [title, docType, localNumber || null, '', content.substring(0, 65000), 'ibew_scraper', 'system']
  );
  const docId = docResult.insertId;
  
  // Chunk the content (500 char chunks with 50 char overlap)
  const chunks = chunkText(content, 500, 50);
  for (let i = 0; i < chunks.length; i++) {
    await conn.query(
      'INSERT INTO rag_chunks (document_id, content, chunk_index) VALUES (?, ?, ?)',
      [docId, chunks[i], i]
    );
  }
  
  // Update total_chunks
  await conn.query('UPDATE rag_documents SET total_chunks = ? WHERE id = ?', [chunks.length, docId]);
  
  return { docId, chunks: chunks.length };
}

function chunkText(text, size, overlap) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + size, text.length);
    chunks.push(text.substring(start, end));
    start += size - overlap;
    if (start >= text.length) break;
  }
  return chunks;
}

// ============================================================
// IBEW API FUNCTIONS
// ============================================================
async function fetchAllLocalsByState(stateAbr) {
  const url = `${IBEW_API_BASE}?action=list-locals-by-state&state=${stateAbr}&filter=`;
  try {
    const data = await fetchJSON(url);
    return data; // Array of { ID, LU, CharterCity, State, VP_District }
  } catch (e) {
    logError(`Failed to fetch locals for state ${stateAbr}: ${e.message}`);
    return [];
  }
}

async function fetchLocalInfo(localUnionID) {
  const url = `${IBEW_API_BASE}?action=show-local-info&LocalUnionID=${localUnionID}`;
  try {
    const data = await fetchJSON(url);
    return data; // Array of info lines
  } catch (e) {
    logError(`Failed to fetch info for LUID ${localUnionID}: ${e.message}`);
    return [];
  }
}

async function fetchLocalTradeClasses(localUnionID) {
  const url = `${IBEW_API_BASE}?action=list-local-trade-classes&LocalUnionID=${localUnionID}`;
  try {
    const data = await fetchJSON(url);
    return data; // Array of { TradeClass: "Inside (i)" }
  } catch (e) {
    return [];
  }
}

function parseLocalInfo(infoArray) {
  const result = {
    address: '',
    city: '',
    state: '',
    zip: '',
    phone: '',
    fax: '',
    email: '',
    website: '',
    businessManager: '',
    officers: []
  };
  
  for (const item of infoArray) {
    const editFields = item.editFieldNames || '';
    const editValues = item.editFieldValues || '';
    const tableName = item.tableName || '';
    
    if (tableName === 'Addresses' && editFields.includes('Address1')) {
      result.address = editValues;
    }
    if (tableName === 'Addresses' && editFields.includes('City')) {
      const parts = editValues.split('|');
      if (parts.length >= 3) {
        result.city = parts[0];
        result.state = parts[1];
        result.zip = parts[2];
      }
    }
    if (tableName === 'Phones' && !editFields.includes('Fax')) {
      if (!result.phone) result.phone = editValues;
    }
    if (tableName === 'Phones' && (item.Line || '').includes('Fax')) {
      result.fax = editValues;
    }
    if (tableName === 'Emails') {
      result.email = editValues;
    }
    if (tableName === 'LocalUnion' && editFields.includes('Website')) {
      result.website = editValues;
      if (result.website && !result.website.startsWith('http')) {
        result.website = 'http://' + result.website;
      }
    }
    if (tableName === 'Members' && (item.Line || '').includes('B.M.')) {
      const parts = editValues.split('|');
      if (parts.length >= 3) {
        result.businessManager = `${parts[0]} ${parts[1]} ${parts[2]}`.replace(/\s+/g, ' ').trim();
      }
    }
  }
  
  // Build full address
  if (result.address && result.city) {
    result.fullAddress = `${result.address}\n${result.city}, ${result.state} ${result.zip}`;
  }
  
  return result;
}

// ============================================================
// WEBSITE SCRAPER
// ============================================================
async function scrapeLocalWebsite(website, localNumber) {
  if (!website || website === 'http://' || website === 'https://') return null;
  
  try {
    const html = await fetchHTML(website);
    const result = {
      jobBoardUrl: '',
      cbaLinks: [],
      dispatchInfo: ''
    };
    
    // Look for job board links
    const jobPatterns = [
      /href=["']([^"']*(?:job|dispatch|referral|openings|available|work)[^"']*)/gi,
      /href=["']([^"']*(?:workeropenjobs|jobboard|job-board|employment)[^"']*)/gi,
      /href=["']([^"']*workingsystems[^"']*)/gi,
      /href=["']([^"']*unionactive[^"']*(?:form|job)[^"']*)/gi
    ];
    
    for (const pattern of jobPatterns) {
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const url = match[1];
        if (!url.includes('javascript:') && !url.includes('#')) {
          // Make absolute URL
          const absUrl = url.startsWith('http') ? url : new URL(url, website).toString();
          if (!result.jobBoardUrl) result.jobBoardUrl = absUrl;
        }
      }
    }
    
    // Look for CBA/agreement links
    const cbaPatterns = [
      /href=["']([^"']*(?:agreement|cba|contract|collective.bargain)[^"']*)/gi,
      /href=["']([^"']*\.pdf[^"']*(?:agreement|cba|contract)[^"']*)/gi,
      /href=["']([^"']*(?:agreement|cba|contract)[^"']*\.pdf[^"']*)/gi
    ];
    
    for (const pattern of cbaPatterns) {
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const url = match[1];
        if (!url.includes('javascript:')) {
          const absUrl = url.startsWith('http') ? url : new URL(url, website).toString();
          if (!result.cbaLinks.includes(absUrl)) {
            result.cbaLinks.push(absUrl);
          }
        }
      }
    }
    
    // Look for dispatch info
    const dispatchPatterns = [
      /dispatch[^<]*<[^>]*>([^<]+)/gi,
      /referral[^<]*<[^>]*>([^<]+)/gi
    ];
    
    for (const pattern of dispatchPatterns) {
      let match;
      if ((match = pattern.exec(html)) !== null) {
        result.dispatchInfo = match[1].trim().substring(0, 500);
        break;
      }
    }
    
    return result;
  } catch (e) {
    // Website scrape failures are expected (many locals have dead sites)
    return null;
  }
}

// ============================================================
// MAIN SCRAPER LOGIC
// ============================================================
async function main() {
  log('='.repeat(60));
  log('ALL IBEW LOCALS SCRAPER — Starting');
  log('='.repeat(60));
  
  const startTime = Date.now();
  let totalLocalsFound = 0;
  let newLocalsAdded = 0;
  let localsUpdated = 0;
  let websitesScraped = 0;
  let ragDocsAdded = 0;
  let errors = 0;
  
  // Track all locals we find (deduped by LU number)
  const allLocals = new Map(); // LU number -> { ID, LU, CharterCity, State, VP_District }
  
  // Phase 1: Fetch all locals from all states
  log('');
  log('PHASE 1: Fetching all locals from IBEW.org API (state by state)');
  log('-'.repeat(60));
  
  for (const state of ALL_STATES) {
    try {
      const locals = await fetchAllLocalsByState(state);
      let newForState = 0;
      
      for (const local of locals) {
        const luNum = parseInt(local.LU);
        if (!allLocals.has(luNum)) {
          allLocals.set(luNum, local);
          newForState++;
        }
      }
      
      if (locals.length > 0) {
        log(`  ${state}: ${locals.length} locals found (${newForState} new unique)`);
      }
      
      await sleep(DELAY_BETWEEN_API_CALLS);
    } catch (e) {
      logError(`  ${state}: Failed - ${e.message}`);
      errors++;
    }
  }
  
  totalLocalsFound = allLocals.size;
  log('');
  log(`PHASE 1 COMPLETE: ${totalLocalsFound} unique locals found across all states/provinces`);
  log('');
  
  // Phase 2: Get detailed info for each local and add to DB
  log('PHASE 2: Fetching detailed info and adding to database');
  log('-'.repeat(60));
  
  const sortedLocals = [...allLocals.entries()].sort((a, b) => a[0] - b[0]);
  let processed = 0;
  
  for (const [luNumber, localBasic] of sortedLocals) {
    processed++;
    
    if (processed % 50 === 0) {
      log(`  Progress: ${processed}/${totalLocalsFound} (${Math.round(processed/totalLocalsFound*100)}%)`);
    }
    
    try {
      // Get detailed info from IBEW API
      const infoArray = await fetchLocalInfo(localBasic.ID);
      await sleep(DELAY_BETWEEN_API_CALLS);
      
      const tradeClasses = await fetchLocalTradeClasses(localBasic.ID);
      await sleep(1000); // Shorter delay for trade class call
      
      const parsed = parseLocalInfo(infoArray);
      const classifications = tradeClasses.map(tc => tc.TradeClass).join(', ');
      
      // Determine classification type
      const isOutside = classifications.toLowerCase().includes('outside') || classifications.includes('(o)');
      const isInside = classifications.toLowerCase().includes('inside') || classifications.includes('(i)');
      const classType = isOutside && isInside ? 'both' : isOutside ? 'outside' : isInside ? 'inside' : 'other';
      
      // Build local data
      const localData = {
        localNumber: luNumber,
        city: localBasic.CharterCity || parsed.city || '',
        state: localBasic.State || parsed.state || '',
        address: parsed.fullAddress || '',
        email: parsed.email || '',
        phone: parsed.phone || '',
        website: parsed.website || '',
        classifications: classifications,
        vpDistrict: localBasic.VP_District || '',
        jobBoardUrl: '',
        contactDispatch: parsed.phone || ''
      };
      
      // Check if already in DB
      const exists = await localExists(luNumber);
      
      // Insert or update
      await insertLocal(localData);
      
      if (!exists) {
        newLocalsAdded++;
        log(`  [NEW] Local ${luNumber} - ${localData.city}, ${localData.state} (${classType}) - ${classifications.substring(0, 60)}`);
      } else {
        localsUpdated++;
      }
      
      // Add local info to RAG
      if (!exists && (localData.city || localData.address)) {
        const ragContent = [
          `IBEW Local ${luNumber} - ${localData.city}, ${localData.state}`,
          `Classification: ${classType.toUpperCase()} (${classifications})`,
          `Address: ${localData.address || 'Not available'}`,
          `Phone: ${localData.phone || 'Not available'}`,
          `Email: ${localData.email || 'Not available'}`,
          `Website: ${localData.website || 'Not available'}`,
          `VP District: ${localData.vpDistrict}`,
          parsed.businessManager ? `Business Manager: ${parsed.businessManager}` : '',
        ].filter(Boolean).join('\n');
        
        const ragResult = await insertRAGDocument(
          `IBEW Local ${luNumber} - ${localData.city}, ${localData.state} - Local Information`,
          ragContent,
          luNumber,
          'local_info'
        );
        if (ragResult) ragDocsAdded++;
      }
      
    } catch (e) {
      logError(`  Local ${luNumber}: ${e.message}`);
      errors++;
    }
  }
  
  log('');
  log(`PHASE 2 COMPLETE: ${newLocalsAdded} new locals added, ${localsUpdated} existing updated`);
  log('');
  
  // Phase 3: Scrape websites for new locals (job boards, CBAs)
  log('PHASE 3: Scraping local websites for job boards and CBAs');
  log('-'.repeat(60));
  
  const conn = await getDB();
  const [localsWithWebsites] = await conn.query(
    "SELECT `localNumber`, website FROM locals WHERE website IS NOT NULL AND website != '' AND (`jobBoardUrl` IS NULL OR `jobBoardUrl` = '')"
  );
  
  log(`  ${localsWithWebsites.length} locals have websites but no job board URL — scraping...`);
  
  let scrapeCount = 0;
  for (const local of localsWithWebsites) {
    scrapeCount++;
    
    if (scrapeCount % 25 === 0) {
      log(`  Scrape progress: ${scrapeCount}/${localsWithWebsites.length}`);
    }
    
    try {
      const scrapeResult = await scrapeLocalWebsite(local.website, local.localNumber);
      
      if (scrapeResult) {
        websitesScraped++;
        
        // Update job board URL if found
        if (scrapeResult.jobBoardUrl) {
          await conn.query(
            'UPDATE locals SET `jobBoardUrl` = ? WHERE `localNumber` = ?',
            [scrapeResult.jobBoardUrl, local.localNumber]
          );
          log(`    Local ${local.localNumber}: Found job board → ${scrapeResult.jobBoardUrl.substring(0, 80)}`);
        }
        
        // Add CBA links to RAG if found
        if (scrapeResult.cbaLinks.length > 0) {
          const cbaContent = [
            `IBEW Local ${local.localNumber} - Collective Bargaining Agreements`,
            `Found ${scrapeResult.cbaLinks.length} agreement document(s):`,
            ...scrapeResult.cbaLinks.map((link, i) => `${i + 1}. ${link}`)
          ].join('\n');
          
          const ragResult = await insertRAGDocument(
            `IBEW Local ${local.localNumber} - CBA Links`,
            cbaContent,
            local.localNumber,
            'cba'
          );
          if (ragResult) ragDocsAdded++;
        }
      }
      
      await sleep(DELAY_BETWEEN_SCRAPES);
    } catch (e) {
      // Expected for many locals with dead/unreachable websites
    }
  }
  
  log('');
  log(`PHASE 3 COMPLETE: ${websitesScraped} websites scraped successfully`);
  log('');
  
  // Final summary
  const elapsed = Math.round((Date.now() - startTime) / 1000 / 60);
  log('='.repeat(60));
  log('ALL IBEW LOCALS SCRAPER — COMPLETE');
  log('='.repeat(60));
  log(`  Total locals found in IBEW directory: ${totalLocalsFound}`);
  log(`  New locals added to database:         ${newLocalsAdded}`);
  log(`  Existing locals updated:              ${localsUpdated}`);
  log(`  Websites scraped:                     ${websitesScraped}`);
  log(`  RAG documents added:                  ${ragDocsAdded}`);
  log(`  Errors encountered:                   ${errors}`);
  log(`  Total runtime:                        ${elapsed} minutes`);
  log('='.repeat(60));
  
  // Close DB
  if (db) await db.end();
  process.exit(0);
}

// Run
main().catch(e => {
  logError(`Fatal error: ${e.message}`);
  logError(e.stack);
  process.exit(1);
});
