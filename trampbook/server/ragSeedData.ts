/**
 * RAG Seed Data - Initial IBEW Knowledge Documents
 * 
 * This file contains curated IBEW knowledge that gets loaded into the RAG system
 * on first run. These are structured documents covering:
 * - Gloving vs Hotsticking jurisdictions
 * - CalNev Red Book (safe work practices)
 * - Pacific Northwest agreement details
 * - Storm Agreement (NECA/IBEW National)
 * - Classification & wage structure overview
 * - General tramping/traveling procedures
 */

import { addDocument, DocumentMetadata } from "./ragSystem";
import { getDb } from "./db";
import { sql } from "drizzle-orm";

interface SeedDocument {
  metadata: DocumentMetadata;
  content: string;
}

const SEED_DOCUMENTS: SeedDocument[] = [
  // ─── GLOVING VS HOTSTICKING JURISDICTIONS ────────────────────────────
  {
    metadata: {
      title: "IBEW Gloving vs Hotsticking Jurisdictional Practices Guide",
      category: "safety",
      description: "Comprehensive guide to which IBEW locals are gloving jurisdictions, hotstick-only jurisdictions, and dual-practice jurisdictions",
    },
    content: `# IBEW Gloving vs Hotsticking Jurisdictional Practices

## HOTSTICK-ONLY Jurisdictions

### Pacific Northwest (Washington, Oregon)
- IBEW Local 77 (Seattle, WA) — HOTSTICK ONLY
- IBEW Local 659 (Medford, OR) — HOTSTICK ONLY
- IBEW Local 483 (Tacoma, WA) — HOTSTICK ONLY
- IBEW Local 125 (Portland, OR) — HOTSTICK ONLY

Washington State LAW requires the use of hot sticks rather than rubber gloves. This is codified in state regulation, not just local agreement. The Pacific Northwest is a sticking region primarily because of rain — wet rubber gloves compromise insulation integrity. Hot sticks maintain their dielectric properties in wet conditions.

These four locals (77, 125, 483, 659) share a joint NECA/IBEW Outside Line Construction Agreement. In January 2024, they reached a tentative 5-year agreement with wage increases of 6%, 5%, 5%, 6.5%, and 6.5% each year.

### Arizona
- IBEW Local 769 (Phoenix, AZ) — HOTSTICK ONLY (off the wood)
At the two largest utilities in Arizona (APS and SRP), working out of Local 769, sticking is the only option when working hot off the wood. They do glove up to 15kV from a bucket, no sleeves required.

## GLOVING Jurisdictions

### California/Nevada (CalNev)
- IBEW Local 1245 (Vacaville, CA — Northern California/Nevada) — GLOVING (governed by Red Book)
- IBEW Local 47 (Diamond Bar, CA — Southern California) — GLOVING (governed by Red Book)

The CalNev Red Book (California Safety Manual — Code of Safe Work Practices) governs all outside line construction work in California and Nevada. Gloving is the standard practice. Cal/OSHA Title 8, Section 2941 states: "When working with rubber gloves on primary conductors or equipment energized in excess of 7,500 volts, insulate/isolate procedures shall be used."

PG&E requires IBEW 1245 certification for any rubber gloving or barehanding work performed by contractor employees.

### Southeast United States
Most southeastern locals are gloving jurisdictions. Gloving is dominant in:
- Florida, Georgia, Alabama, Mississippi, Louisiana, Tennessee, Carolinas
- Texas (mixed, but gloving is common)

### Midwest
Most midwestern locals practice gloving for distribution work.

## DUAL-PRACTICE Jurisdictions (Both Gloving and Hotsticking)

The following locals practice BOTH methods depending on the situation:
- IBEW Local 47/1245 (CalNev) — Primarily gloving, but hotsticking for certain transmission work
- IBEW Local 449 (Pocatello, ID) — Dual practice
- IBEW Local 12 (Pueblo, CO) — Dual practice
- IBEW Local 111 (Denver, CO) — Dual practice
- IBEW Local 396 (Las Vegas, NV) — Dual practice

## Key Technical Differences

### Rubber Gloving
- Faster and more efficient for distribution work
- More forgiving — you can get yourself out of a bind easier
- Standard for distribution voltages (up to 15kV typically)
- Requires regular glove testing and inspection
- NOT safe in rain/wet conditions without extreme caution
- Gloves, sleeves, and blankets must be marked with test dates

### Hotsticking
- Inherently safer — you're at the end of a stick, not in direct contact
- Better for rain/wet conditions (sticks maintain dielectric properties)
- Required for transmission work where you can't get an outage and can't barehand
- Requires more training and skill development
- Slower for routine distribution work
- "Trains your brain to think things through more" per experienced NW linemen

### When to Use Which
- Distribution work in dry conditions: GLOVING (faster, more efficient)
- Transmission work without outage: HOTSTICKING (only safe option besides barehanding)
- Wet/rainy conditions: HOTSTICKING (safer)
- Underground work (elbows, switches): SHOTGUN STICK
- Hotline clamps: SHOTGUN STICK (even in gloving jurisdictions)

## Important Safety Notes
- ALWAYS follow your local's agreement and safety rules
- NEVER glove in the rain without proper protocols
- Hot sticks must be inspected before each use
- Rubber gloves must be within test date (typically 6-month intervals)
- When traveling to a different jurisdiction, follow THEIR practices
- A journeyman should be proficient in BOTH methods regardless of home local
`,
  },

  // ─── CALNEV RED BOOK ────────────────────────────────────────────────
  {
    metadata: {
      title: "CalNev Red Book - California Safety Manual Overview",
      category: "safety",
      state: "CA",
      description: "Overview of the IBEW 1245/47 CalNev Red Book (California Safety Manual - Code of Safe Work Practices for Outside Line Construction)",
    },
    content: `# CalNev Red Book — California Safety Manual
## Code of Safe Work Practices for Outside Line Construction

The "Red Book" is the industry standard safety manual for Outside Line Construction in California and Nevada. It is jointly developed by IBEW Locals 1245 and 47 with NECA (National Electrical Contractors Association) through a Labor-Management committee.

## Governing Bodies
- IBEW Local 1245 (Northern California, Nevada)
- IBEW Local 47 (Southern California)
- Western Line Constructors Chapter, NECA
- Cal/OSHA (California Division of Occupational Safety and Health)

## Key Provisions

### General Safety Requirements
- Each employee shall use reasonable care in the performance of their duties
- Act in such a manner as to ensure at all times maximum safety
- Written, understandable safe work practices required for entry into and work in enclosed spaces
- Rescue procedures must be developed and maintained

### Rubber Gloving Rules
- Rubber gloving is the standard practice for energized work in CalNev
- When working with rubber gloves on primary conductors energized in excess of 7,500 volts, insulate/isolate procedures SHALL be used (Cal/OSHA Title 8, Section 2941)
- Gloves, sleeves, and blankets shall be marked to indicate compliance with re-test schedule
- Marked with either the date tested or the date the next test is due
- Visual inspection required before each use

### Voltage Classifications
- Low Voltage: 0-600V
- Primary Distribution: 601V - 34.5kV (rubber gloving allowed with proper PPE)
- Sub-transmission: 34.5kV - 115kV (typically hotstick or barehand)
- Transmission: 115kV+ (barehand or hotstick only)

### Minimum Approach Distances (MAD)
- Must maintain minimum approach distances per Cal/OSHA and OSHA 1926.960
- Distances increase with voltage level
- Additional clearance required in wet conditions

### PG&E Specific Requirements
- PG&E requires IBEW 1245 certification for rubber gloving or barehanding work
- Contractor employees must be certified by IBEW Local 1245 before performing energized work
- This applies to all contractors working on PG&E facilities

## Latest Update
The Red Book was updated in September 2025. The new edition was developed through the Labor-Management committee and sets the current industry standard.

## Outside Line Construction Agreement (2022-2027)
- Agreement between Western Line Constructors Chapter, NECA and IBEW Locals 47 and 1245
- Ratified May 2022 with 86% YES vote
- 5-year term through 2027
- Applies to all outside line construction work in California and Nevada
`,
  },

  // ─── NECA/IBEW NATIONAL STORM AGREEMENT ─────────────────────────────
  {
    metadata: {
      title: "NECA/IBEW National Storm Agreement (2024-2028)",
      category: "cba",
      description: "The National Storm Agreement between NECA and IBEW covering storm restoration work, wages, conditions, and portability",
    },
    content: `# NECA/IBEW National Storm Agreement (2024-2028)
## Collective Bargaining Agreement for Storm Restoration Work

The National Storm Agreement is a CBA between NECA (National Electrical Contractors Association) and the IBEW (International Brotherhood of Electrical Workers) that governs all storm restoration work performed by IBEW members for signatory contractors.

## Key Provisions

### Portability
- Full portability — members can work storm restoration in ANY local's jurisdiction
- No penalties for working outside your home local during storm events
- Your home local benefits (pension, health & welfare) continue to accrue
- NEAP (National Electrical Annuity Plan) contributions apply

### Wage Rates
- Storm work pays at the HIGHER of:
  1. The local agreement rate where the storm work is being performed, OR
  2. The traveler's home local rate
- This ensures no member takes a pay cut for storm work

### NEAP (National Electrical Annuity Plan)
- $10.50/hour contribution to NEAP for all storm hours worked
- This is IN ADDITION to regular pension contributions
- NEAP is a defined contribution plan that travels with you

### Working Conditions
- 16-hour maximum shift (portal to portal)
- 8-hour mandatory rest period between shifts
- Double time (2x) after 8 hours in a single shift
- Double time for all hours worked on Sundays and holidays
- $20 meal allowance every 5 hours worked
- Per diem for lodging when working away from home

### Travel Pay
- Travel time paid at straight time rate
- Mileage reimbursement at IRS rate for personal vehicle use
- Mobilization/demobilization time compensated

### Safety
- All OSHA and local safety requirements apply
- Proper PPE required at all times
- Right to refuse unsafe work without retaliation
- Buddy system required for all energized work
- Tailboard safety meetings before each job

### Storm Roster Sign-Up
- Members sign up for storm rosters through their local union hall
- Contractors pull from rosters when storms are declared
- Priority typically goes to members closest to the storm area
- Some contractors maintain their own pre-qualified lists
- IBEW signatory contractors ONLY — never sign with non-union storm chasers

### Who Can Work Storm
- Journeyman Linemen (JL)
- Journeyman Line Equipment Operators (JO)
- Apprentice Linemen (with proper supervision ratios)
- Groundmen/Grunts
- Cable Splicers (for underground restoration)

### Contractor Obligations
- Must be NECA signatory
- Must carry proper insurance
- Must provide all tools and equipment
- Must maintain safe working conditions
- Must report all hours accurately for benefit contributions
- Must provide meals or meal allowances per schedule

## IBEW Signatory Storm Contractors (Partial List)
- Henkels & McCoy
- Michels Power
- Danella Companies
- Divergent Alliance
- Wilson Construction
- Hot Line Construction
- Intren
- Sturgeon Electric (MYR Group union arm)
- PAR Western Line Builders
- Potelco
- Summit Line Construction
- NPL Construction (Centuri)
- Black & Veatch
- Primoris Electric
- Edison Power Constructors
- Davis H. Elliot Company
- T&D Power Skills
- DJ's Electrical

## NON-UNION Contractors (DO NOT SIGN WITH)
- Pike Electric / Pike Corporation (MYR Group non-union arm) — CONFIRMED OPEN SHOP
- MasTec (parent company is non-union)
- Asplundh (tree trimming, non-signatory for line work)
- Any contractor not listed on your local's signatory employer list

## Double-Breasted Companies
Some parent companies have both union and non-union subsidiaries:
- MYR Group: Sturgeon Electric (UNION) vs Pike Electric (NON-UNION)
- Quanta Services: Has some signatory subs, verify individually
- Only work for the UNION ARM of double-breasted companies
`,
  },

  // ─── PACIFIC NORTHWEST AGREEMENT ────────────────────────────────────
  {
    metadata: {
      title: "Pacific Northwest Outside Line Agreement (Locals 77, 125, 483, 659)",
      category: "cba",
      state: "WA",
      description: "Joint NECA/IBEW agreement covering outside line construction in Washington and Oregon (Locals 77, 125, 483, 659)",
    },
    content: `# Pacific Northwest Outside Line Construction Agreement
## IBEW Locals 77, 125, 483, 659 / NECA

This agreement covers all outside line construction work in Washington State and Oregon, governed jointly by four IBEW locals:
- Local 77 (Seattle, WA) — Covers most of Washington
- Local 125 (Portland, OR) — Covers most of Oregon
- Local 483 (Tacoma, WA) — Covers Tacoma/South Puget Sound area
- Local 659 (Medford, OR) — Covers Southern Oregon

## 2024-2029 Agreement (Tentative January 2024)
- 5-year term
- Annual wage increases: 6%, 5%, 5%, 6.5%, 6.5%
- Ratified by membership

## Key Characteristics
- HOTSTICK ONLY jurisdiction — Washington State law requires hot sticks over rubber gloves
- Rain is a major factor — PNW weather makes rubber gloving impractical/unsafe
- Strong apprenticeship programs through NWJATC (Northwest Joint Apprenticeship Training Committee)
- High demand for qualified linemen due to utility expansion and renewable energy projects

## Work Practices
- All energized work performed with hot sticks
- Shotgun sticks for cutouts, switches, elbows
- Bucket sticks for work from aerial lifts
- No rubber gloving on primary conductors
- Rubber gloves used ONLY for secondary (600V and below) work
- Minimum two qualified journeymen for all energized work

## Dispatch
- All four locals dispatch from their respective halls
- Book 1 (home local members) dispatched first
- Book 2 (travelers from other locals) dispatched when Book 1 is exhausted
- Travelers must have current certifications and be qualified for hotstick work
- If you're from a gloving local, you MUST be proficient in hotsticking before traveling to PNW

## Major Employers in PNW
- Potelco (Quanta subsidiary, signatory)
- PAR Western Line Builders
- Wilson Construction
- Michels Power
- Summit Line Construction
- Robinson Brothers (local contractor)

## Apprenticeship
- 4-year program through NWJATC
- Hotstick training from day one
- Must complete all required hours and classroom
- CDL required
- First aid/CPR certification required
`,
  },

  // ─── IBEW CLASSIFICATIONS & WAGE STRUCTURE ──────────────────────────
  {
    metadata: {
      title: "IBEW Outside Line Classifications and Wage Structure",
      category: "wage_schedule",
      description: "Overview of IBEW outside line construction classifications, wage structure, and benefit packages",
    },
    content: `# IBEW Outside Line Classifications and Wage Structure

## Classifications (Outside Line Construction)

### Journeyman Lineman (JL)
- Highest classification for line work
- Completed 4-year apprenticeship (7,000+ hours OJT + classroom)
- Can perform all phases of line construction and maintenance
- Can work energized lines (hot work)
- Supervises apprentices and lower classifications
- Typical wage range: $45-$75/hour (varies by local agreement)

### Journeyman Line Equipment Operator (JO)
- Operates heavy equipment for line construction
- Digger derricks, cranes, bucket trucks, tensioners, pullers
- Completed equipment operator apprenticeship
- Cannot perform hot work on conductors
- Typical wage range: $40-$65/hour

### Apprentice Lineman
- In 4-year training program
- Year 1: 60% of JL rate
- Year 2: 65% of JL rate
- Year 3: 70% of JL rate
- Year 4: 80% of JL rate
- Must work under direct supervision of JL
- Supervision ratios: typically 1 JL per 1 apprentice (varies by local)

### Groundman / Grunt
- Entry-level classification
- Assists linemen from the ground
- Handles materials, drives trucks, sets up work areas
- No pole climbing or energized work
- Typical wage range: $25-$40/hour
- Often a stepping stone to apprenticeship

### Cable Splicer
- Specializes in underground cable work
- Splices, terminates, and tests underground cables
- Works in manholes, vaults, and trenches
- Separate classification from overhead lineman
- Typical wage range: $45-$70/hour

### Foreman
- Journeyman Lineman who supervises a crew
- Additional pay (typically 10-15% above JL rate)
- Responsible for crew safety, productivity, and paperwork
- General Foreman supervises multiple crews (additional premium)

## Wage Package Components

Every IBEW outside line agreement includes these components:

### Base Wage (Taxable)
- The hourly rate for the classification
- Varies significantly by local (cost of living adjustments)
- Highest rates: California, New York, Alaska, Hawaii
- Lowest rates: Rural southern and midwestern locals

### Health & Welfare (H&W)
- Employer-paid health insurance contribution
- Typically $8-$15/hour
- Covers medical, dental, vision for member and family
- Portable — follows you when you travel

### Pension
- Defined benefit pension contribution
- Typically $8-$15/hour
- Vests after 5 years of credited service
- Calculated based on years of service × benefit multiplier

### NEAP (National Electrical Annuity Plan)
- Defined contribution (like a 401k)
- $10.50/hour for storm work
- Regular rate varies by agreement
- Fully portable — your account follows you everywhere
- Self-directed investment options

### Vacation/Holiday Fund
- Paid into a fund, distributed annually or upon request
- Typically $3-$6/hour
- Covers paid holidays and vacation time

### LMCC (Labor-Management Cooperation Committee)
- Small contribution for industry development
- Typically $0.25-$1.00/hour

### JATC (Joint Apprenticeship Training Committee)
- Funds apprenticeship training programs
- Typically $0.50-$2.00/hour

## Total Package Example (Approximate)
For a Journeyman Lineman in a mid-range local:
- Base wage: $55.00/hour
- H&W: $12.00/hour
- Pension: $11.00/hour
- NEAP: $5.00/hour
- Vacation: $4.50/hour
- LMCC: $0.50/hour
- JATC: $1.00/hour
- TOTAL PACKAGE: $89.00/hour

## Overtime Rules
- Over 8 hours/day: 1.5x (time and a half)
- Over 10 hours/day (some agreements): 2x (double time)
- Saturdays: 1.5x (some agreements start at 2x after 8)
- Sundays: 2x (double time)
- Holidays: 2x (double time) + holiday pay

## Per Diem / Subsistence
- Paid when working away from home local (typically 50+ miles)
- Tax-free if under IRS limits
- Covers lodging and meals
- Rate varies by local agreement ($75-$150+/day)
- Some agreements provide actual lodging instead of per diem
`,
  },

  // ─── TRAMPING / TRAVELING PROCEDURES ────────────────────────────────
  {
    metadata: {
      title: "IBEW Tramping and Traveling Procedures Guide",
      category: "procedure",
      description: "How to travel between IBEW locals, sign books, and work as a traveler (Book 2)",
    },
    content: `# IBEW Tramping and Traveling Procedures

## What is Tramping?
"Tramping" is the IBEW tradition of traveling between local union jurisdictions to find work. A "tramp" is a journeyman who travels to where the work is, rather than staying in their home local. This is one of the greatest benefits of IBEW membership — the ability to work anywhere in the country under union conditions.

## The Book System

### Book 1 (Home Local Members)
- Members whose home local is the dispatching local
- First priority for all job calls
- Must maintain dues and good standing
- Re-sign requirements vary by local (every 30, 60, or 90 days typically)

### Book 2 (Travelers)
- Members from OTHER locals who have signed the out-of-work book
- Dispatched AFTER Book 1 is exhausted
- Must present valid IBEW card and clearance
- Must sign the book in person at most locals (some allow phone/online)
- Re-sign requirements: typically every 30 days (varies by local)

### Book 3 (Some Locals)
- Used for members who have been on Book 2 for extended periods
- Or for members from non-construction locals
- Lowest dispatch priority

### Book 4 (Some Locals)
- Non-IBEW qualified workers (rare, used in extreme manpower shortages)
- Requires special approval from local leadership

## How to Sign a Book

### Step 1: Get a Clearance Card
- Contact your HOME local
- Request a "traveling card" or "clearance"
- This proves you're in good standing and clear to work elsewhere
- Some locals issue these digitally now

### Step 2: Contact the Target Local
- Call the dispatch office
- Ask about current work availability and Book 2 activity
- Ask about sign-up requirements (in-person vs phone vs online)
- Ask about re-sign dates and procedures

### Step 3: Sign the Book
- Present your IBEW card and clearance
- Provide: Name, card number, home local, classification, certifications
- Some locals require in-person signing
- Some allow phone signing (call during business hours)
- Some have online forms (Working Systems, UnionActive platforms)

### Step 4: Wait for Dispatch
- You'll be called in order of sign date (FIFO — first in, first out)
- Keep your phone on and answer calls from the hall
- If you miss a call, you may lose your place (policies vary)
- Some locals allow you to "pass" a call without losing your spot (limited passes)

## Re-Sign Requirements
- CRITICAL: If you don't re-sign by the deadline, you're DROPPED from the book
- Most locals: re-sign every 30 days
- Some locals: every 2 weeks or every 60 days
- Methods: in-person, phone call, online (varies by local)
- The 9th and 15th of each month are common re-sign dates
- Set reminders — missing a re-sign means starting over at the bottom

## Tips for Travelers
1. Always call ahead before driving to a new local
2. Ask about current Book 2 activity level (how many ahead of you)
3. Ask about average dispatch time
4. Keep all certifications current (CDL, First Aid, OSHA 10/30)
5. Have your clearance ready before you arrive
6. Be professional — you represent your home local
7. Follow the host local's work practices (if they stick, you stick)
8. Keep receipts for per diem and travel expenses (tax deductions)
9. Sign multiple books simultaneously to increase your chances
10. Network with other travelers — they know where the work is

## Common Certifications Needed
- Valid IBEW Journeyman card
- CDL Class A (most locals require this)
- First Aid/CPR (current)
- OSHA 10 (minimum) or OSHA 30 (preferred)
- Operator certifications (crane, digger, etc.) if applicable
- State-specific licenses (some states require electrical licenses)
- Hotstick certification (if traveling to PNW)
- Rubber glove certification (if traveling to CalNev)

## Financial Considerations
- Per diem is typically tax-free (under IRS guidelines)
- Keep a travel log for tax purposes
- Maintain your home local dues even while traveling
- Health insurance follows you (portable benefits)
- Pension credits accrue regardless of which local you work in
- NEAP contributions are fully portable
`,
  },
];

/**
 * Seed the RAG system with initial IBEW knowledge documents
 * Only runs if the documents don't already exist
 */
export async function seedRAGDocuments(): Promise<void> {
  const db = await getDb();
  if (!db) {
    console.warn('[RAG Seed] Database not available, skipping seed');
    return;
  }
  // Check if we already have seed documents
  const [existing] = await db.execute(sql`SELECT COUNT(*) as count FROM rag_documents`) as any;
  
  if (existing[0]?.count > 0) {
    console.log(`[RAG Seed] ${existing[0].count} documents already exist, skipping seed`);
    return;
  }

  console.log(`[RAG Seed] Loading ${SEED_DOCUMENTS.length} initial IBEW knowledge documents...`);
  
  for (const doc of SEED_DOCUMENTS) {
    try {
      const id = await addDocument(doc.metadata, doc.content);
      console.log(`[RAG Seed] ✓ Added: "${doc.metadata.title}" (ID: ${id})`);
    } catch (error) {
      console.error(`[RAG Seed] ✗ Failed: "${doc.metadata.title}"`, error);
    }
  }
  
  console.log(`[RAG Seed] Seeding complete`);
}
