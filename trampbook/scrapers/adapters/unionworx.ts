/**
 * UnionWorx adapter — handles UnionWorx.cloud React SPA pages.
 *
 * UnionWorx is a modern React-based platform. Jobs are rendered client-side,
 * so fetching the HTML directly won't contain job data. This adapter marks
 * UnionWorx boards as needing a headless browser.
 *
 * ~4 boards use this platform.
 *
 * In practice, these would be scraped with Puppeteer/Playwright,
 * but for now we note the limitation and skip.
 */

import { BoardAdapter, BoardEntry, ScrapeResult } from "./base";
import { fetchWithRetry, isAuthWalled } from "../utils";
import * as cheerio from "cheerio";

const ADAPTER_NAME = "unionworx";

export const unionWorxAdapter: BoardAdapter = {
  name: ADAPTER_NAME,

  canHandle(board: BoardEntry): boolean {
    const lower = board.jobBoardUrl.toLowerCase();
    return (
      board.platform === "UnionWorx" ||
      lower.includes("unionworx.cloud")
    );
  },

  async scrape(board: BoardEntry): Promise<ScrapeResult> {
    // Try fetching anyway — some UnionWorx pages might have static content
    const fetchResult = await fetchWithRetry(board.jobBoardUrl);
    if (!fetchResult) {
      return {
        board,
        success: false,
        listings: [],
        error: "UnionWorx requires headless browser (JS-rendered); fetch failed or returned empty",
        authWalled: false,
        empty: true,
      };
    }

    const { html, status } = fetchResult;
    const $ = cheerio.load(html);
    const bodyTxt = $("body").text();

    if (isAuthWalled($, bodyTxt, status)) {
      return {
        board,
        success: false,
        listings: [],
        error: "Authentication required",
        authWalled: true,
        empty: false,
      };
    }

    // Check if the page has actual job content or just an empty SPA shell
    const hasContent =
      bodyTxt.length > 2000 ||
      $("table").length > 0 ||
      $(".job-listing, .job-card, .job-item, [class*='job']").length > 0;

    if (!hasContent) {
      return {
        board,
        success: false,
        listings: [],
        error: "UnionWorx page is JS-rendered SPA — requires headless browser (Playwright/Puppeteer)",
        authWalled: false,
        empty: true,
      };
    }

    // If there IS content, treat as generic (unlikely but handle gracefully)
    return {
      board,
      success: false,
      listings: [],
      error: "UnionWorx page returned static content — needs manual review",
      authWalled: false,
      empty: false,
    };
  },
};
