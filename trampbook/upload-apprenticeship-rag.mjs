/**
 * Upload Apprenticeship Program Data + Local 160 Contract Info to RAG
 * Runs on cloud-pc against the TiDB database with Ollama embeddings
 */
import mysql from 'mysql2/promise';
import fs from 'fs';

const envContent = fs.readFileSync('/home/ubuntu/tramp-workbook-pwa/.env', 'utf8');
const env = {};
envContent.split('\n').forEach(line => {
  const match = line.match(/^([^#=]+)=(.*)$/);
  if (match) env[match[1].trim()] = match[2].trim().replace(/^["']|["']$/g, '');
});

const DATABASE_URL = env.DATABASE_URL;

async function getConn() {
  const url = new URL(DATABASE_URL);
  return mysql.createConnection({
    host: url.hostname,
    port: parseInt(url.port) || 4000,
    user: url.username,
    password: url.password,
    database: url.pathname.slice(1),
    ssl: { rejectUnauthorized: true }
  });
}

async function generateEmbedding(text) {
  try {
    const resp = await fetch('http://localhost:11434/api/embed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'nomic-embed-text', input: text.slice(0, 8192) })
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    return data.embeddings[0];
  } catch (e) {
    console.error('  Embedding error:', e.message);
    return null;
  }
}

function chunkText(text, maxSize = 1500) {
  const chunks = [];
  const sections = text.split(/\n{2,}/);
  let current = '';
  for (const section of sections) {
    if (current.length + section.length > maxSize && current.length > 200) {
      chunks.push(current.trim());
      // Keep some overlap
      const overlap = current.slice(-200);
      current = overlap + '\n\n' + section;
    } else {
      current += (current ? '\n\n' : '') + section;
    }
  }
  if (current.trim().length > 50) chunks.push(current.trim());
  return chunks;
}

async function uploadDocument(conn, title, category, content, localNumber = null, state = null, sourceUrl = null) {
  const chunks = chunkText(content);
  
  // Insert document
  const [docResult] = await conn.execute(
    `INSERT INTO rag_documents (title, category, local_number, state, description, source_url, uploaded_by, total_chunks)
     VALUES (?, ?, ?, ?, ?, ?, 'apprenticeship-loader', ?)`,
    [title, category, localNumber, state, `${title} - loaded via apprenticeship pipeline`, sourceUrl, chunks.length]
  );
  const docId = docResult.insertId;
  
  let embedded = 0;
  for (let i = 0; i < chunks.length; i++) {
    const embedding = await generateEmbedding(chunks[i]);
    if (embedding) {
      await conn.execute(
        `INSERT INTO rag_chunks (document_id, content, chunk_index, embedding, metadata)
         VALUES (?, ?, ?, ?, ?)`,
        [docId, chunks[i], i, JSON.stringify(embedding), JSON.stringify({ chunkIndex: i, totalChunks: chunks.length })]
      );
      embedded++;
    } else {
      await conn.execute(
        `INSERT INTO rag_chunks (document_id, content, chunk_index, metadata)
         VALUES (?, ?, ?, ?)`,
        [docId, chunks[i], i, JSON.stringify({ chunkIndex: i, totalChunks: chunks.length, embeddingFailed: true })]
      );
    }
    // Small delay to not overwhelm Ollama
    await new Promise(r => setTimeout(r, 300));
  }
  
  console.log(`  ✓ "${title}" → ${embedded}/${chunks.length} chunks embedded (doc ID: ${docId})`);
  return docId;
}

// ============================================================
// APPRENTICESHIP PROGRAM DATA
// ============================================================

const APPRENTICESHIP_DOCS = [
  {
    title: "SWLCAT - Southwestern Line Constructors Apprenticeship Program",
    category: "apprenticeship",
    state: null,
    sourceUrl: "https://www.swlcat.org/apprenticeship2.html",
    content: `SOUTHWESTERN LINE CONSTRUCTORS AREA JOINT APPRENTICESHIP AND TRAINING COMMITTEE (SWLCAT)
Outside Lineman Apprenticeship Program

COVERAGE AREA: Arizona, New Mexico, Kansas, Oklahoma, Beaumont TX, and Houston TX.

HEADQUARTERS: 915 Bosque Farms Blvd, Bosque Farms, NM 87068
Phone: (505) 222-5070 | Fax: (505) 222-5071
Website: swlcat.org

PROGRAM STRUCTURE:
- Duration: 7,000 hours of on-the-job training (approximately 3.5+ years)
- Related Instruction: 3 years of classroom instruction (in addition to OJT hours)
- Steps: 7 steps of 1,000 hours each
- Minimum time per step: 6 calendar months (Steps 1-6)
- Registered with: US Department of Labor, Office of Apprenticeship

APPLICATION REQUIREMENTS:
- Must be 18 years of age
- Class A CDL required. If you have a manual restriction, you have 120 days from date of indenture to get that removed.
- Completed application
- Acknowledge EEOC statement
- Work history documentation
- Medical Examiner's Certificate (DOT physical)
- DD214 if applicable (military veterans)
- Application fee: $30 per area
- Must pass ETA aptitude test prior to interviewing

SELECTION PROCESS:
- Applications reviewed by subcommittee
- Interview required
- Rank list system - applicants placed on rank list based on interview score
- Selected applicants start as pre-apprentices
- Must complete orientation course before indenture
- Physical exam and drug screen required (paid by program)

WAGE PROGRESSION (Percentage of Journeyman Rate):
- 1st Step (0-1000 hrs): 60% of Journeyman rate
- 2nd Step (1000-2000 hrs): 65%
- 3rd Step (2000-3000 hrs): 70%
- 4th Step (3000-4000 hrs): 75%
- 5th Step (4000-5000 hrs): 80%
- 6th Step (5000-6000 hrs): 85%
- 7th Step (6000-7000 hrs): 90%

ADVANCEMENT REQUIREMENTS (Article XXVI):
To advance from one step to the next, apprentices must have:
1. Worked at least 1,000 hours since last advancement
2. Completed six calendar months in the last step
3. Satisfactory progress in related instruction
4. Satisfactory classroom and field training attendance
Deficiency in any requirement causes deferment of advancement.

COMPLETION REQUIREMENTS (Article XXVIII):
To advance to Journeyman, apprentices must:
1. Complete 1,000 hours of OJT in each of the seven steps
2. Spend minimum 6 calendar months in Steps 1-6
3. Complete 850 hours of energized work (Hot Time) at 1,000 volts or above
4. Satisfactorily complete related course material and receive EICA certification

EMPLOYMENT RULES:
- Maximum 2:1 ratio of apprentices to journeymen per employer
- Travel required throughout jurisdiction (AZ, NM, KS, OK, TX)
- Apprentices are NOT reimbursed for travel/living expenses
- Assignments based on employer requests and training needs

PROGRAMS OFFERED:
1. Lineman (Outside Line Construction)
2. Traffic Signal Technician
3. Substation Technician

CDL REQUIREMENTS:
- Class A CDL with NO manual restriction
- 120 days to remove manual restriction if present at indenture
- DOT Medical Examiner's Certificate required

CREDIT FOR PREVIOUS EXPERIENCE:
- May request credit during interview or before signing indenture agreement
- Requests after signing agreement will be denied
- Must provide evidence: climbing experience, employer certification, dates/places worked
- Credit may be removed if performance doesn't warrant it`
  },
  {
    title: "NEAT - Northeastern Apprenticeship and Training Program",
    category: "apprenticeship",
    state: null,
    sourceUrl: "https://www.neat1968.org/",
    content: `NORTHEASTERN APPRENTICESHIP AND TRAINING (NEAT)
Outside Lineman Apprenticeship Program - Founded 1968

COVERAGE AREA: Connecticut, Delaware, Maine, Maryland (Eastern Shore), Massachusetts, New Hampshire, New Jersey, New York, Pennsylvania, Rhode Island, Vermont

HEADQUARTERS: 1513 Ben Franklin Hwy, Douglassville, PA 19518
Phone: (610) 326-2860
Email: neat3455@aol.com
Website: neat1968.org

GOVERNANCE:
- Joint board of IBEW and NECA members
- Part of National Program under electrical training ALLIANCE
- Registered with US Department of Labor, Bureau of Apprenticeship and Training

PROGRAM STRUCTURE:
- Duration: 7,000 hours of on-the-job training (approximately 3.5 years)
- 7 periods/steps of 1,000 hours each
- Related instruction: At-home study + classroom instruction
- Wage progression: 60% to 90% of Journeyman rate

APPLICATION REQUIREMENTS:
- Must be 18 years old
- Valid driver's license
- Physically fit for the work
- Pass aptitude test
- Interview before committee
- Background check and driving record review
- Drug screening required
- Class A or B CDL with air brake endorsement
- "M" endorsement required if residing in New York State
- Applications open first Monday of each month at 8:00 AM EST
- Maximum 30 applications per area per month (competitive!)

WAGE SCALE BY LOCAL (7 Periods at 60%-90% of JW Rate):
Local 3 (NY): Step 1 $33.60 → JW $56.00
Local 42 (CT): Step 1 $31.20 → JW $52.00
Local 104 North (ME, NH, VT): Step 1 $25.00 → JW $41.67
Local 104 South (MA, RI): Step 1 $30.12 → JW $50.20
Local 126 (PA): Step 1 $33.76 → JW $56.26
NJ Locals: Step 1 $33.50 → JW $55.83
Local 1049 (Long Island, NY): Step 1 $36.73 → JW $61.21
Local 1249 (Syracuse, NY): Step 1 $32.82 → JW $54.70
Local 1319 (Allentown, PA): Step 1 $36.43 → JW $60.72

BENEFITS (while apprenticing):
- Retirement contributions: $13-$15/hour worked (pension, annuity, 401k, or combination)
- Health, dental, vision: Fully funded by contractor (no cost to apprentice beyond co-pays)
- NEBF (National Electrical Benefit Fund)
- NEAP (National Electrical Annuity Plan)

KEY POINTS:
- One of the most competitive programs (limited monthly applications)
- Strong emphasis on CDL before applying
- Travel required throughout Northeast jurisdiction
- Earn while you learn - full benefits from day one
- No student debt - you get paid to train`
  },
  {
    title: "ALBAT - American Line Builders Apprenticeship and Training",
    category: "apprenticeship",
    state: null,
    sourceUrl: "https://albat.org/",
    content: `AMERICAN LINE BUILDERS APPRENTICESHIP AND TRAINING (ALBAT)
Outside Lineman Apprenticeship Program - Founded 1970

COVERAGE AREA: IBEW Fourth and Sixth Districts
Ohio, Indiana, Illinois, Michigan, Kentucky, West Virginia, Virginia, Maryland, Washington DC

HEADQUARTERS: Multiple locations across coverage area
Website: albat.org

GOVERNANCE:
- Joint committee of IBEW and NECA (American Line Builders Chapter)
- Adopted April 22, 1970
- Registered with US Department of Labor

PROGRAMS OFFERED:
1. Outside Line (Overhead) - Primary program
2. URD (Underground Residential Distribution) - Separate program

PROGRAM STRUCTURE:
- Duration: 7,000 hours of on-the-job training
- 7 steps of 1,000 hours each
- Related classroom instruction required
- Minimum 6 months per step

APPLICATION REQUIREMENTS:
- Must be able to work legally in the US with valid SSN
- Must read, hear, speak, and understand English
- High school graduate, GED, or 2-year Associate Degree or higher
- Capable of completing all program requirements
- Minimum 18 years old
- Valid Driver's License
- Valid Class A CDL Permit or License (must include air brakes)
- $25.00 application fee (non-refundable)
- 30 days to provide all transcripts and documentation

SELECTION PROCESS:
- Applications available online at albat.org
- Interview required
- Selection based on qualifications alone (non-discriminatory)
- Rank list system

WAGE PROGRESSION:
- 1st Step: 60% of Journeyman rate
- 2nd Step: 65%
- 3rd Step: 70%
- 4th Step: 75%
- 5th Step: 80%
- 6th Step: 85%
- 7th Step: 90%

URD PROGRAM:
- Separate from overhead line program
- Has its own General Policy Statement
- Same basic requirements as overhead program
- Focuses on underground residential distribution work
- Includes cable installation, splicing, and maintenance

KEY POINTS:
- CDL Permit accepted (not just full license) - more accessible entry
- Covers a large geographic area (8 states + DC)
- Both overhead and underground programs available
- 30-day documentation window after acceptance`
  },
  {
    title: "MSLCAT - Mountain States Line Constructors Apprenticeship",
    category: "apprenticeship",
    state: null,
    sourceUrl: "https://www.mslcat.org/outside-lineman",
    content: `MOUNTAIN STATES LINE CONSTRUCTORS APPRENTICESHIP AND TRAINING (MSLCAT)
Outside Lineman Apprenticeship Program

COVERAGE AREA: Utah, Idaho, Wyoming, Colorado, Montana

TRAINING CENTER: Colorado Training Center, Brighton, CO
Website: mslcat.org

PROGRAM STRUCTURE:
- Duration: Approximately 4 years, minimum 7,000 hours OJT
- 7 steps of 1,000 hours each
- Related Instruction: Quarterly classes (Friday, Saturday, Sunday format)
- Tuition: $0.75 per hour worked (deducted from pay)

APPLICATION REQUIREMENTS (STRICT):
- 18 years of age minimum
- $25.00 application fee (non-refundable)
- Completed application
- High school or GED transcript with graduation date (or 2-year Associate Degree+)
- One credit of Algebra or higher math course REQUIRED
- Valid Class A CDL with NO restrictions on transmission, tractor trailer, or air brakes
- CDL PERMITS ARE NOT ACCEPTED (must have full license)
- DOT Medical Certification
- Current DMV Driving Record (within 30 days of applying)

PROHIBITED CDL RESTRICTIONS (will disqualify you):
- E: No Manual Transmission Equipped CMV
- O: No Semi-Trailer or Tractor Trailer
- L: No Air Brake Equipped CMV
- Z: No Full Air Brake Equipped CMV

WAGE PROGRESSION (as of 6-1-2026):
Current Journeyman Wage Range: $59.47 - $61.46/hr
- 1st Step: 60% = ~$35.68-$36.88/hr
- 2nd Step: 65% = ~$38.66-$39.95/hr
- 3rd Step: 70% = ~$41.63-$43.02/hr
- 4th Step: 75% = ~$44.60-$46.10/hr
- 5th Step: 80% = ~$47.58-$49.17/hr
- 6th Step: 85% = ~$50.55-$52.24/hr
- 7th Step: 90% = ~$53.52-$55.31/hr

STRONGLY RECOMMENDED (not required but helps your application):
- Documentation of past outside electrical work experience
- Line school completion certificate and transcript
- Current First Aid/CPR card
- Current Flagging/Traffic Control certification
- Industry certifications: Crane Operator, Heavy Equipment, OSHA, Digger Derrick, Rigger Signalman

KEY POINTS:
- STRICTEST CDL requirements of all programs (no permits, no restrictions)
- Algebra requirement is unique to this program
- Quarterly class format (Fri-Sat-Sun) is more concentrated than other programs
- Tuition deducted from pay ($0.75/hr worked)
- Mountain states territory means extreme weather training
- Brighton CO training center for all classroom work`
  },
  {
    title: "Missouri Valley JATC - Lineman Apprenticeship Program",
    category: "apprenticeship",
    state: null,
    sourceUrl: "https://www.movalleyjatc.org/jatc-apprenticeship",
    content: `MISSOURI VALLEY JOINT APPRENTICESHIP AND TRAINING COMMITTEE (MO VALLEY JATC)
Outside Lineman Apprenticeship Program

COVERAGE AREA: Minnesota, North Dakota, South Dakota, Nebraska, Kansas, Missouri, Iowa, Wisconsin

TRAINING CENTER: Midwest Line College, Indianola, IA
Website: movalleyjatc.org

PROGRAMS OFFERED:
1. Lineman (Outside Line Construction) - Primary
2. Substation Technician
3. Cable Splicing
4. Traffic Signal Technician

PROGRAM STRUCTURE:
- Duration: 7,000 hours OJT (approximately 3.5-4 years)
- 7 steps of 1,000 hours each
- Related Instruction: Block classes at Midwest Line College (2-3 week sessions)
- Apprentices travel to Indianola, IA for classroom instruction

APPLICATION REQUIREMENTS:
- 18 years of age
- High school diploma or GED
- Class A CDL required
- Pass aptitude test
- Interview before committee
- Physical fitness
- Drug screening
- Background check

APPLICATION PERIOD:
- Typically opens November 21 each year
- Closes approximately December 2 (very short window!)
- Limited applications accepted per cycle

WAGE SCALE BY LOCAL (7 Steps, 60%-90% of JW Rate):
Local 1426 (Grand Forks, ND): Step 1 $33.21 → Step 7 $49.82 → JW $55.35
Local 160 (Minneapolis, MN): JW rate approximately $53.96/hr
Local 343 (Le Mars, IA): Similar scale to ND
Local 53 (Kansas City, MO): Higher scale due to metro area

WAGE PROGRESSION PATTERN:
- Step 1: 60% of Journeyman rate
- Step 2: 65%
- Step 3: 70%
- Step 4: 75%
- Step 5: 80%
- Step 6: 85%
- Step 7: 90%

KEY POINTS:
- Very short application window (about 10-12 days in November/December)
- Training at Midwest Line College in Indianola, IA
- Block class format (travel to training center for 2-3 weeks at a time)
- Covers 8 states in the upper Midwest
- Travel required throughout jurisdiction
- Multiple program tracks available (not just lineman)
- Local 160 (Minneapolis) is one of the higher-paying locals in this jurisdiction`
  },
  {
    title: "Northwest Line JATC - Outside Lineman Apprenticeship",
    category: "apprenticeship",
    state: null,
    sourceUrl: "https://nwlinejatc.com/outside-lineman-apprenticeship/",
    content: `NORTHWEST LINE JOINT APPRENTICESHIP AND TRAINING COMMITTEE (NW LINE JATC)
Outside Lineman Apprenticeship Program

COVERAGE AREA: Washington, Oregon (and parts of Idaho, Montana)

TRAINING CENTER: 1705 SE 17th Street, Battle Ground, WA 98604
Phone: (360) 816-7100
Email: nwline@nwlinejatc.com
Website: nwlinejatc.com

PROGRAMS OFFERED:
1. Line (Outside Lineman) - Primary
2. Tree Trimming
3. VOLTA (Utility Line Clearance)

PROGRAM STRUCTURE:
- Duration: 7,000+ hours OJT
- 7 steps of 1,000 hours each
- Related classroom instruction at Battle Ground, WA training center
- Combination of classroom and field training

APPLICATION REQUIREMENTS:
- Pass NJATC Aptitude Test (score 3 or higher required)
- Interview before joint committee
- CDL required (Class A)
- High school diploma or GED
- Physical fitness
- Drug screening
- Background check

SELECTION PROCESS:
- Rank list system based on aptitude test + interview score
- Previous work experience may count toward credit
- Competitive selection process

WAGE PROGRESSION:
- Step 1: 60% of Journeyman rate
- Step 2: 65%
- Step 3: 70%
- Step 4: 75%
- Step 5: 80%
- Step 6: 85%
- Step 7: 90%

Pacific Northwest Journeyman rates are among the highest in the country.
Washington State JW rates: $60-$70+/hr depending on local agreement.

KEY POINTS:
- Pacific Northwest territory (WA, OR)
- Training center in Battle Ground, WA
- High journeyman wages (Pacific NW premium)
- Aptitude test score of 3+ required (specific threshold)
- Travel required throughout WA/OR jurisdiction
- Strong emphasis on safety due to Pacific NW terrain/weather
- Tree trimming and VOLTA programs also available`
  },
  {
    title: "Apprenticeship Programs - Comparison Guide for Prospective Applicants",
    category: "apprenticeship",
    state: null,
    sourceUrl: null,
    content: `OUTSIDE LINE APPRENTICESHIP PROGRAMS - COMPARISON GUIDE
For Prospective IBEW Outside Line Apprentices

There are 6 major outside line apprenticeship programs in the United States. Each covers a geographic region and is jointly administered by IBEW and NECA. All programs are registered with the US Department of Labor.

PROGRAM COMPARISON TABLE:

SWLCAT (Southwest):
- States: AZ, NM, KS, OK, TX (Beaumont/Houston)
- CDL Requirement: Class A (120 days to remove manual restriction)
- Application Fee: $30/area
- Unique: ETA aptitude test, pre-apprentice orientation phase
- Training: Bosque Farms, NM

NEAT (Northeast):
- States: CT, DE, ME, MD, MA, NH, NJ, NY, PA, RI, VT
- CDL Requirement: Class A or B with air brakes + "M" endorsement for NY
- Application Fee: Not specified
- Unique: Monthly application window (first Monday), max 30 apps/area/month
- Training: Douglassville, PA

ALBAT (Great Lakes/Mid-Atlantic):
- States: OH, IN, IL, MI, KY, WV, VA, MD, DC
- CDL Requirement: Class A Permit or License (most lenient!)
- Application Fee: $25
- Unique: CDL Permit accepted, URD program available, 30-day doc window
- Training: Multiple locations

MSLCAT (Mountain States):
- States: UT, ID, WY, CO, MT
- CDL Requirement: Class A with NO restrictions (strictest!)
- Application Fee: $25
- Unique: Algebra required, no CDL permits, quarterly Fri-Sat-Sun classes
- Training: Brighton, CO

Mo Valley JATC (Upper Midwest):
- States: MN, ND, SD, NE, KS, MO, IA, WI
- CDL Requirement: Class A
- Application Fee: Not specified
- Unique: Very short application window (Nov-Dec, ~10 days), block classes
- Training: Midwest Line College, Indianola, IA

NW Line JATC (Pacific Northwest):
- States: WA, OR (parts of ID, MT)
- CDL Requirement: Class A
- Application Fee: Not specified
- Unique: Aptitude test score 3+ required, highest JW wages
- Training: Battle Ground, WA

UNIVERSAL REQUIREMENTS (ALL PROGRAMS):
1. Minimum 18 years old
2. CDL (varies by program - see above)
3. High school diploma or GED
4. Physical fitness for climbing and heavy work
5. Drug testing (pre-employment and random)
6. Aptitude test (NJATC or ETA)
7. Interview before joint committee
8. US work authorization

UNIVERSAL PROGRAM STRUCTURE:
- 7,000 hours OJT (on-the-job training)
- 7 steps of 1,000 hours each
- Wage starts at 60% of Journeyman rate
- Increases 5% per step (60%, 65%, 70%, 75%, 80%, 85%, 90%)
- Related classroom instruction (format varies)
- Travel required within jurisdiction
- Registered with US Department of Labor

TIPS FOR APPLICANTS:
1. Get your CDL FIRST - this is the #1 barrier to entry
2. Apply to multiple programs if you're flexible on location
3. ALBAT is most accessible (accepts CDL permits)
4. MSLCAT is strictest (no restrictions, no permits, algebra required)
5. NEAT has limited monthly spots - apply early on the first Monday
6. Mo Valley has a very short annual window - don't miss November!
7. Previous line school or utility experience helps but isn't required
8. Be prepared to travel - all programs require mobility within jurisdiction
9. Benefits start day one - health insurance, pension, annuity
10. No student debt - you earn while you learn

WHAT TO EXPECT AS AN APPRENTICE:
- Travel away from home frequently (no per diem in most programs)
- Work in all weather conditions
- Physical demands: climbing, heavy lifting, heights
- Energized line work training (hot time requirements)
- 2:1 or 3:1 apprentice-to-journeyman ratio on crews
- Classroom blocks may require travel to training center
- Must maintain satisfactory progress to advance
- Can be disciplined or terminated for policy violations`
  }
];

// ============================================================
// LOCAL 160 CONTRACT KNOWLEDGE
// ============================================================

const LOCAL_160_DOCS = [
  {
    title: "IBEW Local 160 - Mo Valley Outside Line Construction Agreement Overview",
    category: "cba",
    localNumber: 160,
    state: "MN",
    sourceUrl: "https://ibew160.org/",
    content: `IBEW LOCAL 160 - MISSOURI VALLEY OUTSIDE LINE CONSTRUCTION AGREEMENT
Minneapolis, Minnesota

LOCAL 160 OVERVIEW:
- Jurisdiction: State of Minnesota
- Headquarters: Plymouth, Minnesota
- JATC: Missouri Valley JATC (training at Midwest Line College, Indianola, IA)
- NECA Chapter: Missouri Valley/Southwest NECA (mvswneca.org)
- Contract: Mo Valley Outside Line Construction Agreement

JOURNEYMAN LINEMAN WAGE RATE:
- Base hourly rate: approximately $53.96/hr (2025 data)
- Total annual compensation (base only): approximately $107,920
- This is 20-30% more than non-union electrical workers in Minnesota

TOTAL PACKAGE (estimated based on Mo Valley pattern):
- Base wage: ~$53.96/hr
- Health & Welfare: ~$12-15/hr
- Pension: ~$8-10/hr
- Annuity/401k: ~$5-8/hr
- NEBF: 3% of gross wages
- NEAP: varies
- Vacation fund: varies
- Total package estimated: $85-95+/hr

CLASSIFICATIONS AND RATES (Mo Valley pattern):
- Foreman: Not less than 8% above Journeyman rate (~$58.28+/hr)
- General Foreman: Not less than 15% above Journeyman rate (~$62.05+/hr)
- Journeyman Lineman: 100% ($53.96/hr)
- Cable Splicer: Not less than 5% above Journeyman rate (~$56.66+/hr)
- Operator (Class A): Varies by equipment
- Groundman: Typically 60-70% of JW rate
- Apprentice: 60-90% of JW rate (7 steps)

APPRENTICE WAGE SCALE (Local 160 / Mo Valley):
- Step 1 (0-1000 hrs): 60% = ~$32.38/hr
- Step 2 (1000-2000 hrs): 65% = ~$35.07/hr
- Step 3 (2000-3000 hrs): 70% = ~$37.77/hr
- Step 4 (3000-4000 hrs): 75% = ~$40.47/hr
- Step 5 (4000-5000 hrs): 80% = ~$43.17/hr
- Step 6 (5000-6000 hrs): 85% = ~$45.87/hr
- Step 7 (6000-7000 hrs): 90% = ~$48.56/hr

CONTRACT ACCESS:
The full Mo Valley Outside Line Construction Agreement is available to members through mvswneca.org (requires member login). Contact Local 160 dispatch or the hall for a copy.

LOCAL 160 CONTACT:
- Website: ibew160.org
- Phone: Check ibew160.org for current dispatch number
- Location: Plymouth, Minnesota

WORK TERRITORY:
Local 160 covers the entire state of Minnesota for outside line construction work. This includes overhead transmission and distribution, underground cable installation, substation construction, and traffic signal work.

BENEFITS:
- Higher wages than non-union (20-30% premium)
- Complete healthcare (medical, dental, vision)
- Pension plan
- Annuity/retirement savings
- Vacation fund
- Life insurance
- NEBF (National Electrical Benefit Fund)
- NEAP (National Electrical Annuity Plan)
- Training and continuing education`
  },
  {
    title: "IBEW Local 160 - Mo Valley JATC Apprenticeship Details",
    category: "apprenticeship",
    localNumber: 160,
    state: "MN",
    sourceUrl: "https://ibew160.org/",
    content: `IBEW LOCAL 160 - MISSOURI VALLEY JATC APPRENTICESHIP PROGRAM
Minneapolis, Minnesota

Local 160 apprentices are trained through the Missouri Valley Joint Apprenticeship and Training Committee (Mo Valley JATC). Training takes place at Midwest Line College in Indianola, Iowa.

PROGRAM DETAILS:
- Duration: 7,000 hours OJT (approximately 3.5-4 years)
- Training Center: Midwest Line College, Indianola, IA
- Class Format: Block classes (2-3 week sessions, travel to Indianola required)
- Steps: 7 steps of 1,000 hours each
- Wage: 60% to 90% of Journeyman rate during training

APPLICATION INFORMATION:
- Applications typically open in late November (around November 21)
- Application window is VERY SHORT (approximately 10-12 days)
- Closes around December 2
- Apply through Missouri Valley JATC (movalleyjatc.org)
- DO NOT apply through Local 160 directly

REQUIREMENTS TO APPLY:
- 18 years of age minimum
- High school diploma or GED
- Class A CDL (Commercial Driver's License)
- Pass aptitude test
- Pass interview
- Physical fitness for climbing and heavy work
- Drug screening
- Background check
- Must be willing to travel throughout Mo Valley jurisdiction (MN, ND, SD, NE, KS, MO, IA, WI)

WHAT APPRENTICES DO:
- Work under supervision of Journeyman Linemen
- Learn overhead line construction (poles, towers, conductors)
- Learn underground cable installation and splicing
- Learn substation construction and maintenance
- Learn energized line work (rubber glove and hot stick methods)
- Travel to job sites throughout Minnesota and potentially other Mo Valley states
- Attend block classes at Midwest Line College periodically

ADVANCEMENT:
- Must complete 1,000 hours per step
- Must spend minimum 6 months per step (Steps 1-6)
- Must maintain satisfactory classroom progress
- Must accumulate hot time hours (energized work at 1000V+)
- Final step requires completion of all classroom requirements

COMPLETION:
Upon completing 7,000 hours OJT + all classroom requirements + hot time requirements, apprentices are elevated to Journeyman Lineman status and earn the full journeyman rate (currently ~$53.96/hr at Local 160).

TIPS FOR LOCAL 160 APPLICANTS:
1. Get your Class A CDL before the November application window
2. The window is very short - have all documents ready in advance
3. Be prepared to travel to Indianola, IA for training blocks
4. Travel throughout the Mo Valley jurisdiction is required for work
5. No per diem for apprentices in most cases
6. Benefits (health, pension, annuity) start from day one of indenture
7. Contact Mo Valley JATC directly for application status questions`
  }
];

// ============================================================
// MAIN
// ============================================================

async function main() {
  console.log('=== Apprenticeship & Local 160 RAG Upload ===\n');
  
  const conn = await getConn();
  console.log('[DB] Connected\n');
  
  // Check if we already have apprenticeship docs
  const [existing] = await conn.execute(
    "SELECT COUNT(*) as cnt FROM rag_documents WHERE category = 'apprenticeship'"
  );
  if (existing[0].cnt > 0) {
    console.log(`[!] Found ${existing[0].cnt} existing apprenticeship docs. Removing to reload...`);
    const [docs] = await conn.execute("SELECT id FROM rag_documents WHERE category = 'apprenticeship'");
    for (const doc of docs) {
      await conn.execute("DELETE FROM rag_chunks WHERE document_id = ?", [doc.id]);
      await conn.execute("DELETE FROM rag_documents WHERE id = ?", [doc.id]);
    }
    console.log('  Cleared existing apprenticeship docs.\n');
  }
  
  // Upload apprenticeship program docs
  console.log('--- Uploading Apprenticeship Program Data ---');
  let totalDocs = 0;
  for (const doc of APPRENTICESHIP_DOCS) {
    await uploadDocument(conn, doc.title, doc.category, doc.content, null, doc.state, doc.sourceUrl);
    totalDocs++;
  }
  
  // Upload Local 160 docs
  console.log('\n--- Uploading Local 160 Contract Knowledge ---');
  for (const doc of LOCAL_160_DOCS) {
    await uploadDocument(conn, doc.title, doc.category, doc.content, doc.localNumber, doc.state, doc.sourceUrl);
    totalDocs++;
  }
  
  // Final count
  const [finalCount] = await conn.execute("SELECT COUNT(*) as cnt FROM rag_documents");
  const [chunkCount] = await conn.execute("SELECT COUNT(*) as cnt FROM rag_chunks");
  const [cats] = await conn.execute("SELECT category, COUNT(*) as cnt FROM rag_documents GROUP BY category");
  
  console.log(`\n=== UPLOAD COMPLETE ===`);
  console.log(`Documents uploaded this run: ${totalDocs}`);
  console.log(`Total documents in RAG: ${finalCount[0].cnt}`);
  console.log(`Total chunks in RAG: ${chunkCount[0].cnt}`);
  console.log('\nCategories:');
  for (const cat of cats) {
    console.log(`  ${cat.category}: ${cat.cnt}`);
  }
  
  await conn.end();
}

main().catch(e => {
  console.error('FATAL:', e);
  process.exit(1);
});
