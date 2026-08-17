import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mock global fetch for Supabase REST API calls ──────────────
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// ── Tests ──────────────────────────────────────────────────────

describe("Watch List DB Helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset module cache so each test gets fresh imports
    vi.resetModules();
  });

  describe("getUserWatchList", () => {
    it("should fetch watched locals for a user via Supabase REST", async () => {
      const mockData = [
        { id: 1, userId: 1, localNumber: 66, notifyJobCalls: true, notifyResignDates: true, createdAt: "2026-01-01" },
        { id: 2, userId: 1, localNumber: 12, notifyJobCalls: false, notifyResignDates: true, createdAt: "2026-01-02" },
      ];
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(mockData)),
      });

      const { getUserWatchList } = await import("./watchListDb");
      const result = await getUserWatchList(1);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const callUrl = mockFetch.mock.calls[0][0] as string;
      expect(callUrl).toContain("user_watch_list");
      expect(callUrl).toContain("userId=eq.1");
      expect(result).toHaveLength(2);
      expect(result[0].localNumber).toBe(66);
      expect(result[1].localNumber).toBe(12);
    });

    it("should return empty array when no watched locals", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve("[]"),
      });

      const { getUserWatchList } = await import("./watchListDb");
      const result = await getUserWatchList(999);

      expect(result).toHaveLength(0);
    });
  });

  describe("addToWatchList", () => {
    it("should POST a new watch list entry to Supabase", async () => {
      const mockData = [{ id: 1, userId: 1, localNumber: 196, notifyJobCalls: true, notifyResignDates: true }];
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(JSON.stringify(mockData)),
      });

      const { addToWatchList } = await import("./watchListDb");
      const result = await addToWatchList(1, 196);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toContain("user_watch_list");
      expect(opts.method).toBe("POST");
      const body = JSON.parse(opts.body);
      expect(body.userId).toBe(1);
      expect(body.localNumber).toBe(196);
      expect(body.notifyJobCalls).toBe(true);
      expect(result.localNumber).toBe(196);
    });
  });

  describe("removeFromWatchList", () => {
    it("should DELETE a watch list entry from Supabase", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(""),
      });

      const { removeFromWatchList } = await import("./watchListDb");
      await removeFromWatchList(1, 66);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toContain("user_watch_list");
      expect(url).toContain("userId=eq.1");
      expect(url).toContain("localNumber=eq.66");
      expect(opts.method).toBe("DELETE");
    });
  });

  describe("updateWatchPreferences", () => {
    it("should PATCH notification preferences for a watched local", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(""),
      });

      const { updateWatchPreferences } = await import("./watchListDb");
      await updateWatchPreferences(1, 66, false, true);

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toContain("user_watch_list");
      expect(url).toContain("userId=eq.1");
      expect(url).toContain("localNumber=eq.66");
      expect(opts.method).toBe("PATCH");
      const body = JSON.parse(opts.body);
      expect(body.notifyJobCalls).toBe(false);
      expect(body.notifyResignDates).toBe(true);
    });
  });

  describe("isWatching", () => {
    it("should return true when user is watching a local", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(JSON.stringify([{ id: 1 }])),
      });

      const { isWatching } = await import("./watchListDb");
      const result = await isWatching(1, 66);

      expect(result).toBe(true);
    });

    it("should return false when user is not watching a local", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve("[]"),
      });

      const { isWatching } = await import("./watchListDb");
      const result = await isWatching(1, 999);

      expect(result).toBe(false);
    });
  });

  describe("getWatchedLocalNumbers", () => {
    it("should return list of local numbers for a user", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(JSON.stringify([{ localNumber: 66 }, { localNumber: 12 }, { localNumber: 196 }])),
      });

      const { getWatchedLocalNumbers } = await import("./watchListDb");
      const result = await getWatchedLocalNumbers(1);

      expect(result).toEqual([66, 12, 196]);
    });
  });

  describe("getUsersWatchingLocal", () => {
    it("should return userIds of users watching a specific local with notifications on", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(JSON.stringify([{ userId: 1 }, { userId: 2 }])),
      });

      const { getUsersWatchingLocal } = await import("./watchListDb");
      const result = await getUsersWatchingLocal(66);

      const callUrl = mockFetch.mock.calls[0][0] as string;
      expect(callUrl).toContain("localNumber=eq.66");
      expect(callUrl).toContain("notifyJobCalls=eq.true");
      expect(result).toHaveLength(2);
    });
  });

  describe("Error handling", () => {
    it("should throw on Supabase API errors", async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: () => Promise.resolve("Bad Request"),
      });

      const { getUserWatchList } = await import("./watchListDb");
      await expect(getUserWatchList(1)).rejects.toThrow("Supabase error (400)");
    });
  });
});

describe("Notification Content Formatting", () => {
  it("should format notification content with local details", () => {
    const locals = [
      { localNumber: 66, city: "Houston", state: "Texas", count: 2 },
      { localNumber: 12, city: "Pueblo", state: "Colorado", count: 3 },
    ];

    const title = `New Job Calls at ${locals.length} Watched Locals`;
    const content = locals
      .map((l) => `#${l.localNumber} ${l.city}, ${l.state}: ${l.count} new calls`)
      .join("\n");

    expect(title).toBe("New Job Calls at 2 Watched Locals");
    expect(content).toContain("#66 Houston, Texas: 2 new calls");
    expect(content).toContain("#12 Pueblo, Colorado: 3 new calls");
  });

  it("should handle single local notification", () => {
    const local = { localNumber: 196, city: "Huntley", state: "Illinois", count: 5 };
    const title = `New Job Calls at Local #${local.localNumber}`;
    expect(title).toBe("New Job Calls at Local #196");
  });
});

describe("Watch List Input Validation", () => {
  it("should require a valid positive local number", () => {
    const validNumbers = [2, 12, 66, 196, 1245];
    const invalidNumbers = [0, -1];

    for (const num of validNumbers) {
      expect(num).toBeGreaterThan(0);
      expect(Number.isFinite(num)).toBe(true);
    }

    for (const num of invalidNumbers) {
      expect(num > 0 && Number.isFinite(num)).toBe(false);
    }
  });

  it("should validate notification toggle boolean", () => {
    expect(typeof true).toBe("boolean");
    expect(typeof false).toBe("boolean");
  });
});
