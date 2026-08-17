import { eq, desc, asc, sql, and } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { InsertUser, users, locals, InsertLocal, scrapeResults, InsertScrapeResult, jobPostings, InsertJobPosting, userProfiles, InsertUserProfile, userCredentials, InsertUserCredential, userBookSignings, InsertUserBookSigning, contractors, InsertContractor, onboardingPackages, InsertOnboardingPackage, onboardingForms, InsertOnboardingForm, formTemplates, InsertFormTemplate } from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

// ==================== LOCALS ====================

export async function getAllLocals() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(locals).orderBy(asc(locals.localNumber));
}

export async function getLocalByNumber(localNumber: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(locals).where(eq(locals.localNumber, localNumber)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function upsertLocal(local: InsertLocal): Promise<void> {
  const db = await getDb();
  if (!db) return;
  
  const updateSet: Record<string, unknown> = {};
  const fields = ['city', 'state', 'address', 'email', 'phone', 'website', 'bookSignReq', 'signBook2', 'signResignInfo', 'resignDates', 'jobBoard', 'jobBoardUrl', 'jobLine', 'signBook2Url', 'contactDispatch', 'howToResign', 'policiesProc', 'outsideAgreements', 'lat', 'lng'] as const;
  
  for (const field of fields) {
    if (local[field] !== undefined) {
      updateSet[field] = local[field];
    }
  }
  
  await db.insert(locals).values(local).onDuplicateKeyUpdate({ set: updateSet });
}

export async function bulkUpsertLocals(localsData: InsertLocal[]): Promise<void> {
  for (const local of localsData) {
    await upsertLocal(local);
  }
}

// ==================== SCRAPE RESULTS ====================

export async function createScrapeResult(result: InsertScrapeResult) {
  const db = await getDb();
  if (!db) return;
  await db.insert(scrapeResults).values(result);
}

export async function getLatestScrapeResults(localNumber: number, scrapeType: string) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(scrapeResults)
    .where(sql`${scrapeResults.localNumber} = ${localNumber} AND ${scrapeResults.scrapeType} = ${scrapeType}`)
    .orderBy(desc(scrapeResults.scrapedAt))
    .limit(5);
}

// ==================== JOB POSTINGS ====================

export async function getActiveJobPostings(localNumber?: number) {
  const db = await getDb();
  if (!db) return [];
  if (localNumber) {
    return db.select().from(jobPostings)
      .where(sql`${jobPostings.localNumber} = ${localNumber} AND ${jobPostings.isActive} = true`)
      .orderBy(desc(jobPostings.scrapedAt));
  }
  return db.select().from(jobPostings)
    .where(eq(jobPostings.isActive, true))
    .orderBy(desc(jobPostings.scrapedAt));
}

export async function upsertJobPosting(posting: InsertJobPosting) {
  const db = await getDb();
  if (!db) return;
  await db.insert(jobPostings).values(posting);
}

// ==================== USER PROFILES ====================

export async function getUserProfile(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function upsertUserProfile(profile: InsertUserProfile) {
  const db = await getDb();
  if (!db) return;
  
  const updateSet: Record<string, unknown> = {};
  const fields = [
    'firstName', 'lastName', 'dateOfBirth',
    'phone', 'phoneCarrier', 'email', 'streetAddress', 'city', 'state', 'zipCode',
    'homeLocal', 'cardNumber', 'classification', 'journeymanTicketDate',
    'duesCurrentThrough', 'ssnLast4', 'lastEmployer',
    'cdlClass', 'cdlNumber', 'cdlState', 'cdlExpiration',
    'osha10', 'osha30', 'firstAidCprExpiration',
    'drugTestCurrent', 'drugTestExpiration',
    'dotMedicalCard', 'dotMedicalExpiration',
    'notes'
  ] as const;
  
  for (const field of fields) {
    if ((profile as any)[field] !== undefined) {
      updateSet[field] = (profile as any)[field];
    }
  }

  // If no fields to update, set updatedAt to avoid "No values to set" error
  if (Object.keys(updateSet).length === 0) {
    updateSet.updatedAt = new Date();
  }
  
  await db.insert(userProfiles).values(profile).onDuplicateKeyUpdate({ set: updateSet });
}

// ==================== USER CREDENTIALS ====================

export async function getUserCredentials(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(userCredentials)
    .where(eq(userCredentials.userId, userId))
    .orderBy(desc(userCredentials.createdAt));
}

export async function createUserCredential(credential: InsertUserCredential) {
  const db = await getDb();
  if (!db) return;
  await db.insert(userCredentials).values(credential);
}

export async function deleteUserCredential(id: number, userId: number) {
  const db = await getDb();
  if (!db) return;
  await db.delete(userCredentials).where(
    and(eq(userCredentials.id, id), eq(userCredentials.userId, userId))
  );
}

// ==================== USER BOOK SIGNINGS ====================

export async function getUserBookSignings(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(userBookSignings)
    .where(eq(userBookSignings.userId, userId))
    .orderBy(desc(userBookSignings.signedAt));
}

export async function createBookSigning(signing: InsertUserBookSigning) {
  const db = await getDb();
  if (!db) return;
  await db.insert(userBookSignings).values(signing);
}

export async function updateBookSigningStatus(id: number, userId: number, status: string) {
  const db = await getDb();
  if (!db) return;
  await db.update(userBookSignings)
    .set({ status })
    .where(and(eq(userBookSignings.id, id), eq(userBookSignings.userId, userId)));
}


// ==================== AUTH HELPERS ====================

export async function getUserById(userId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function getAllUsers() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(users).orderBy(desc(users.lastSignedIn));
}

export async function updateUserRole(userId: number, role: "user" | "admin") {
  const db = await getDb();
  if (!db) return;
  await db.update(users).set({ role }).where(eq(users.id, userId));
}

// ==================== CONTRACTOR ONBOARDING ====================

export async function getContractors() {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(contractors).orderBy(asc(contractors.name));
}

export async function getContractorById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(contractors).where(eq(contractors.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function createContractor(data: InsertContractor) {
  const db = await getDb();
  if (!db) return;
  await db.insert(contractors).values(data);
}

export async function updateContractor(id: number, data: Partial<InsertContractor>) {
  const db = await getDb();
  if (!db) return;
  await db.update(contractors).set(data).where(eq(contractors.id, id));
}

export async function getOnboardingPackages(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(onboardingPackages)
    .where(eq(onboardingPackages.userId, userId))
    .orderBy(desc(onboardingPackages.createdAt));
}

export async function getOnboardingPackageById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(onboardingPackages).where(eq(onboardingPackages.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function createOnboardingPackage(data: InsertOnboardingPackage) {
  const db = await getDb();
  if (!db) return;
  await db.insert(onboardingPackages).values(data);
}

export async function updateOnboardingPackage(id: number, data: Partial<InsertOnboardingPackage>) {
  const db = await getDb();
  if (!db) return;
  await db.update(onboardingPackages).set(data).where(eq(onboardingPackages.id, id));
}

export async function getOnboardingForms(packageId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(onboardingForms)
    .where(eq(onboardingForms.packageId, packageId))
    .orderBy(asc(onboardingForms.createdAt));
}

export async function createOnboardingForm(data: InsertOnboardingForm) {
  const db = await getDb();
  if (!db) return;
  await db.insert(onboardingForms).values(data);
}

export async function updateOnboardingForm(id: number, data: Partial<InsertOnboardingForm>) {
  const db = await getDb();
  if (!db) return;
  await db.update(onboardingForms).set(data).where(eq(onboardingForms.id, id));
}

export async function getFormTemplates(category?: string) {
  const db = await getDb();
  if (!db) return [];
  if (category) {
    return db.select().from(formTemplates).where(eq(formTemplates.category, category));
  }
  return db.select().from(formTemplates).orderBy(asc(formTemplates.templateName));
}

export async function getFormTemplateById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(formTemplates).where(eq(formTemplates.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function createFormTemplate(data: InsertFormTemplate) {
  const db = await getDb();
  if (!db) return;
  await db.insert(formTemplates).values(data);
}
