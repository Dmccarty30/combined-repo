/**
 * Scrape wage data from unionpayscales.com and format for RAG upload
 * This pulls the full wage table for all IBEW lineman locals
 */
import * as cheerio from 'cheerio';

const WAGE_URL = 'https://unionpayscales.com/trades/ibew-linemen/';

interface WageData {
  localNumber: number;
  city: string;
  state: string;
  yearlySalary: string;
  hourlyRate: string;
  totalPackage: string;
  costOfLiving: string;
  adjustedWage: string;
  definedPension: string;
  contributionPension: string;
  annuity401k: string;
  perDiem: string;
  nebf: string;
  vacationPay: string;
  healthWelfare: string;
  dues: string;
  lastUpdated: string;
  wageSheetUrl: string;
}

async function scrapeWageData(): Promise<WageData[]> {
  console.log('Fetching wage data from unionpayscales.com...');
  
  const response = await fetch(WAGE_URL, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    }
  });
  
  if (!response.ok) {
    throw new Error(`Failed to fetch: ${response.status} ${response.statusText}`);
  }
  
  const html = await response.text();
  const $ = cheerio.load(html);
  
  const wageData: WageData[] = [];
  
  // Find the main wage table
  const table = $('table').first();
  const rows = table.find('tbody tr, tr').toArray();
  
  console.log(`Found ${rows.length} rows in wage table`);
  
  for (const row of rows) {
    const cells = $(row).find('td').toArray();
    if (cells.length < 5) continue;
    
    const localText = $(cells[0]).text().trim();
    const localNum = parseInt(localText);
    if (isNaN(localNum) || localNum === 0) continue; // Skip header/average rows
    
    const city = $(cells[1]).text().trim();
    const state = $(cells[2]).text().trim();
    const yearlySalary = $(cells[3]).text().trim();
    const hourlyRate = $(cells[4]).text().trim();
    const totalPackage = cells[5] ? $(cells[5]).text().trim() : '';
    const costOfLiving = cells[6] ? $(cells[6]).text().trim() : '';
    const adjustedWage = cells[7] ? $(cells[7]).text().trim() : '';
    const definedPension = cells[8] ? $(cells[8]).text().trim() : '';
    const contributionPension = cells[9] ? $(cells[9]).text().trim() : '';
    const annuity401k = cells[10] ? $(cells[10]).text().trim() : '';
    const perDiem = cells[11] ? $(cells[11]).text().trim() : '';
    const nebf = cells[12] ? $(cells[12]).text().trim() : '';
    const vacationPay = cells[13] ? $(cells[13]).text().trim() : '';
    const healthWelfare = cells[14] ? $(cells[14]).text().trim() : '';
    const dues = cells[15] ? $(cells[15]).text().trim() : '';
    const lastUpdated = cells[16] ? $(cells[16]).text().trim() : '';
    const wageSheetUrl = cells[17] ? $(cells[17]).find('a').attr('href') || '' : '';
    
    // Skip entries with no data
    if (hourlyRate.includes('No Data') || !hourlyRate || hourlyRate === '-') continue;
    
    wageData.push({
      localNumber: localNum,
      city,
      state,
      yearlySalary,
      hourlyRate,
      totalPackage,
      costOfLiving,
      adjustedWage,
      definedPension,
      contributionPension,
      annuity401k,
      perDiem,
      nebf,
      vacationPay,
      healthWelfare,
      dues,
      lastUpdated,
      wageSheetUrl
    });
  }
  
  // Deduplicate by local number (take most recent entry)
  const deduped = new Map<number, WageData>();
  for (const entry of wageData) {
    const existing = deduped.get(entry.localNumber);
    if (!existing || (entry.lastUpdated && entry.lastUpdated > (existing.lastUpdated || ''))) {
      deduped.set(entry.localNumber, entry);
    }
  }
  
  return Array.from(deduped.values()).sort((a, b) => a.localNumber - b.localNumber);
}

function formatWageDocument(data: WageData): string {
  let doc = `IBEW Local ${data.localNumber} - ${data.city}, ${data.state}\n`;
  doc += `Journeyman Lineman Wage Schedule\n`;
  doc += `================================\n\n`;
  
  if (data.hourlyRate) doc += `Base Hourly Rate: ${data.hourlyRate}\n`;
  if (data.totalPackage) doc += `Total Package: ${data.totalPackage}/hr\n`;
  if (data.yearlySalary) doc += `Annual Salary (40hr weeks): ${data.yearlySalary}\n`;
  if (data.costOfLiving) doc += `Cost of Living (% of national avg): ${data.costOfLiving}\n`;
  if (data.adjustedWage) doc += `Adjusted Base Wage for COL: ${data.adjustedWage}\n\n`;
  
  doc += `Benefits Breakdown:\n`;
  doc += `-------------------\n`;
  if (data.definedPension && data.definedPension !== '-') doc += `Defined Pension: ${data.definedPension}/hr\n`;
  if (data.contributionPension && data.contributionPension !== '-') doc += `Contribution Pension: ${data.contributionPension}/hr\n`;
  if (data.annuity401k && data.annuity401k !== '-') doc += `401K/Annuity: ${data.annuity401k}/hr\n`;
  if (data.perDiem && data.perDiem !== '-') doc += `Per Diem: ${data.perDiem}/day\n`;
  if (data.nebf && data.nebf !== '-') doc += `NEBF: ${data.nebf}\n`;
  if (data.vacationPay && data.vacationPay !== '-') doc += `Vacation Pay: ${data.vacationPay}/hr\n`;
  if (data.healthWelfare && data.healthWelfare !== '-') doc += `Health & Welfare: ${data.healthWelfare}/hr\n`;
  if (data.dues && data.dues !== '-') doc += `Dues: ${data.dues}\n`;
  
  doc += `\nLast Updated: ${data.lastUpdated || 'Unknown'}\n`;
  if (data.wageSheetUrl) doc += `Wage Sheet: ${data.wageSheetUrl}\n`;
  
  return doc;
}

async function main() {
  try {
    const wageData = await scrapeWageData();
    console.log(`\nScraped wage data for ${wageData.length} locals with actual data`);
    
    // Format each as a RAG document
    const documents = wageData.map(data => ({
      title: `IBEW Local ${data.localNumber} Wage Sheet - ${data.city}, ${data.state}`,
      content: formatWageDocument(data),
      category: 'wage_schedule',
      metadata: { localNumber: data.localNumber }
    }));
    
    // Write to JSON file for upload
    const fs = await import('fs');
    fs.writeFileSync('/tmp/wage_data.json', JSON.stringify(documents, null, 2));
    console.log(`\nWrote ${documents.length} wage documents to /tmp/wage_data.json`);
    
    // Print sample
    console.log('\nSample document:');
    console.log(documents[0].content);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

main();
