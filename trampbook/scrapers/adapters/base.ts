/**
 * Board adapter interface — every scraper adapter must implement this.
 *
 * Adapters receive a board catalog entry and return normalized listings.
 * They handle all the HTML parsing, field extraction, and normalization
 * for their specific platform pattern.
 */

import { NormalizedJobListing } from "../../shared/jobListingSchema";
import { FetchResult } from "../utils";

/** A board entry from the catalog (subset of full catalog fields) */
export interface BoardEntry {
  localNumber: number;
  city: string;
  state: string;
  jobBoardUrl: string;
  platform: string;
  siteType: string;
  access: string;
  scrapeMethod: string;
  notes?: string;
}

export interface AdapterName {
  readonly name: string;
}

export interface ScrapeResult {
  /** The board that was scraped */
  board: BoardEntry;
  /** Whether the scrape succeeded */
  success: boolean;
  /** Normalized listings if successful */
  listings: NormalizedJobListing[];
  /** Error message if failed */
  error?: string;
  /** Whether the board requires authentication */
  authWalled: boolean;
  /** Whether the board page was empty / had no listings */
  empty: boolean;
}

export interface BoardAdapter extends AdapterName {
  /** Returns true if this adapter can handle the given board entry */
  canHandle(board: BoardEntry): boolean;

  /**
   * Scrape the board and return normalized listings.
   * Called after canHandle returns true.
   */
  scrape(board: BoardEntry): Promise<ScrapeResult>;
}
