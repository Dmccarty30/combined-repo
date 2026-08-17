/**
 * Catalog reader — loads the board catalog JSON and filters for scrapeable boards.
 */

import * as fs from "fs";
import * as path from "path";
import { BoardEntry } from "./adapters/base";

export interface CatalogMetadata {
  generated: string;
  source: string;
  total_locals_in_db: number;
  locals_with_job_boards: number;
  valid_boards_cataloged: number;
  junk_urls_excluded: number;
}

export interface Catalog {
  metadata: CatalogMetadata;
  boards: BoardEntry[];
}

const CATALOG_PATH = path.resolve(__dirname, "..", "ibew-job-boards-catalog.json");

export function loadCatalog(jsonPath?: string): Catalog {
  const p = jsonPath || CATALOG_PATH;
  const raw = JSON.parse(fs.readFileSync(p, "utf8"));
  return {
    metadata: {
      generated: raw.metadata.generated,
      source: raw.metadata.source,
      total_locals_in_db: raw.metadata.total_locals_in_db,
      locals_with_job_boards: raw.metadata.locals_with_job_boards,
      valid_boards_cataloged: raw.metadata.valid_boards_cataloged,
      junk_urls_excluded: raw.metadata.junk_urls_excluded,
    },
    boards: (raw.board_catalog as any[]).map((b) => ({
      localNumber: b.localNumber,
      city: b.city || "",
      state: b.state || "",
      jobBoardUrl: b.jobBoardUrl,
      platform: b.platform,
      siteType: b.siteType || "",
      access: b.access || "unknown",
      scrapeMethod: b.scrapeMethod || "needs_manual_review",
      notes: b.notes || "",
    })),
  };
}

/** Filter boards by scrape readiness */
export function filterScrapeable(
  catalog: Catalog,
  options?: {
    platform?: string;
    maxBoards?: number;
    skipAuthWalled?: boolean;
    localNumbers?: number[];
  },
): BoardEntry[] {
  let boards = catalog.boards;

  if (options?.platform) {
    const pLower = options.platform.toLowerCase();
    boards = boards.filter((b) => b.platform.toLowerCase().includes(pLower));
  }

  if (options?.skipAuthWalled !== false) {
    boards = boards.filter(
      (b) =>
        b.access !== "members_only" &&
        !b.access.includes("login") &&
        !b.jobBoardUrl.includes("private_view_page"),
    );
  }

  if (options?.localNumbers?.length) {
    boards = boards.filter((b) => options.localNumbers!.includes(b.localNumber));
  }

  if (options?.maxBoards != null) {
    boards = boards.slice(0, options.maxBoards);
  }

  return boards;
}

/**
 * Get platform breakdown for statistics
 */
export function platformBreakdown(catalog: Catalog): Map<string, number> {
  const m = new Map<string, number>();
  for (const b of catalog.boards) {
    const p = b.platform;
    m.set(p, (m.get(p) || 0) + 1);
  }
  return m;
}
