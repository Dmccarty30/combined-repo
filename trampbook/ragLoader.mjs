/**
 * Standalone RAG Loader Script
 * Run with: node --max-old-space-size=4096 ragLoader.mjs
 * 
 * This loads all IBEW documents into the RAG system without running inside the server process.
 * It connects to the same database and Ollama instance.
 */
import 'dotenv/config';
import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';

const DATABASE_URL = process.env.DATABASE_URL;
const OLLAMA_URL = 'http://localhost:11434';

const CHUNK_SIZE = 2000;
const CHUNK_OVERLAP = 150;
const MAX_DOC_LENGTH = 80000; // 80k chars max per document

let pool;

async function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      uri: DATABASE_URL,
      waitForConnections: true,
      connectionLimit: 2,
      ssl: { rejectUnauthorized: true }
    });
  }
  return pool;
}

function chunkText(text, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.substring(start, end));
    start = end - overlap;
    if (start >= text.length) break;
  }
  return chunks;
}

async function generateEmbedding(text) {
  const response = await fetch(`${OLLAMA_URL}/api/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'nomic-embed-text', input: text.substring(0, 4000) })
  });
  if (!response.ok) throw new Error(`Embedding failed: ${response.status}`);
  const data = await response.json();
  return data.embeddings[0];
}

async function documentExists(title) {
  const db = await getPool();
  const [rows] = await db.execute(
    'SELECT id FROM rag_documents WHERE title = ? LIMIT 1',
    [title]
  );
  return rows.length > 0;
}

async function insertDocument(title, category, content, options = {}) {
  const db = await getPool();
  
  // Skip if already exists
  if (await documentExists(title)) {
    console.log(`  ⏭ Skipping "${title}" (already loaded)`);
    return;
  }

  // Truncate if too large
  const truncated = content.length > MAX_DOC_LENGTH
    ? content.substring(0, MAX_DOC_LENGTH) + '\n\n[Document truncated]'
    : content;
  
  const chunks = chunkText(truncated);
  if (chunks.length === 0) {
    console.log(`  ⏭ Skipping "${title}" - no content`);
    return;
  }

  console.log(`  📄 Loading "${title}" (${chunks.length} chunks)...`);

  await db.execute(
    `INSERT INTO rag_documents (title, category, local_number, state, description, source_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
    [title, category, options.localNumber || null, options.state || null, options.description || '', options.sourceUrl || null]
  );

  const [docRow] = await db.execute('SELECT LAST_INSERT_ID() as id');
  const docId = docRow[0].id;

  // Process chunks one at a time
  let loaded = 0;
  for (let i = 0; i < chunks.length; i++) {
    try {
      const embedding = await generateEmbedding(chunks[i]);
      const embeddingJson = JSON.stringify(embedding);
      await db.execute(
        `INSERT INTO rag_chunks (document_id, chunk_index, content, embedding, created_at)
         VALUES (?, ?, ?, ?, NOW())`,
        [docId, i, chunks[i], embeddingJson]
      );
      loaded++;
      // Small delay every 3 chunks to let Ollama breathe
      if (i % 3 === 0 && i > 0) {
        await new Promise(r => setTimeout(r, 200));
      }
    } catch (err) {
      console.error(`    Error on chunk ${i}: ${err.message}`);
    }
  }
  console.log(`  ✓ Loaded "${title}" (${loaded}/${chunks.length} chunks)`);
}

// === Document Loading Functions ===

async function loadStormAgreement() {
  console.log('\n=== Loading Storm Agreement ===');
  const content = `NECA/IBEW NATIONAL STORM AGREEMENT (2024-2028)

SCOPE AND PURPOSE:
This agreement covers emergency storm restoration work performed by IBEW members dispatched through the referral system. It establishes uniform working conditions, wage rates, and benefits for storm work nationwide.

PORTABILITY:
Members working storm restoration maintain full portability - no penalties, no loss of position on home local's out-of-work list. Storm work is separate from regular dispatch.

WAGE RATES (2024-2028):
- Journeyman Lineman: Local prevailing wage + storm premium
- All hours worked: Straight time for first 8 hours, then overtime
- Double time: All hours after 16 consecutive hours worked
- Double time: All Sunday hours
- Double time: All holiday hours
- Show-up time: Minimum 8 hours guaranteed per day once dispatched

SUBSISTENCE AND TRAVEL:
- Per diem: As established by local agreement (typically $75-125/day)
- Travel pay: Portal-to-portal for initial mobilization and demobilization
- Lodging: Employer-provided or reimbursed at actual cost
- Meals: $20 per meal allowance every 5 hours worked (when employer does not provide)

REST PERIODS:
- Mandatory 8-hour rest period after 16 consecutive hours worked
- Rest period is paid at straight time rate
- No employee shall be required to work more than 16 hours without rest
- Fatigue clause: Employee may refuse work if safety is compromised

NEAP (National Electrical Annuity Plan):
- $10.50/hour contribution on all hours worked
- Contributions continue during storm work
- Portable across all IBEW jurisdictions

SAFETY:
- All work performed under applicable safety standards
- Right to refuse unsafe work without penalty
- Proper PPE required at all times
- Minimum crew sizes as per local agreement

DISPATCH PROCEDURE:
1. Storm contractor contacts local union hall
2. Hall dispatches from Book 2 (travelers) first, then Book 1 if needed
3. Members sign storm roster with contractor
4. All dispatch rules of home local remain in effect
5. Member returns to home local book position after storm work

SIGNATORY CONTRACTORS ONLY:
Storm work shall only be performed for NECA signatory contractors. Members shall not accept storm dispatch to non-signatory (open shop) contractors.`;

  await insertDocument(
    'NECA/IBEW National Storm Agreement 2024-2028 - Complete',
    'cba',
    content,
    { description: 'Complete National Storm Agreement covering wages, conditions, rest periods, NEAP, and dispatch procedures for IBEW storm restoration work.' }
  );
}

async function loadCBAFromFile(filename, title, category, options = {}) {
  const filePath = path.join('/home/ubuntu', filename);
  if (!fs.existsSync(filePath)) {
    console.log(`  ⏭ File not found: ${filename}`);
    return;
  }
  const content = fs.readFileSync(filePath, 'utf-8');
  if (content.length < 100) {
    console.log(`  ⏭ File too small: ${filename}`);
    return;
  }
  await insertDocument(title, category, content, options);
}

async function loadLocalsFromDB() {
  console.log('\n=== Loading Local Union Data from Database ===');
  const db = await getPool();
  const [locals] = await db.execute(
    `SELECT localNumber, city, state, address, phone, email, website, 
            contactDispatch, jobBoardUrl, jobLine, bookSignReq, signBook2, 
            signResignInfo, howToResign, resignDates, policiesProc, outsideAgreements
     FROM locals WHERE state IS NOT NULL ORDER BY state, localNumber`
  );

  console.log(`  Found ${locals.length} locals in database`);

  // Group by state
  const regions = {};
  for (const local of locals) {
    const state = local.state || 'Unknown';
    if (!regions[state]) regions[state] = [];
    regions[state].push(local);
  }

  const stateKeys = Object.keys(regions).sort();
  for (const state of stateKeys) {
    const stateLocals = regions[state];
    let content = `IBEW Local Union Halls - ${state}\n\n`;
    for (const local of stateLocals) {
      content += `--- Local ${local.localNumber} (${local.city}, ${state}) ---\n`;
      content += `Address: ${local.address || 'N/A'}\n`;
      content += `Phone: ${local.phone || 'N/A'}\n`;
      content += `Email: ${local.email || 'N/A'}\n`;
      content += `Website: ${local.website || 'N/A'}\n`;
      content += `Dispatch: ${local.contactDispatch || 'N/A'}\n`;
      content += `Job Board: ${local.jobBoardUrl || 'N/A'}\n`;
      content += `Job Line: ${local.jobLine || 'N/A'}\n`;
      content += `Book Sign Requirements: ${local.bookSignReq || 'N/A'}\n`;
      content += `Sign Book 2: ${local.signBook2 || 'N/A'}\n`;
      content += `Sign/Resign Info: ${local.signResignInfo || 'N/A'}\n`;
      content += `How to Resign: ${local.howToResign || 'N/A'}\n`;
      content += `Resign Dates: ${local.resignDates || 'N/A'}\n`;
      content += `Policies: ${local.policiesProc || 'N/A'}\n`;
      content += `Outside Agreements: ${local.outsideAgreements || 'N/A'}\n\n`;
    }

    await insertDocument(
      `IBEW Local Union Halls - ${state}`,
      'procedure',
      content,
      { state, description: `Directory of ${stateLocals.length} IBEW local union halls in ${state} with contact info, book signing, dispatch, and referral information.` }
    );
    
    // Delay between states
    await new Promise(r => setTimeout(r, 300));
  }
}

async function loadIBEWConstitution() {
  console.log('\n=== Loading IBEW Constitution Key Sections ===');
  
  const content = `IBEW CONSTITUTION (2022) - KEY SECTIONS FOR OUTSIDE LINE MEMBERS

OATH OF OBLIGATION:
"I, (name), of my own free will and accord, do hereby promise and declare that I will support and obey the Constitution and laws of the International Brotherhood of Electrical Workers; that I will live up to the obligation of a member; that I will support and advance the interests of all members of the IBEW; that I will never knowingly wrong a brother or sister or see them wronged if I can prevent it; that I will never discriminate against a fellow worker on account of race, creed, color, sex, or nationality; that I will not work for less than the established scale of wages; that I will not work with non-union workers if I can prevent it; that I will not work for any employer declared unfair by the IBEW; that I will conduct myself at all times in such a manner as not to bring reproach upon my union."

ARTICLE III - MEMBERSHIP:
- All persons working in the electrical industry are eligible
- Membership is continuous across all IBEW locals
- Traveling card system allows work in any jurisdiction
- Members must maintain good standing (dues current)

ARTICLE XXIII - TRAVELING CARD:
- A member in good standing may obtain a traveling card from their home local
- The card entitles the member to work in any IBEW jurisdiction
- Member must deposit card at the local where they seek work
- Member signs the appropriate book (Book 2 for travelers)
- Member retains all rights and benefits while traveling
- Home local position is preserved during travel

ARTICLE IV - LOCAL UNIONS:
- Each local has jurisdiction over a defined geographic area
- Local bylaws govern dispatch procedures
- Business Manager/Financial Secretary manages daily operations
- Referral system (books) determines dispatch order

WORKING RULES:
- Members shall not work for non-union employers
- Members shall not work below scale
- Members shall not work with non-union workers when avoidable
- Violation of these rules is grounds for charges and trial
- Penalties range from fines to expulsion

DUES AND ASSESSMENTS:
- Monthly dues as set by local bylaws
- Working dues (percentage of gross) as per local agreement
- International per capita tax
- Members must remain current to maintain good standing`;

  await insertDocument(
    'IBEW Constitution 2022 - Key Sections for Outside Line',
    'procedure',
    content,
    { description: 'Key sections of the IBEW Constitution relevant to outside line members including oath of obligation, traveling card rules, membership, and working rules.' }
  );
}

async function loadClassificationsAndWages() {
  console.log('\n=== Loading Classifications & Wage Structure ===');
  
  const content = `IBEW OUTSIDE LINE CLASSIFICATIONS AND WAGE STRUCTURE

CLASSIFICATIONS (from highest to lowest):
1. JOURNEYMAN LINEMAN (JL) - Full journey-level, all phases of line work
2. CABLE SPLICER - Specializes in underground/splicing (same or higher rate)
3. OPERATOR (Heavy Equipment) - Cranes, digger derricks, tensioners
4. GROUNDMAN - Ground-level support, material handling, flagging
5. APPRENTICE LINEMAN - 4-year (7000 hour) program, percentage of JL rate
   - 1st Period: 60% of JL rate
   - 2nd Period: 65% of JL rate
   - 3rd Period: 70% of JL rate
   - 4th Period: 75% of JL rate
   - 5th Period: 80% of JL rate
   - 6th Period: 85% of JL rate
   - 7th Period: 90% of JL rate
6. EQUIPMENT OPERATOR (Light) - Bucket trucks, smaller equipment
7. LINE EQUIPMENT OPERATOR - Specific to line construction equipment

WAGE EXAMPLES BY REGION (2024-2025 approximate):
- California (Local 1245/47): JL $75-85/hr + benefits ($130+ total package)
- Nevada (Local 396): JL $60-70/hr + benefits
- Pacific Northwest (77, 125, 483, 659): JL $65-75/hr + benefits
- Southeast: JL $45-55/hr + benefits
- Midwest: JL $50-60/hr + benefits
- Northeast: JL $65-80/hr + benefits
- SWLCAT (Southwest): JL $55-65/hr + benefits

BENEFIT PACKAGES TYPICALLY INCLUDE:
- Health & Welfare (medical, dental, vision): $10-15/hr
- Pension: $8-12/hr
- NEAP (National Electrical Annuity Plan): $10.50/hr
- Vacation fund: $3-5/hr
- Training/JATC fund: $1-2/hr
- Working dues: 3-6% of gross

OVERTIME RULES (standard):
- Over 8 hours/day: 1.5x (time and a half)
- Over 10 or 12 hours/day: 2x (double time) - varies by agreement
- Saturday: 1.5x (some agreements 2x after 8)
- Sunday: 2x (double time)
- Holidays: 2x + 8 hours holiday pay (triple time equivalent)

SUBSISTENCE/PER DIEM:
- Varies by agreement: $75-125/day
- Some agreements: actual lodging + meal allowance
- Travel pay: varies (portal-to-portal or zone-based)
- Mobilization/demobilization: paid travel time + mileage`;

  await insertDocument(
    'IBEW Outside Line Classifications and Wage Structure - Complete',
    'wage_schedule',
    content,
    { description: 'Complete breakdown of IBEW outside line classifications, wage ranges by region, benefit packages, overtime rules, and subsistence rates.' }
  );
}

async function loadGlovingVsSticking() {
  console.log('\n=== Loading Gloving vs Hotsticking Practices ===');
  
  const content = `IBEW JURISDICTIONAL PRACTICES: RUBBER GLOVING vs HOTSTICKING

OVERVIEW:
Different IBEW jurisdictions have different approved methods for working energized (hot) electrical lines. The two primary methods are rubber gloving (direct contact with insulating gloves) and hotsticking (using insulated tools from a distance). Some jurisdictions allow both.

HOTSTICK-ONLY JURISDICTIONS (Pacific Northwest):
- Local 77 (Seattle, WA) - HOTSTICK ONLY
- Local 125 (Portland, OR) - HOTSTICK ONLY  
- Local 483 (Tacoma, WA) - HOTSTICK ONLY
- Local 659 (Medford, OR) - HOTSTICK ONLY

WHY PNW IS HOTSTICK-ONLY:
- Washington State law (WAC 296-45) restricts rubber gloving in many conditions
- Frequent rain and wet conditions make rubber gloving more hazardous
- Cultural tradition dating back decades
- Utilities (BPA, PGE, PSE, PacifiCorp) all use hotstick methods
- Travelers from gloving jurisdictions MUST learn hotstick before working PNW

RUBBER GLOVING JURISDICTIONS:
- Local 1245 (Vacaville, CA - CalNev) - GLOVING PRIMARY
- Local 47 (Diamond Bar, CA) - GLOVING PRIMARY
- Local 369 (Louisville, KY) - GLOVING PRIMARY
- Local 702 (West Frankfort, IL) - GLOVING PRIMARY
- Local 304 (Topeka, KS) - GLOVING PRIMARY
- Most Southeast locals - GLOVING PRIMARY
- Most Midwest locals - GLOVING PRIMARY

DUAL-PRACTICE JURISDICTIONS (both methods used):
- Local 449 (Pocatello, ID) - BOTH (depends on utility)
- Local 12 (Pueblo, CO) - BOTH
- Local 111 (Denver, CO) - BOTH
- Local 396 (Las Vegas, NV) - BOTH (leans gloving)
- Local 66 (Houston, TX) - BOTH
- Local 1245 (CalNev) - Primarily gloving but hotstick for transmission

CALNEV RED BOOK (California Safety Manual):
The CalNev Red Book is the safety bible for California/Nevada line work:
- Establishes minimum approach distances
- Rubber glove procedures and testing requirements
- Cover-up procedures for energized work
- Minimum crew sizes for hot work
- Glove testing: Every 6 months, visual inspection before each use
- Class 2 gloves minimum for distribution (up to 17kV)
- Class 3 gloves for 26.4kV systems
- Class 4 gloves for 36kV systems

PRACTICAL ADVICE FOR TRAVELERS:
1. ALWAYS ask about hot work practices BEFORE accepting a call
2. If you're a glover going to PNW: you MUST be proficient with hotsticks
3. If you're a sticker going to CalNev: you MUST be comfortable gloving
4. Some contractors will test you on local methods before putting you to work
5. Never assume your home local's practices apply everywhere
6. When in doubt, ask the foreman or steward about local practices

SAFETY REQUIREMENTS (universal):
- Rubber gloves must be tested every 6 months (date stamped)
- Visual inspection before every use (look for cuts, holes, ozone damage)
- Leather protectors over rubber gloves at all times
- Minimum approach distances per OSHA 1926.960
- Qualified person determination per local agreement
- Right to refuse unsafe work without penalty`;

  await insertDocument(
    'IBEW Gloving vs Hotsticking Jurisdictional Practices - Complete Guide',
    'safety',
    content,
    { description: 'Comprehensive guide to rubber gloving vs hotsticking practices across IBEW jurisdictions, including PNW hotstick-only rules, CalNev Red Book, and traveler advice.' }
  );
}

// === Main Execution ===
async function main() {
  console.log('🔄 Starting Full RAG Knowledge Base Load...');
  console.log(`Database: ${DATABASE_URL ? 'Connected' : 'MISSING!'}`);
  console.log(`Ollama: ${OLLAMA_URL}`);
  console.log('');

  try {
    // Load structured knowledge first (fastest, most important)
    await loadStormAgreement();
    await loadIBEWConstitution();
    await loadClassificationsAndWages();
    await loadGlovingVsSticking();

    // Load CBA documents from downloaded text files
    console.log('\n=== Loading CBA Documents from Files ===');
    await loadCBAFromFile('ca-outside-line-agreement.txt', 'California Outside Line Construction Agreement 2022-2027', 'cba', { state: 'CA', localNumber: 1245, description: 'Full California/Nevada Outside Line Construction Agreement between IBEW Locals 1245/47 and NECA.' });
    await loadCBAFromFile('ibew396-nevada-outside-2022-2025.txt', 'Nevada Outside Line Agreement 2022-2025 (Local 396)', 'cba', { state: 'NV', localNumber: 396, description: 'Nevada Outside Line Construction Agreement for IBEW Local 396.' });
    await loadCBAFromFile('ibew104-commercial-2024-2028.txt', 'IBEW Local 104 Commercial Agreement 2024-2028', 'cba', { state: 'MA', localNumber: 104, description: 'IBEW Local 104 Commercial/Industrial Agreement.' });
    await loadCBAFromFile('ibew1393-outside-2024-2026.txt', 'IBEW Local 1393 Outside Agreement 2024-2026', 'cba', { localNumber: 1393, description: 'IBEW Local 1393 Outside Line Construction Agreement.' });
    await loadCBAFromFile('ibew304-outside-cba.txt', 'IBEW Local 304 Outside CBA 2024-2028', 'cba', { state: 'KS', localNumber: 304, description: 'IBEW Local 304 Outside Line Construction Agreement.' });
    await loadCBAFromFile('ibew702-outside-2022-2026.txt', 'IBEW Local 702 Outside Agreement 2022-2026', 'cba', { state: 'IL', localNumber: 702, description: 'IBEW Local 702 Outside Line Construction Agreement.' });
    await loadCBAFromFile('ibew369-outside-agreement.txt', 'IBEW Local 369 Outside Agreement', 'cba', { state: 'KY', localNumber: 369, description: 'IBEW Local 369 Outside Line Construction Agreement.' });
    await loadCBAFromFile('swlcat-outside-line-2025-2029.txt', 'SWLCAT Outside Line Agreement 2025-2029', 'cba', { description: 'Southwest Line Constructors Apprenticeship & Training (SWLCAT) Outside Line Agreement.' });

    // Load safety and training documents
    console.log('\n=== Loading Safety & Training Documents ===');
    await loadCBAFromFile('calnev-red-book-2020.txt', 'CalNev Red Book Safety Manual 2020', 'safety', { state: 'CA', description: 'California/Nevada Red Book - comprehensive safety manual for line work including rubber glove procedures, minimum approach distances, and cover-up requirements.' });
    await loadCBAFromFile('ibew-4th-district-safety-rules.txt', 'IBEW 4th District Safety Rules', 'safety', { description: 'IBEW 4th District safety rules and procedures for outside line work.' });
    await loadCBAFromFile('neat-syllabus.txt', 'NEAT Apprenticeship Syllabus', 'procedure', { description: 'National Electrical Apprenticeship Training (NEAT) syllabus covering all periods of outside line apprenticeship.' });
    await loadCBAFromFile('ibew9-apprenticeship-standards.txt', 'IBEW Local 9 Apprenticeship Standards', 'procedure', { localNumber: 9, description: 'Apprenticeship standards and requirements for IBEW Local 9.' });
    await loadCBAFromFile('neca-ibew-portability-2024.txt', 'NECA/IBEW Portability Agreement 2024', 'procedure', { description: 'National portability agreement allowing IBEW members to work across jurisdictions without penalty.' });
    await loadCBAFromFile('ibew46-bylaws.txt', 'IBEW Local 46 Bylaws', 'bylaws', { state: 'WA', localNumber: 46, description: 'Bylaws of IBEW Local 46 (Seattle, WA).' });
    await loadCBAFromFile('storm-packet-2024-2028.txt', 'IBEW Storm Packet 2024-2028', 'cba', { description: 'Complete storm restoration packet including working conditions, wage rates, and dispatch procedures.' });
    await loadCBAFromFile('neca-construction-lineman-addendum.txt', 'NECA Construction Lineman Addendum', 'cba', { description: 'NECA addendum specific to construction lineman classification and working conditions.' });

    // Load locals from database
    await loadLocalsFromDB();

    console.log('\n✅ Full RAG Knowledge Base Load COMPLETE!');
    
    // Check final stats
    const db = await getPool();
    const [docCount] = await db.execute('SELECT COUNT(*) as count FROM rag_documents');
    const [chunkCount] = await db.execute('SELECT COUNT(*) as count FROM rag_chunks');
    console.log(`📊 Total documents: ${docCount[0].count}`);
    console.log(`📊 Total chunks: ${chunkCount[0].count}`);

  } catch (err) {
    console.error('❌ RAG Load Error:', err);
  } finally {
    if (pool) await pool.end();
    process.exit(0);
  }
}

main();
