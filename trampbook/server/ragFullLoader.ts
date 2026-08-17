/**
 * RAG Full Loader - Comprehensive IBEW Knowledge Base Builder
 * 
 * This script loads ALL available IBEW data into the RAG system:
 * 1. All 141 locals from the database (contact, book signing, procedures, agreements)
 * 2. Full CBA documents extracted from PDFs
 * 3. CalNev Red Book safety manual
 * 4. IBEW Constitution (traveling card, oath, membership)
 * 5. Apprenticeship standards
 * 6. Portability agreement
 * 7. Storm agreement details
 * 8. 4th District safety rules
 * 9. Regional outside line agreements (CA, NV, PNW, Southeast, Midwest, Southwest)
 */

import { getDb } from './db';
import { generateEmbedding } from './ragSystem';

const CHUNK_SIZE = 2000; // characters per chunk (larger = fewer chunks = less memory)
const CHUNK_OVERLAP = 150; // overlap between chunks for context continuity
const MAX_CONTENT_LENGTH = 50000; // Skip documents larger than 50k chars to prevent OOM

function chunkText(text: string, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    const chunk = text.slice(start, end).trim();
    if (chunk.length > 50) { // skip tiny fragments
      chunks.push(chunk);
    }
    start = end - overlap;
    if (start >= text.length - 50) break;
  }
  return chunks;
}

async function insertDocument(
  title: string,
  category: string,
  content: string,
  options: { localNumber?: number; state?: string; description?: string; sourceUrl?: string } = {}
) {
  const db = (await getDb()) as any;
  if (!db) { console.warn("[RAG] Database not available"); return; }
  // Truncate very large documents to prevent OOM
  const truncatedContent = content.length > MAX_CONTENT_LENGTH 
    ? content.substring(0, MAX_CONTENT_LENGTH) + '\n\n[Document truncated for memory safety]'
    : content;
  const chunks = chunkText(truncatedContent);
  
  if (chunks.length === 0) {
    console.log(`  Skipping "${title}" - no content`);
    return;
  }

  // Check if document already exists
  const [existing]: any = await db.execute(
    `SELECT id FROM rag_documents WHERE title = ?`,
    [title]
  );
  
  if (existing && existing.length > 0) {
    // Delete existing chunks and document to re-insert fresh
    await db.execute(`DELETE FROM rag_chunks WHERE document_id = ?`, [existing[0].id]);
    await db.execute(`DELETE FROM rag_documents WHERE id = ?`, [existing[0].id]);
  }

  // Insert document
  await db.execute(
    `INSERT INTO rag_documents (title, category, local_number, state, description, source_url, uploaded_by, total_chunks, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'system-loader', ?, NOW(), NOW())`,
    [title, category, options.localNumber || null, options.state || null, options.description || '', options.sourceUrl || '', chunks.length]
  );

  const [docRow]: any = await db.execute(`SELECT LAST_INSERT_ID() as id`);
  const docId = docRow[0].id;

  // Generate embeddings and insert chunks ONE AT A TIME to avoid OOM
  for (let i = 0; i < chunks.length; i++) {
    try {
      const embedding = await generateEmbedding(chunks[i]);
      const embeddingJson = JSON.stringify(embedding);
      await db.execute(
        `INSERT INTO rag_chunks (document_id, chunk_index, content, embedding, created_at)
         VALUES (?, ?, ?, ?, NOW())`,
        [docId, i, chunks[i], embeddingJson]
      );
      // Small delay between chunks to let GC breathe
      if (i % 5 === 0 && i > 0) {
        await new Promise(r => setTimeout(r, 100));
      }
    } catch (err) {
      console.error(`  Error embedding chunk ${i} of "${title}":`, err);
    }
  }

  console.log(`  ✓ Loaded "${title}" (${chunks.length} chunks)`);
}

async function loadLocalsFromDB() {
  console.log('\n=== Loading 141 Locals from Database ===');
  const db = (await getDb()) as any;
  if (!db) { console.warn("[RAG] Database not available"); return; }
  const [locals]: any = await db.execute(
    `SELECT localNumber, city, state, address, email, phone, website, bookSignReq, signBook2, signResignInfo, resignDates, jobBoardUrl, jobLine, contactDispatch, howToResign, policiesProc, outsideAgreements FROM locals ORDER BY localNumber`
  );

  // Group locals into regional documents for efficient RAG retrieval
  const regions: Record<string, any[]> = {};
  for (const local of locals) {
    const state = local.state || 'Unknown';
    if (!regions[state]) regions[state] = [];
    regions[state].push(local);
  }

  // Process states one at a time to avoid memory buildup
  const stateKeys = Object.keys(regions);
  for (let si = 0; si < stateKeys.length; si++) {
    const state = stateKeys[si];
    const stateLocals = regions[state];
    let content = `IBEW Local Union Halls - ${state}\n\n`;
    for (const local of stateLocals) {
      content += `--- Local ${local.localNumber} (${local.city}, ${state}) ---\n`;
      content += `Address: ${local.address || 'N/A'}\n`;
      content += `Phone: ${local.phone || 'N/A'}\n`;
      content += `Email: ${local.email || 'N/A'}\n`;
      content += `Website: ${local.website || 'N/A'}\n`;
      content += `Dispatch Contact: ${local.contactDispatch || 'N/A'}\n`;
      content += `Job Board: ${local.jobBoardUrl || 'N/A'}\n`;
      content += `Job Line: ${local.jobLine || 'N/A'}\n`;
      content += `Book Sign Requirements: ${local.bookSignReq || 'N/A'}\n`;
      content += `Sign Book 2 Process: ${local.signBook2 || 'N/A'}\n`;
      content += `Sign/Resign Info: ${local.signResignInfo || 'N/A'}\n`;
      content += `How to Resign: ${local.howToResign || 'N/A'}\n`;
      content += `Resign Dates: ${local.resignDates || 'N/A'}\n`;
      content += `Policies & Procedures: ${local.policiesProc || 'N/A'}\n`;
      content += `Outside Agreements: ${local.outsideAgreements || 'N/A'}\n\n`;
    }
    
    await insertDocument(
      `IBEW Local Union Halls - ${state}`,
      'procedure',
      content,
      { state, description: `Complete directory of IBEW local union halls in ${state} with contact info, book signing procedures, dispatch, and referral information.` }
    );
    // Delay between states to prevent memory pressure
    await new Promise(r => setTimeout(r, 500));
  }
}

async function loadCBADocuments() {
  console.log('\n=== Loading CBA Documents ===');
  const fs = await import('fs');
  const path = await import('path');
  
  const cbaFiles = [
    {
      file: '/home/ubuntu/ca-outside-line-agreement.txt',
      title: 'California Outside Line Construction Agreement (2022-2027) - IBEW 1245/47',
      category: 'cba',
      state: 'California',
      description: 'Full California Outside Line Construction Agreement between CalNev JATC/IBEW Locals 1245 & 47 and NECA. Covers wages, classifications, subsistence, overtime, holidays, health & welfare, NEAP pension, eight-hour rest period, show-up pay, travel, and all working conditions for outside line construction in California.',
      sourceUrl: 'https://ibew1245.com/wp-content/uploads/2022/06/California-Outside-Line-Construction-Agreement-2022-2027-signed.pdf'
    },
    {
      file: '/home/ubuntu/ibew396-nevada-outside-2022-2025.txt',
      title: 'Nevada Outside Line Construction Agreement (2022-2025) - IBEW Local 396',
      category: 'cba',
      state: 'Nevada',
      localNumber: 396,
      description: 'Full Nevada Outside Line Construction Agreement between IBEW Local 396 and Western Line Constructors Chapter NECA. Covers wages ($55.77-$58.73 JL), $50/day subsistence, classifications, overtime, holidays, health & welfare, NEAP pension.',
      sourceUrl: 'https://calnevjatc.org/wp-content/uploads/2025/02/CBA-2022-2025-396-Nevada-Outside-Line-Construction-Agreement.pdf'
    },
    {
      file: '/home/ubuntu/ibew104-commercial-2024-2028.txt',
      title: 'Commercial Line Agreement (2024-2028) - IBEW Local 104 South',
      category: 'cba',
      state: 'Massachusetts',
      localNumber: 104,
      description: 'Commercial Line Construction Agreement between Northeastern Line Constructors Chapter NECA and IBEW Local 104 South. Covers commercial outside electrical work including classifications, wages, working conditions.',
      sourceUrl: 'https://ibew104.org/wp-content/uploads/2024/08/104-COMMERCIAL-AGR-2024-2028.pdf'
    },
    {
      file: '/home/ubuntu/ibew1393-outside-2024-2026.txt',
      title: 'Outside Line Agreement (2024-2027) - IBEW Local 1393',
      category: 'cba',
      state: 'Indiana',
      localNumber: 1393,
      description: 'Agreement between American Line Builders Chapter NECA and IBEW Local 1393 covering utility & commercial outside electrical power work including high voltage pipe type cable work and electrical underground construction.',
      sourceUrl: 'https://www.ibewlocal1393.com/Uploads/UploadedFiles/news%20feed%202024/1393-A%20CBA%202024-2026%20FINAL.pdf'
    },
    {
      file: '/home/ubuntu/ibew304-outside-cba.txt',
      title: 'Outside Line Agreement (2024-2028) - IBEW Local 304',
      category: 'cba',
      state: 'Texas',
      localNumber: 304,
      description: 'Collective Bargaining Agreement between IBEW Local 304 and Southwestern Line Constructors Chapter NECA. Covers outside line construction in the Southwest region.',
      sourceUrl: 'https://www.swlcat.org/files/CBA%20IBEW%20304.pdf'
    },
    {
      file: '/home/ubuntu/ibew702-outside-2022-2026.txt',
      title: 'Outside Line Agreement (2022-2026) - IBEW Local 702',
      category: 'cba',
      state: 'Illinois',
      localNumber: 702,
      description: 'Agreement between American Line Builders Chapter NECA and IBEW Local 702 covering utility, commercial and electrical underground outside power work in Illinois, Missouri, and Southern Indiana.',
      sourceUrl: 'https://ibew702.org/wp-content/uploads/2023/08/6-702-A-CBA-2022-2026-Stamped.pdf'
    },
    {
      file: '/home/ubuntu/ibew369-outside-agreement.txt',
      title: 'Outside Line Agreement (2023-2026) - IBEW Locals 317, 369, 934',
      category: 'cba',
      state: 'Kentucky',
      localNumber: 369,
      description: 'Agreement between American Line Builders Chapter NECA and IBEW Locals 317, 369, and 934 covering utility outside power and high tension pipe type cable work in Kentucky, Virginia, and West Virginia.',
      sourceUrl: 'https://www.ibewlocal369.com/Uploads/UploadedFiles/Outside_Agreement.pdf'
    },
    {
      file: '/home/ubuntu/swlcat-outside-line-2025-2029.txt',
      title: 'Outside Line Agreement (2025-2029) - IBEW Local 611',
      category: 'cba',
      state: 'New Mexico',
      localNumber: 611,
      description: 'Agreement between Southwestern Line Constructors Chapter NECA and IBEW Local 611. Covers outside line construction in the Southwest.',
      sourceUrl: 'https://www.swlcat.org/files/Outside%20Line%20CBA%202025%20through%202029%20%281%29.pdf'
    }
  ];

  for (const cba of cbaFiles) {
    try {
      if (fs.existsSync(cba.file)) {
        const content = fs.readFileSync(cba.file, 'utf-8');
        if (content.length > 100) {
          await insertDocument(cba.title, cba.category, content, {
            state: cba.state,
            localNumber: (cba as any).localNumber,
            description: cba.description,
            sourceUrl: cba.sourceUrl
          });
        } else {
          console.log(`  Skipping ${cba.title} - content too short (scanned PDF?)`);
        }
      } else {
        console.log(`  File not found: ${cba.file}`);
      }
    } catch (err) {
      console.error(`  Error loading ${cba.title}:`, err);
    }
  }
}

async function loadSafetyDocuments() {
  console.log('\n=== Loading Safety Documents ===');
  const fs = await import('fs');

  // CalNev Red Book
  const redBookPath = '/home/ubuntu/calnev-red-book-2020.txt';
  if (fs.existsSync(redBookPath)) {
    const content = fs.readFileSync(redBookPath, 'utf-8');
    if (content.length > 100) {
      await insertDocument(
        'CalNev Red Book - California/Nevada Safety Manual (2020)',
        'safety',
        content,
        {
          state: 'California',
          description: 'Complete California-Nevada Safety Manual (Red Book) effective July 1, 2020. Covers PPE requirements, rubber gloving procedures (Class 2 up to 17kV, Class 3 up to 21kV), minimum clearance distances, tailboard briefings, grounding procedures, de-energizing, live-line tools, pole-mounted apparatus, cranes/hoists near energized lines, wildfire smoke protocols, and all safety rules for outside line construction.',
          sourceUrl: 'https://ibew1245.com/wp-content/uploads/2025/03/California-Safety-Manual-Red-Book-July-1-2020.pdf'
        }
      );
    }
  }

  // 4th District Safety Rules (if extracted)
  const fourthDistPath = '/home/ubuntu/ibew-4th-district-safety-rules.txt';
  if (fs.existsSync(fourthDistPath)) {
    const content = fs.readFileSync(fourthDistPath, 'utf-8');
    if (content.length > 100) {
      await insertDocument(
        'IBEW 4th District Safety Rules',
        'safety',
        content,
        {
          description: 'Safety rules for the IBEW 4th District covering Kentucky, Virginia, West Virginia, and surrounding areas. Covers electrical worker safety, PPE, clearances, and working procedures.',
          sourceUrl: 'https://www.ibewlocal369.com/Uploads/UploadedFiles/4th-district-safety-rules_20250327141304.pdf'
        }
      );
    }
  }
}

async function loadConstitutionAndPortability() {
  console.log('\n=== Loading IBEW Constitution & Portability ===');
  const fs = await import('fs');

  // IBEW Constitution
  const constPath = '/home/ubuntu/ibew-constitution-2022.txt';
  if (fs.existsSync(constPath)) {
    const content = fs.readFileSync(constPath, 'utf-8');
    if (content.length > 100) {
      await insertDocument(
        'IBEW Constitution (2022) - Complete',
        'procedure',
        content,
        {
          description: 'Complete IBEW Constitution 2022 including: Oath of Obligation (Article XX Sec. 4), Traveling Cards (Article XXIII - transfer procedures, deposit rules, 5-year rule, working cards), membership requirements, dues, reinstatement, L.U. governance, pension benefits, and all constitutional provisions governing IBEW members.',
          sourceUrl: 'https://ibew702.org/wp-content/uploads/2023/04/2022-IBEW-Constitution.pdf'
        }
      );
    }
  }

  // Portability Agreement
  const portPath = '/home/ubuntu/neca-ibew-portability-2024.txt';
  if (fs.existsSync(portPath)) {
    const content = fs.readFileSync(portPath, 'utf-8');
    if (content.length > 100) {
      await insertDocument(
        'NECA/IBEW Employee Portability Agreement (2024)',
        'cba',
        content,
        {
          description: 'NECA/IBEW Agreement on Employee Portability (2024). Covers how contractors can bring employees into other local jurisdictions: max 4 employees per job, 2-week payroll requirement, specialty work provisions, fringe benefit reciprocity, 180-day shop/office rule, and FAQ on implementation.',
          sourceUrl: 'https://www.necanet.org/docs/default-source/labor-relations-conference/pattern-agreement-guide-agreement-language/2024-neca-ibew-agreement-on-employee-portability-2.pdf'
        }
      );
    }
  }

  // NEAT Syllabus
  const neatPath = '/home/ubuntu/neat-syllabus.txt';
  if (fs.existsSync(neatPath)) {
    const content = fs.readFileSync(neatPath, 'utf-8');
    if (content.length > 50) {
      await insertDocument(
        'NEAT (National Electrical Apprenticeship Training) Syllabus',
        'procedure',
        content,
        {
          description: 'National Electrical Apprenticeship Training syllabus covering the curriculum and requirements for IBEW outside line apprenticeship programs.',
          sourceUrl: 'https://ibew104.org/wp-content/uploads/2017/07/NEAT-SYLLABUS.pdf'
        }
      );
    }
  }
}

async function loadStormAgreementDetailed() {
  console.log('\n=== Loading Detailed Storm Agreement ===');
  
  // Comprehensive storm agreement content compiled from multiple sources
  const stormContent = `
NECA/IBEW NATIONAL STORM AGREEMENT (2024-2028)
Complete Reference Guide for IBEW Members

=== OVERVIEW ===
The National Storm Agreement is a collective bargaining agreement between NECA and IBEW that governs emergency storm restoration work. It provides FULL PORTABILITY - any IBEW journeyman lineman can work storm restoration in ANY local's jurisdiction without penalties, book signing requirements, or jurisdictional issues.

=== KEY PROVISIONS ===

PORTABILITY:
- Members working under the Storm Agreement maintain their home local membership
- No need to sign books in the receiving local
- No penalties for working outside your home jurisdiction during storm events
- Your home local benefits (health, pension) continue to accrue

WAGE RATES:
- Storm work is paid at the RECEIVING local's prevailing wage rate
- If the receiving local's rate is higher than your home local, you get the higher rate
- All hours are straight time for first 8 hours, then overtime applies
- DOUBLE TIME after 8 hours in a 24-hour period
- DOUBLE TIME on Sundays and holidays

NEAP (National Electrical Annuity Plan):
- $10.50/hour NEAP contribution on ALL hours worked (as of 2024)
- Paid by the contractor on top of wages
- Accrues to your personal NEAP account regardless of which local you're working in

SUBSISTENCE/PER DIEM:
- Varies by receiving local agreement
- Typically $50-$100/day flat rate
- Some locals pay actual lodging + meals

TRAVEL PAY:
- Portal-to-portal pay for travel to storm staging areas
- Mileage reimbursement at IRS rate
- Travel time paid at straight time rate

EIGHT-HOUR REST PERIOD:
- Mandatory 8-hour rest period between shifts
- If called back before 8 hours, ALL hours are at double time until 8-hour rest is achieved
- Rest period begins when you arrive at your lodging (not when you leave the job)

MEALS:
- $20 per meal allowance every 5 hours worked
- If working 16+ hours, employer must provide hot meals or equivalent allowance
- Some contractors provide meals directly at staging areas

WORKING CONDITIONS:
- Maximum 16-hour shifts (safety requirement)
- Proper lodging must be provided (no sleeping in trucks)
- Hotel/motel accommodations required
- Two workers minimum per crew for safety
- All OSHA and local safety rules apply

EQUIPMENT:
- Employer provides all tools and equipment
- Personal tools: employer responsible for replacement if damaged/lost during storm
- CDL requirements vary by contractor and state

DISPATCH PROCEDURE FOR STORM WORK:
1. Storm event declared by utility
2. Signatory contractors activate storm rosters
3. Members on storm rosters are called in order of sign-up date
4. You can be on multiple contractor storm rosters simultaneously
5. Once activated, report to staging area within specified timeframe
6. Failure to report may result in removal from that contractor's roster

=== SIGNATORY STORM CONTRACTORS (UNION ONLY) ===
The following contractors are NECA signatory and authorized to dispatch under the National Storm Agreement:

TIER 1 (Major National):
- Quanta Services (union arm) - Pike is NOT union, Quanta's union subs are
- MYR Group (Sturgeon Electric is the union arm)
- Michels Power
- Henkels & McCoy
- Danella Companies
- Black & Veatch

TIER 2 (Regional/Specialty):
- Divergent Alliance (formerly Asplundh Line)
- Wilson Construction (Pacific NW)
- Hot Line Construction
- Intren (Midwest)
- Potelco (Pacific NW)
- PAR Western (West)
- Summit Line Construction
- NPL Construction
- Primoris Electric
- Edison Power Constructors
- Davis H. Elliot
- Irby Construction
- T&D Solutions
- Mastec (ONLY their IBEW signatory division - parent is non-union)
- Border States Electric
- Riggs Distler
- Asplundh (tree trimming division, IBEW signatory)

=== NON-UNION CONTRACTORS - DO NOT SIGN WITH ===
- Pike Electric (confirmed open shop, owned by MYR Group but non-union)
- MasTec parent company (non-union, only their specific IBEW division is signatory)
- Any contractor not listed on your local's signatory employer list
- Any contractor that asks you to work without dispatching through the hall

=== HOW TO GET ON STORM ROSTERS ===
1. Contact signatory contractors directly (most have online forms)
2. Sign up through your local union's storm roster system
3. Keep your certifications current (CDL, OSHA, first aid, CPR)
4. Maintain current contact information
5. Be ready to mobilize within 24-48 hours of activation

=== STORM ROSTER REQUIREMENTS ===
- Valid IBEW membership (dues current)
- Journeyman Lineman classification (or equivalent)
- Valid CDL (Class A preferred, Class B minimum for most)
- Current OSHA 10 or 30
- First Aid/CPR certification
- Rubber glove certification (if working in gloving jurisdictions)
- Personal PPE (hard hat, safety glasses, FR clothing, steel-toe boots)
`;

  await insertDocument(
    'NECA/IBEW National Storm Agreement - Complete Guide (2024-2028)',
    'cba',
    stormContent,
    {
      description: 'Comprehensive guide to the NECA/IBEW National Storm Agreement including portability, wage rates, NEAP contributions, per diem, travel pay, 8-hour rest period, meals, working conditions, dispatch procedures, signatory contractor list, and storm roster requirements.',
    }
  );
}

async function loadGlovingStickingGuide() {
  console.log('\n=== Loading Gloving vs Sticking Jurisdictional Guide ===');
  
  const content = `
IBEW GLOVING VS HOTSTICKING - COMPLETE JURISDICTIONAL GUIDE

=== OVERVIEW ===
"Gloving" and "Sticking" (hotsticking) are two methods of working on energized electrical lines. Different IBEW locals and regions have different practices based on:
- State regulations
- Historical practice
- Utility requirements
- Weather conditions
- Terrain and access considerations

=== DEFINITIONS ===

RUBBER GLOVING:
- Working on energized conductors using insulating rubber gloves and sleeves
- Worker makes direct hand contact with energized conductor through rubber insulation
- Requires bucket truck with insulated boom (tested annually)
- Class 2 gloves: up to 17kV phase-to-phase
- Class 3 gloves: up to 21kV phase-to-phase
- Gloves tested on 90-day cycle, sleeves same voltage rating or higher
- Faster for distribution work (4kV-21kV)
- More efficient for repetitive tasks (changing transformers, taps, cutouts)

HOTSTICKING (Live-Line Tools):
- Working on energized conductors using insulated fiberglass sticks/tools
- Worker never makes direct contact - tools provide the insulation
- Can work at ANY voltage (transmission and distribution)
- Required for voltages above 21kV
- Safer in wet/rainy conditions (no rubber degradation concern)
- Preferred in areas with frequent rain (Pacific Northwest)
- Requires specialized tool training

=== JURISDICTIONAL BREAKDOWN ===

HOTSTICK-ONLY JURISDICTIONS (No rubber gloving on energized):
- Local 77 (Seattle, WA) - Washington State law prohibits gloving on transmission
- Local 125 (Portland, OR) - Oregon practice, hotstick dominant
- Local 483 (Tacoma, WA) - Same as Local 77, Washington State rules
- Local 659 (Medford, OR) - Oregon/Southern Oregon, hotstick practice
- Pacific Northwest generally: Rain, wet conditions make rubber gloving dangerous
  * Wet rubber gloves can track (allow current to flow along wet surface)
  * PNW linemen are trained exclusively on hotstick methods
  * Travelers from gloving jurisdictions MUST adapt to hotstick methods here

GLOVING-DOMINANT JURISDICTIONS:
- Local 47 (Riverside, CA) - CalNev Red Book, gloving up to 21kV
- Local 1245 (Vacaville, CA) - CalNev Red Book, gloving standard practice
- Local 222 (Reddick, FL) - Florida, gloving dominant
- Local 84 (Atlanta, GA) - Southeast, gloving standard
- Local 443 (Montgomery, AL) - Southeast, gloving standard
- Local 175 (Chattanooga, TN) - Southeast, gloving dominant
- Most Southeast locals - Dry climate, gloving efficient
- Most Southwest locals - Dry climate, gloving standard

DUAL-PRACTICE JURISDICTIONS (Both gloving AND hotsticking):
- Local 47 (Riverside, CA) - Gloving primary, hotstick for transmission
- Local 1245 (Vacaville, CA) - Gloving primary, hotstick for higher voltages
- Local 449 (Pocatello, ID) - Both methods used depending on utility
- Local 12 (Pueblo, CO) - Both methods, depends on contractor/utility
- Local 111 (Denver, CO) - Both methods used
- Local 396 (Las Vegas, NV) - Both methods, CalNev agreement applies
- Local 57 (Salt Lake City, UT) - Both methods
- Local 66 (Houston, TX) - Both methods
- Local 304 (Topeka, KS) - Both methods

=== IMPORTANT NOTES FOR TRAVELERS ===

1. ALWAYS ask about local practice BEFORE starting work
2. If you're from a gloving jurisdiction traveling to PNW:
   - You WILL need to learn hotstick methods
   - Some contractors provide transition training
   - Don't assume you can glove just because you're qualified
3. If you're from a hotstick jurisdiction traveling to Southeast/California:
   - You may need rubber glove certification
   - CalNev Red Book training may be required
   - Glove testing and certification must be current
4. Storm work: The receiving local's practice applies
   - If storm is in PNW, you hotstick
   - If storm is in Southeast, you may glove
   - Contractor will specify method based on utility requirements

=== CALNEV RED BOOK RUBBER GLOVING RULES (Locals 47, 1245, 396) ===

Equipment Requirements:
- Class 2 rubber gloves with protectors: up to 17kV phase-to-phase
- Class 3 rubber gloves minimum: 17kV to 21kV phase-to-phase
- Sleeves: same voltage rating as gloves or higher, mandatory above 7,500V
- Gloves/sleeves: 90-day change-out cycle from issue date
- Blankets: 180-day change-out cycle from issue date
- Shelf life: 6 months from last test date
- Air and water test at beginning of each work period
- Visual inspection daily before use
- No patches allowed on any insulating equipment
- Bucket trucks: annual dielectric test required
- Both upper and lower booms must be insulated for gloving above 7,500V
- Bucket liners with bottom protector required, tested annually

Minimum Approach Distances (CalNev Red Book):
- Up to 50kV: 10 feet
- Over 50 to 200kV: 15 feet
- Over 200 to 350kV: 20 feet
- Over 350 to 500kV: 25 feet
- Over 500 to 750kV: 35 feet
- Over 750 to 1,000kV: 45 feet

=== PACIFIC NORTHWEST HOTSTICK RULES (Locals 77, 125, 483, 659) ===

Key Principles:
- All energized work done with live-line tools (hotsticks)
- No direct hand contact with energized conductors
- Tools must be clean, dry, and tested
- Minimum 2-person crew for all energized work
- Tailboard briefing required before every job
- Weather assessment required (wind, rain, lightning)
- If conditions deteriorate, work stops until safe

Training Requirements:
- Apprenticeship includes extensive hotstick training
- Annual refresher training on live-line tool use
- Tool inspection and maintenance certification
- Specific training on each utility's equipment and procedures
`;

  await insertDocument(
    'IBEW Gloving vs Hotsticking - Complete Jurisdictional Guide',
    'safety',
    content,
    {
      description: 'Comprehensive guide to rubber gloving vs hotsticking practices across all IBEW jurisdictions. Covers which locals use which method, CalNev Red Book rules, PNW hotstick rules, dual-practice jurisdictions, and critical information for travelers moving between jurisdictions.',
    }
  );
}

// Main execution
export async function runFullRAGLoad() {
  console.log('🔄 Starting Full RAG Knowledge Base Load...');
  console.log('This will load all available IBEW documentation into the RAG system.');
  
  const startTime = Date.now();
  
  try {
    await loadStormAgreementDetailed();
    await loadGlovingStickingGuide();
    await loadConstitutionAndPortability();
    await loadSafetyDocuments();
    await loadCBADocuments();
    await loadLocalsFromDB();
    
    const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
    console.log(`\n✅ Full RAG load complete in ${elapsed} minutes`);
  } catch (err) {
    console.error('❌ RAG load failed:', err);
    throw err;
  }
}
