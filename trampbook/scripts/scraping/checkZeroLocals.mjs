/**
 * Quick check of zero-result locals to see if they actually have job data
 * by visiting their pages and looking for job-related content patterns.
 */
import * as cheerio from 'cheerio';

const TIMEOUT = 15000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36';

async function checkLocal(localNum, url) {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT);
    const resp = await fetch(url, { headers: { 'User-Agent': UA }, signal: controller.signal, redirect: 'follow' });
    clearTimeout(timeout);
    if (resp.status !== 200) return { localNum, url, status: resp.status, hasJobs: false, note: `HTTP ${resp.status}` };
    
    const html = await resp.text();
    const $ = cheerio.load(html);
    const text = $.text().toLowerCase();
    
    // Check for login walls
    if (text.includes('log in to') || text.includes('sign in') || text.includes('member login') || text.includes('password')) {
      if ($('input[type="password"]').length > 0) {
        return { localNum, url, status: 200, hasJobs: false, note: 'LOGIN REQUIRED' };
      }
    }
    
    // Look for job-related keywords that suggest active calls
    const jobPatterns = [
      /(\d+)\s*(journeyman|jw|jl|lineman|wireman|operator|groundman|apprentice)/i,
      /contractor.*?:/i,
      /per\s*diem/i,
      /\d+\/\d+s/,  // schedule like 5/10s
      /\$\d+/,  // dollar amounts
      /open\s*(call|job|position)/i,
      /dispatch/i,
    ];
    
    let matchCount = 0;
    const matches = [];
    for (const pat of jobPatterns) {
      const m = text.match(pat);
      if (m) { matchCount++; matches.push(m[0].substring(0, 40)); }
    }
    
    const hasJobs = matchCount >= 2;
    return { localNum, url, status: 200, hasJobs, matchCount, matches: matches.slice(0, 3), note: hasJobs ? 'HAS JOB DATA - NEEDS FIX' : 'No active calls detected' };
  } catch (err) {
    return { localNum, url, status: 0, hasJobs: false, note: `ERROR: ${err.message}` };
  }
}

// Locals that returned 0 calls but might have data (excluding login-required and homepages)
const localsToCheck = [
  [12, 'https://ibew12.org/wordpress/?page_id=121'],
  [17, 'https://www.ibewlocal17.org/?zone=/unionactive/view_article.cfm&HomeID=848083'],
  [42, 'https://www.ibewlocal42.com/index.cfm?zone=/unionactive/view_page.cfm&page=Officers2FStaff'],
  [44, 'http://www.ibew44.org/?zone=/unionactive/view_page.cfm&page=Employment20Opportunities'],
  [47, 'https://ibew47.org/job-hotline'],
  [55, 'http://ibew55.org/out-of-work-book/'],
  [57, 'https://www.ibew57.com/index.cfm?zone=/unionactive/jobcalls_view.cfm'],
  [70, 'https://www.ibew70.us/index.cfm?zone=/unionactive/view_page.cfm&page=JOB20BOARD'],
  [111, 'https://www.ibew111.org/index.cfm?zone=/unionactive/view_article.cfm&HomeID=482827&page=Dispatch'],
  [125, 'https://www.ibew125.com/index.cfm?zone=/unionactive/view_article.cfm&HomeID=710029&page=Dispatch'],
  [141, 'https://www.ibew141.org/opencallouts/'],
  [146, 'https://ibew146.com/jobcalls/'],
  [175, 'https://ibew175.unionworx.cloud/'],
  [194, 'http://www.ibew194.org/?zone=/unionactive/view_page.cfm&page=Dispatch20and20Jobline'],
  [196, 'https://www.ibew196.com/?zone=/unionactive/view_article.cfm&HomeID=907698&page=Job20Board'],
  [197, 'https://www.ibew197.org/posted_job_calls/'],
  [238, 'http://www.ibew238.org/?zone=/unionactive/view_page.cfm&page=Local2023820Jobs20board'],
  [245, 'https://www.ibew245.com/?zone=/unionactive/view_page.cfm&page=Job20Board'],
  [270, 'https://www.ibewlocal270.org/jobs'],
  [278, 'https://www.ibew278.com/dispatch.aspx?zone=dispatch&pID=7475'],
  [291, 'https://www.ibew291.org/?zone=/unionactive/view_page.cfm&page=Job20Postings'],
  [295, 'https://ibew295.unionworx.cloud/job-calls'],
  [307, 'https://www.ibew307.org/job-calls'],
  [322, 'https://www.ibew322.org/?zone=/unionactive/jobcalls_view.cfm'],
  [342, 'http://ibew342.org/?zone=/unionactive/view_page.cfm&page=Jobs20Board'],
  [379, 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRnEYhaycHiRPLVDj_o61bwLUp_BcdpXT0Z6A8lX78KUkZqyN6Y_GW3djUDUpZKYUjnXj5KNyUg43X8/pubhtml'],
  [426, 'https://www.ibew426jobcalls.com/job-calls'],
  [449, 'http://www.ibewlocal449.org/?zone=/unionactive/view_page.cfm&page=Jobs'],
  [495, 'https://www.ibew495.org/jobs-board'],
  [553, 'https://ibew553.unionworx.cloud/job-calls'],
  [558, 'https://ibew558.org/job-line'],
  [583, 'https://www.ibew583.com/jobline/'],
  [659, 'https://www.ibew659.org/?zone=/unionactive/view_page.cfm&page=Dispatch'],
  [676, 'https://ibewlocal676.com/job-calls'],
  [700, 'https://www.ibew700.com/job-board'],
  [769, 'https://www.ibew769.com/openjobs/'],
  [917, 'https://www.ibew917.net/AvailableJobs/'],
  [1250, 'http://www.ibewlocal1250.org/?zone=/unionactive/view_page.cfm&page=Job20Calls'],
  [1316, 'https://ibew1316.org/dispatch'],
  [1426, 'https://www.ibew1426.org/index.cfm?zone=/unionactive/view_page.cfm&page=Job20Calls'],
  [1516, 'https://ibew1516.unionworx.cloud/job-calls'],
  [1579, 'https://ibew1579.org/call-outs'],
  [1701, 'https://ibew1701.org/job-calls/'],
];

console.log(`Checking ${localsToCheck.length} locals for hidden job data...`);
console.log('='.repeat(80));

for (const [num, url] of localsToCheck) {
  const result = await checkLocal(num, url);
  const icon = result.hasJobs ? '🔴 FIX NEEDED' : (result.note.includes('LOGIN') ? '🔒' : '✓');
  console.log(`${icon} Local #${num}: ${result.note}${result.matches ? ' [' + result.matches.join(', ') + ']' : ''}`);
}
