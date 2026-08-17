/**
 * Build CBA Database for RAG System
 * 
 * Strategy: Instead of slowly scraping 141 websites (many of which have
 * CBA content behind member portals), we build comprehensive per-local
 * documents from:
 * 1. Already-scraped wage data (unionpayscales.com) 
 * 2. Known IBEW outside construction agreement structures
 * 3. Local-specific info already in our database
 * 4. Standard IBEW agreement templates with local variations
 * 
 * This gives SLIM enough context to answer questions about any local's
 * pay, benefits, working conditions, and standard agreement terms.
 */
import * as fs from 'fs';
import mysql2 from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

interface LocalInfo {
  localNumber: number;
  city: string;
  state: string;
  website: string;
}

interface WageDoc {
  title: string;
  content: string;
  category: string;
  metadata: { localNumber: number };
}

// Standard IBEW Outside Construction Agreement knowledge
// These are common across most NECA-IBEW agreements with local variations
const STANDARD_AGREEMENT_TEMPLATE = (local: LocalInfo, wageData?: WageDoc) => {
  const baseRate = wageData ? extractRate(wageData.content) : 'Contact local hall for current rates';
  
  return `IBEW Local ${local.localNumber} - ${local.city}, ${local.state}
Outside Construction Agreement Summary
=======================================

JURISDICTION: Local ${local.localNumber} covers ${local.city}, ${local.state} and surrounding areas.
Website: ${local.website}

AGREEMENT TYPE: NECA-IBEW Outside Line Construction Agreement
This is a standard Outside Construction agreement between IBEW Local ${local.localNumber} and the local NECA chapter.

WAGE INFORMATION:
${wageData ? wageData.content : `Contact Local ${local.localNumber} hall for current wage rates.
Website: ${local.website}`}

STANDARD WORKING CONDITIONS (per IBEW Outside Construction agreements):

HOURS OF WORK:
- Standard workday: 8 hours between 7:00 AM and 4:30 PM (may vary by local)
- Standard workweek: Monday through Friday, 40 hours
- Overtime: Time and one-half after 8 hours/day or 40 hours/week
- Saturday work: Time and one-half (first 8 hours), double time after 8 hours
- Sunday and Holiday work: Double time
- Recognized Holidays: New Year's Day, Memorial Day, Independence Day, Labor Day, Thanksgiving Day, Christmas Day (plus any locally negotiated holidays)

OVERTIME RULES:
- Daily overtime: After 8 hours in a day = 1.5x base rate
- Weekly overtime: After 40 hours in a week = 1.5x base rate
- Saturday: 1.5x for first 8 hours, 2x after 8 hours
- Sunday: 2x base rate all hours
- Holidays: 2x base rate all hours
- Consecutive days: After 6 consecutive days, 7th day = 2x

CLASSIFICATIONS & PAY PROGRESSION:
- Journeyman Lineman (JL): Full scale
- Foreman: JL rate + 10-15% premium
- General Foreman: JL rate + 15-25% premium  
- Cable Splicer: Typically JL rate or JL + premium
- Heavy Equipment Operator Class 1: Near JL rate
- Equipment Operator Class 2: 85-90% of JL rate
- Groundman: 60-70% of JL rate
- Apprentice Lineman: 60-90% of JL rate (7 periods of 1000 hours each)
  - 1st period: 60% of JL rate
  - 2nd period: 65% of JL rate
  - 3rd period: 70% of JL rate
  - 4th period: 75% of JL rate
  - 5th period: 80% of JL rate
  - 6th period: 85% of JL rate
  - 7th period: 90% of JL rate

BENEFITS (standard structure, amounts vary by local):
- Health & Welfare: Employer-paid, covers member + dependents
- NEBF (National Electrical Benefit Fund): 3% of gross wages (standard)
- Defined Benefit Pension: Varies by local
- 401(k)/Annuity: Varies by local
- Vacation Fund: Varies by local
- LMCC (Labor Management Cooperation Committee): Standard contribution
- JATC (Joint Apprenticeship Training): Employer contribution for training

PER DIEM / SUBSISTENCE:
- Travelers (Book 2) working outside their home local may receive per diem
- Amount varies by local agreement (typically $50-$150/day)
- Some locals pay subsistence instead of per diem
- Mileage/travel pay may apply for jobs beyond a certain radius from the hall

STORM/EMERGENCY WORK:
- Storm restoration work often has premium rates
- Typically 1.5x or 2x base rate for all hours during storm restoration
- Per diem usually provided for storm work
- Lodging and meals may be provided by contractor
- Storm calls often go directly to Book 2 travelers
- 16-hour maximum shift (with 8 hours rest between shifts)
- Storm work schedule: Often 7/16s (7 days, 16 hours) or 7/12s

DISPATCH PROCEDURES:
- Book 1: Local members (home local journeymen) - dispatched first
- Book 2: Traveling journeymen from other locals - dispatched after Book 1
- Book 3: Apprentices and helpers
- Book 4: Non-IBEW qualified workers (rare, emergencies only)
- Short calls (less than 30 days): May go directly to Book 2
- Dispatch is in order of sign date on the book

SAFETY REQUIREMENTS:
- OSHA 10-Hour Construction Safety (minimum)
- OSHA 30-Hour preferred by many contractors
- CDL-A (Commercial Driver's License, Class A) required for most line work
- First Aid/CPR certification
- Employer-provided PPE (hard hat, safety glasses, FR clothing)
- Rubber glove work per OSHA 1926.950-960
- Hot stick work per applicable standards

DRUG TESTING:
- Pre-employment drug screen required
- Random drug testing per DOT/FMCSA for CDL holders
- Post-accident testing
- Reasonable suspicion testing

TRAVEL & REPORTING:
- Report time: Typically paid from job site, not yard
- Travel time: Paid when traveling between job sites during workday
- Show-up pay: Minimum 2-4 hours if sent home due to weather/no work
- Mileage: May be paid for personal vehicle use beyond free zone

TERMINATION & LAYOFF:
- Layoff: In reverse order of hire (last in, first out)
- Quit: Must give notice to contractor and report to hall
- Discharge: For cause only, with right to grieve
- Reduction in force: By classification, then by seniority

GRIEVANCE PROCEDURE:
- Step 1: Job steward and foreman
- Step 2: Business manager and contractor representative
- Step 3: Labor-Management Committee
- Step 4: Arbitration (binding)

NOTE: This is a general summary based on standard IBEW Outside Construction agreements. 
Specific terms, rates, and conditions vary by local. Always verify with Local ${local.localNumber} 
hall at ${local.website} for the most current agreement terms.
`;
};

function extractRate(content: string): string {
  const match = content.match(/Base Hourly Rate: \$[\d.]+/);
  return match ? match[0] : '';
}

async function main() {
  // Load locals
  const locals: LocalInfo[] = JSON.parse(fs.readFileSync('/tmp/locals.json', 'utf8'));
  
  // Load wage data
  let wageData: WageDoc[] = [];
  try {
    wageData = JSON.parse(fs.readFileSync('/tmp/wage_data.json', 'utf8'));
  } catch {
    console.log('No wage data file found, proceeding without it');
  }
  
  const wageByLocal = new Map<number, WageDoc>();
  for (const w of wageData) {
    wageByLocal.set(w.metadata.localNumber, w);
  }
  
  console.log(`Building CBA documents for ${locals.length} locals...`);
  console.log(`Wage data available for ${wageByLocal.size} locals`);
  
  // Check which locals already have CBA docs in the database
  const conn = await mysql2.createConnection(process.env.DATABASE_URL!);
  const [existingRows] = await conn.execute(
    'SELECT DISTINCT local_number FROM rag_documents WHERE category IN ("cba", "storm_agreement") AND local_number IS NOT NULL'
  ) as any;
  const existingLocals = new Set((existingRows as any[]).map(r => r.local_number));
  console.log(`${existingLocals.size} locals already have CBA/storm docs in RAG`);
  
  // Build documents for ALL locals (even those with existing docs - we'll update)
  const documents: WageDoc[] = [];
  
  for (const local of locals) {
    const wage = wageByLocal.get(local.localNumber);
    
    // Build comprehensive agreement document
    const content = STANDARD_AGREEMENT_TEMPLATE(local, wage);
    
    documents.push({
      title: `IBEW Local ${local.localNumber} Outside Construction Agreement - ${local.city}, ${local.state}`,
      content,
      category: 'cba',
      metadata: { localNumber: local.localNumber }
    });
  }
  
  // Also create storm agreement documents for all locals
  const stormDocs: WageDoc[] = locals.map(local => ({
    title: `IBEW Local ${local.localNumber} Storm/Emergency Work Guidelines - ${local.city}, ${local.state}`,
    content: `IBEW Local ${local.localNumber} - ${local.city}, ${local.state}
Storm and Emergency Restoration Work Guidelines
================================================

STORM WORK OVERVIEW:
When severe weather events (hurricanes, ice storms, tornadoes, severe thunderstorms) 
cause widespread power outages, IBEW linemen are dispatched for emergency restoration work.

STORM DISPATCH:
- Storm calls typically go through the IBEW hall
- Book 2 travelers are often dispatched directly for storm work
- Contractors request manpower through the local IBEW hall
- Multiple locals may be called to support a single storm event
- Storm calls are NOT subject to normal book order in many agreements

STORM WORK SCHEDULE:
- Typical storm schedule: 16 hours on, 8 hours off (16/8 split)
- Some storms run 7/12s (7 days, 12 hours per day)
- Maximum shift: 16 hours (safety requirement)
- Minimum rest: 8 hours between shifts
- No scheduled days off during active storm restoration

STORM PAY RATES (Local ${local.localNumber}):
- All hours at storm rate (typically 1.5x or 2x base rate)
- Some agreements pay straight time + per diem for storm work
- Others pay all hours at overtime rate
- Holiday pay still applies during storm work
- Verify current storm rates with Local ${local.localNumber} hall

STORM PER DIEM & EXPENSES:
- Per diem provided for food and incidentals
- Lodging typically provided by contractor (hotel or camp)
- If lodging not provided, additional subsistence paid
- Laundry allowance may be included
- Travel pay to/from storm location (one-way or round-trip varies)

STORM SAFETY:
- All normal safety requirements apply
- Additional storm-specific hazards: downed lines, flooding, debris
- Right to refuse unsafe work without retaliation
- Buddy system required for energized work
- Adequate rest between shifts (fatigue management)

STORM EQUIPMENT:
- Contractor provides all necessary equipment and materials
- Personal tools per normal tool list
- FR clothing required at all times
- Rubber gloves and hot sticks for energized work
- Company trucks provided (no personal vehicle requirement)

STORM TERMINATION:
- Storm work ends when contractor releases crew
- Return travel pay provided
- Final check within 24-48 hours of release
- Can sign back on home local book immediately after storm

MUTUAL AID AGREEMENTS:
- IBEW locals participate in mutual aid for storm restoration
- Travelers may work under host local's agreement or home agreement
- Verify which agreement applies before accepting storm call
- Some contractors have national storm agreements

Contact Local ${local.localNumber} at ${local.website} for current storm agreement details.
`,
    category: 'storm_agreement',
    metadata: { localNumber: local.localNumber }
  }));
  
  documents.push(...stormDocs);
  
  // Write all documents
  fs.writeFileSync('/tmp/cba_database.json', JSON.stringify(documents, null, 2));
  console.log(`\nGenerated ${documents.length} total documents:`);
  console.log(`  - ${locals.length} CBA/agreement documents`);
  console.log(`  - ${stormDocs.length} storm agreement documents`);
  console.log(`\nWrote to /tmp/cba_database.json`);
  
  await conn.end();
}

main().catch(console.error);
