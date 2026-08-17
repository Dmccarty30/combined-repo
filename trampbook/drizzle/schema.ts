import { int, mysqlEnum, mysqlTable, text, timestamp, varchar, boolean, json } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * IBEW Local Union Hall data.
 * Stores all information about each local including contact info,
 * book signing procedures, job board URLs, and resign dates.
 */
export const locals = mysqlTable("locals", {
  id: int("id").autoincrement().primaryKey(),
  localNumber: int("localNumber").notNull().unique(),
  city: varchar("city", { length: 255 }).notNull().default(""),
  state: varchar("state", { length: 255 }).notNull().default(""),
  address: text("address"),
  email: text("email"),
  phone: text("phone"),
  website: text("website"),
  bookSignReq: text("bookSignReq"),
  signBook2: text("signBook2"),
  signResignInfo: text("signResignInfo"),
  resignDates: text("resignDates"),
  jobBoard: text("jobBoard"),
  jobBoardUrl: text("jobBoardUrl"),
  jobLine: text("jobLine"),
  // Signing URLs extracted from signBook2 / signResignInfo
  signBook2Url: text("signBook2Url"),
  // New fields from Excel update
  contactDispatch: text("contactDispatch"),
  howToResign: text("howToResign"),
  policiesProc: text("policiesProc"),
  outsideAgreements: text("outsideAgreements"),
  // Latitude/longitude for map
  lat: text("lat"),
  lng: text("lng"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Local = typeof locals.$inferSelect;
export type InsertLocal = typeof locals.$inferInsert;

/**
 * Scrape results for job boards and other scraped data.
 * Each row represents one scrape attempt for a given local.
 */
export const scrapeResults = mysqlTable("scrape_results", {
  id: int("id").autoincrement().primaryKey(),
  localNumber: int("localNumber").notNull(),
  scrapeType: varchar("scrapeType", { length: 64 }).notNull(), // 'job_board', 'book_status', 'website_info'
  status: varchar("status", { length: 32 }).notNull().default("pending"), // 'pending', 'success', 'error'
  url: text("url"),
  rawHtml: text("rawHtml"),
  parsedData: json("parsedData"),
  errorMessage: text("errorMessage"),
  scrapedAt: timestamp("scrapedAt").defaultNow().notNull(),
});

export type ScrapeResult = typeof scrapeResults.$inferSelect;
export type InsertScrapeResult = typeof scrapeResults.$inferInsert;

/**
 * Job postings extracted from scraping job boards.
 */
export const jobPostings = mysqlTable("job_postings", {
  id: int("id").autoincrement().primaryKey(),
  localNumber: int("localNumber").notNull(),
  title: text("title"),
  description: text("description"),
  datePosted: text("datePosted"),
  classification: varchar("classification", { length: 128 }),
  contractor: varchar("contractor", { length: 255 }),
  duration: varchar("duration", { length: 128 }),
  wage: varchar("wage", { length: 128 }),
  numCalls: int("numCalls"),
  location: text("location"),
  sourceUrl: text("sourceUrl"),
  isActive: boolean("isActive").default(true).notNull(),
  scrapedAt: timestamp("scrapedAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type JobPosting = typeof jobPostings.$inferSelect;
export type InsertJobPosting = typeof jobPostings.$inferInsert;

/**
 * User profile for IBEW lineman — stores personal info used to
 * pre-fill Book 2 signing forms across multiple union halls.
 */
export const userProfiles = mysqlTable("user_profiles", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(), // FK to users.id
  // Personal Information
  firstName: varchar("firstName", { length: 128 }),
  lastName: varchar("lastName", { length: 128 }),
  dateOfBirth: varchar("dateOfBirth", { length: 16 }), // MM/DD/YYYY — some locals require DOB
  // Contact
  phone: varchar("phone", { length: 32 }),
  phoneCarrier: varchar("phoneCarrier", { length: 32 }), // e.g., "att", "tmobile", "verizon" — used for email-to-SMS gateway
  email: varchar("email", { length: 320 }),
  // Address
  streetAddress: text("streetAddress"),
  city: varchar("city", { length: 128 }),
  state: varchar("state", { length: 64 }),
  zipCode: varchar("zipCode", { length: 16 }),
  // IBEW Membership
  homeLocal: int("homeLocal"),
  cardNumber: varchar("cardNumber", { length: 64 }),
  classification: varchar("classification", { length: 128 }), // Journeyman Lineman, Operator, etc.
  journeymanTicketDate: varchar("journeymanTicketDate", { length: 32 }), // When you turned out
  duesCurrentThrough: varchar("duesCurrentThrough", { length: 32 }),
  ssnLast4: varchar("ssnLast4", { length: 4 }), // Only needed for a few locals (e.g. Local 57)
  lastEmployer: varchar("lastEmployer", { length: 256 }), // For term slip reference
  // CDL Info
  cdlClass: varchar("cdlClass", { length: 8 }), // A, B, or "None"
  cdlNumber: varchar("cdlNumber", { length: 64 }),
  cdlState: varchar("cdlState", { length: 32 }),
  cdlExpiration: varchar("cdlExpiration", { length: 32 }),
  // Certifications
  osha10: boolean("osha10").default(false),
  osha20: boolean("osha20").default(false),
  osha30: boolean("osha30").default(false),
  craneCert: boolean("craneCert").default(false),
  firstAidCprExpiration: varchar("firstAidCprExpiration", { length: 32 }),
  dotMedicalCard: boolean("dotMedicalCard").default(false),
  dotMedicalExpiration: varchar("dotMedicalExpiration", { length: 32 }),
  // Additional
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type UserProfile = typeof userProfiles.$inferSelect;
export type InsertUserProfile = typeof userProfiles.$inferInsert;

/**
 * Uploaded credential documents (journeyman card, CPR cert, CDL, dues receipt, etc.)
 * File bytes stored in S3; metadata + URL stored here.
 */
export const userCredentials = mysqlTable("user_credentials", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  credentialType: varchar("credentialType", { length: 64 }).notNull(), // 'journeyman_card', 'first_aid_cpr', 'cdl', 'medical_card', 'dues_receipt', 'osha_card', 'crane_cert', 'loi', 'other'
  label: varchar("label", { length: 255 }),
  credentialNumber: varchar("credentialNumber", { length: 128 }), // license #, cert #, etc.
  fileUrl: text("fileUrl").notNull(), // S3 URL
  fileKey: text("fileKey").notNull(), // S3 key
  mimeType: varchar("mimeType", { length: 128 }),
  fileSize: int("fileSize"),
  expirationDate: varchar("expirationDate", { length: 32 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type UserCredential = typeof userCredentials.$inferSelect;
export type InsertUserCredential = typeof userCredentials.$inferInsert;

/**
 * LOI (Letter of Introduction) requests.
 * Tracks LOI requests from home local to target local.
 */
export const loiRequests = mysqlTable("loi_requests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  targetLocalNumber: int("targetLocalNumber").notNull(),
  homeLocalNumber: int("homeLocalNumber").notNull(),
  status: varchar("status", { length: 32 }).notNull().default("pending"), // 'pending', 'sent', 'received', 'expired'
  method: varchar("method", { length: 32 }).notNull().default("email"), // 'email', 'fax', 'self_carry'
  selfCarried: int("selfCarried").notNull().default(0), // 1 = user has their own copy
  loiFileUrl: text("loiFileUrl"), // S3 URL if self-carried
  loiFileKey: text("loiFileKey"), // S3 key if self-carried
  expirationDate: varchar("expirationDate", { length: 32 }),
  emailSentTo: varchar("emailSentTo", { length: 320 }),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type LoiRequest = typeof loiRequests.$inferSelect;
export type InsertLoiRequest = typeof loiRequests.$inferInsert;

/**
 * Sign Book submissions.
 * Tracks when a user submits credentials to sign books at a local.
 */
export const signBookSubmissions = mysqlTable("sign_book_submissions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  localNumber: int("localNumber").notNull(),
  bookType: varchar("bookType", { length: 16 }).notNull().default("book2"),
  method: varchar("method", { length: 32 }).notNull().default("email"), // 'email', 'online', 'in_person'
  status: varchar("status", { length: 32 }).notNull().default("pending"), // 'pending', 'submitted', 'confirmed', 'rejected'
  submittedData: text("submittedData"), // JSON of what was sent
  credentialIds: text("credentialIds"), // JSON array of credential IDs included
  loiRequestId: int("loiRequestId"),
  emailSentTo: varchar("emailSentTo", { length: 320 }),
  formUrl: text("formUrl"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type SignBookSubmission = typeof signBookSubmissions.$inferSelect;
export type InsertSignBookSubmission = typeof signBookSubmissions.$inferInsert;

/**
 * Tracks which locals a user has signed Book 2 at,
 * including sign date and next resign date.
 */
export const userBookSignings = mysqlTable("user_book_signings", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  localNumber: int("localNumber").notNull(),
  bookType: varchar("bookType", { length: 16 }).notNull().default("book2"), // 'book1', 'book2', 'book3'
  signedAt: timestamp("signedAt").defaultNow().notNull(),
  resignBy: timestamp("resignBy"),
  status: varchar("status", { length: 32 }).notNull().default("active"), // 'active', 'expired', 'removed'
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type UserBookSigning = typeof userBookSignings.$inferSelect;
export type InsertUserBookSigning = typeof userBookSignings.$inferInsert;

/**
 * User watch list — tracks which locals a user wants to monitor
 * for new job calls, resign date reminders, and other updates.
 */
export const userWatchList = mysqlTable("user_watch_list", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  localNumber: int("localNumber").notNull(),
  notifyJobCalls: boolean("notifyJobCalls").default(true).notNull(),
  notifyResignDates: boolean("notifyResignDates").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type UserWatchItem = typeof userWatchList.$inferSelect;
export type InsertUserWatchItem = typeof userWatchList.$inferInsert;


/**
 * Conversations table — stores AI chat sessions with history.
 */
export const conversations = mysqlTable("conversations", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId"),
  title: varchar("title", { length: 255 }).default("New Chat").notNull(),
  model: varchar("model", { length: 128 }).default("llama3.2:3b"),
  systemPrompt: text("systemPrompt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Conversation = typeof conversations.$inferSelect;
export type InsertConversation = typeof conversations.$inferInsert;

/**
 * Messages table — stores individual messages in a conversation.
 */
export const messages = mysqlTable("messages", {
  id: int("id").autoincrement().primaryKey(),
  conversationId: int("conversationId").notNull(),
  role: mysqlEnum("role", ["system", "user", "assistant"]).notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ChatMessage = typeof messages.$inferSelect;
export type InsertChatMessage = typeof messages.$inferInsert;

/**
 * API Keys table — bearer tokens for programmatic access to SLIM.
 * Allows external tools/agents to interact with the AI backend.
 */
export const apiKeys = mysqlTable("apiKeys", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  keyHash: varchar("keyHash", { length: 128 }).notNull().unique(),
  keyPrefix: varchar("keyPrefix", { length: 16 }).notNull(),
  lastUsedAt: timestamp("lastUsedAt"),
  expiresAt: timestamp("expiresAt"),
  revoked: int("revoked").default(0).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type ApiKey = typeof apiKeys.$inferSelect;
export type InsertApiKey = typeof apiKeys.$inferInsert;

/**
 * In-app notifications for users (job calls, resign reminders, storm alerts, etc.)
 */
export const notifications = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  type: varchar("type", { length: 64 }).notNull().default("general"),
  title: varchar("title", { length: 500 }).notNull(),
  message: text("message"),
  data: json("data"),
  isRead: boolean("isRead").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type Notification = typeof notifications.$inferSelect;
export type InsertNotification = typeof notifications.$inferInsert;

/**
 * Web Push subscriptions for browser push notifications.
 */
export const pushSubscriptions = mysqlTable("push_subscriptions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  endpoint: text("endpoint").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: varchar("auth", { length: 255 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PushSubscription = typeof pushSubscriptions.$inferSelect;
export type InsertPushSubscription = typeof pushSubscriptions.$inferInsert;

// ==================== CONTRACTOR ONBOARDING ====================

/**
 * Contractors — companies that hire IBEW members.
 * Stores contractor info for onboarding automation.
 */
export const contractors = mysqlTable("contractors", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 256 }).notNull(),
  shortName: varchar("shortName", { length: 64 }), // e.g. "SEC" for Service Electric
  contactName: varchar("contactName", { length: 256 }), // e.g. "Brittany Romero"
  contactEmail: varchar("contactEmail", { length: 320 }),
  contactPhone: varchar("contactPhone", { length: 32 }),
  address: text("address"),
  city: varchar("city", { length: 128 }),
  state: varchar("state", { length: 64 }),
  zipCode: varchar("zipCode", { length: 16 }),
  website: varchar("website", { length: 512 }),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type Contractor = typeof contractors.$inferSelect;
export type InsertContractor = typeof contractors.$inferInsert;

/**
 * Onboarding packages — tracks each hire/onboarding event.
 * One per contractor engagement (you can work for the same contractor multiple times).
 */
export const onboardingPackages = mysqlTable("onboarding_packages", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  contractorId: int("contractorId").notNull(),
  // Job details
  jobTitle: varchar("jobTitle", { length: 256 }),
  jobLocation: text("jobLocation"),
  dispatchLocal: int("dispatchLocal"),
  // Orientation
  orientationDate: varchar("orientationDate", { length: 32 }),
  orientationTime: varchar("orientationTime", { length: 32 }),
  orientationLocation: text("orientationLocation"),
  // Deadlines
  paperworkDeadline: varchar("paperworkDeadline", { length: 32 }),
  drugTestDeadline: varchar("drugTestDeadline", { length: 32 }),
  // Status tracking
  status: varchar("status", { length: 32 }).notNull().default("pending"),
  // Checklist items (JSON array of {item, required, completed})
  checklist: text("checklist"),
  // What to bring (JSON array of strings)
  whatToBring: text("whatToBring"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type OnboardingPackage = typeof onboardingPackages.$inferSelect;
export type InsertOnboardingPackage = typeof onboardingPackages.$inferInsert;

/**
 * Onboarding forms — individual forms within an onboarding package.
 * Tracks each DocuSign/Adobe form, its fields, and completion status.
 */
export const onboardingForms = mysqlTable("onboarding_forms", {
  id: int("id").autoincrement().primaryKey(),
  packageId: int("packageId").notNull(),
  userId: int("userId").notNull(),
  formName: varchar("formName", { length: 256 }).notNull(),
  formType: varchar("formType", { length: 64 }).notNull().default("docusign"),
  formNumber: varchar("formNumber", { length: 64 }),
  partLabel: varchar("partLabel", { length: 32 }),
  status: varchar("status", { length: 32 }).notNull().default("pending"),
  isOptional: boolean("isOptional").default(false),
  fieldMapping: text("fieldMapping"),
  externalUrl: text("externalUrl"),
  envelopeId: varchar("envelopeId", { length: 128 }),
  completedAt: timestamp("completedAt"),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type OnboardingForm = typeof onboardingForms.$inferSelect;
export type InsertOnboardingForm = typeof onboardingForms.$inferInsert;

/**
 * Form templates — reusable templates for common IBEW forms.
 * Built from observed patterns across contractors.
 */
export const formTemplates = mysqlTable("form_templates", {
  id: int("id").autoincrement().primaryKey(),
  templateName: varchar("templateName", { length: 256 }).notNull(),
  formNumber: varchar("formNumber", { length: 64 }),
  category: varchar("category", { length: 64 }).notNull().default("general"),
  fields: text("fields").notNull(),
  autoFillMapping: text("autoFillMapping"),
  isOptional: boolean("isOptional").default(false),
  usageCount: int("usageCount").default(0),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type FormTemplate = typeof formTemplates.$inferSelect;
export type InsertFormTemplate = typeof formTemplates.$inferInsert;


// ============================================================================
// JOB CALL AUTOMATION — Preferences, Auto-Apply, Accept/Decline
// ============================================================================

/**
 * Job call preferences — user-defined filters for what calls they want.
 * Used by the auto-apply engine and smart notification filtering.
 */
export const jobCallPreferences = mysqlTable("job_call_preferences", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  // Classification filters (comma-separated)
  classifications: text("classifications"), // e.g. "Journeyman Lineman,Operator,Cable Splicer"
  // Wage filters
  minWage: int("minWage"), // minimum hourly wage (dollars)
  preferredWage: int("preferredWage"), // preferred wage — calls at or above get priority
  // Schedule filters
  preferredSchedules: text("preferredSchedules"), // e.g. "4/10,5/10,5/8"
  excludeSchedules: text("excludeSchedules"), // e.g. "7/12"
  // Location filters
  preferredStates: text("preferredStates"), // e.g. "FL,GA,TX,CO"
  excludeStates: text("excludeStates"), // e.g. "CA,NY"
  maxDistanceMiles: int("maxDistanceMiles"),
  // Contractor filters
  preferredContractors: text("preferredContractors"), // e.g. "Service Electric,PAR,Pike"
  excludeContractors: text("excludeContractors"), // blacklisted contractors
  // Requirements
  requiresCdl: boolean("requiresCdl").default(false),
  requiresDrugScreen: boolean("requiresDrugScreen").default(true),
  // Auto-apply settings
  autoApplyEnabled: boolean("autoApplyEnabled").default(false).notNull(),
  autoApplyMinWage: int("autoApplyMinWage"),
  autoApplyClassifications: text("autoApplyClassifications"),
  autoApplyLocals: text("autoApplyLocals"), // JSON array of local numbers
  requiresApproval: boolean("requiresApproval").default(true).notNull(), // queue for user approval before sending
  // Notification preferences
  priorityOnly: boolean("priorityOnly").default(false),
  instantNotify: boolean("instantNotify").default(true),
  // Metadata
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type JobCallPreference = typeof jobCallPreferences.$inferSelect;
export type InsertJobCallPreference = typeof jobCallPreferences.$inferInsert;

/**
 * Job call applications — tracks auto-apply and manual applications.
 * Status flow: matched → queued → approved → applied → accepted/declined/expired
 */
export const jobCallApplications = mysqlTable("job_call_applications", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  jobPostingId: int("jobPostingId"),
  localNumber: int("localNumber").notNull(),
  // Job details snapshot
  contractor: varchar("contractor", { length: 255 }),
  classification: varchar("classification", { length: 128 }),
  wage: varchar("wage", { length: 128 }),
  schedule: varchar("schedule", { length: 128 }),
  location: text("location"),
  numCalls: int("numCalls"),
  jobBoardUrl: text("jobBoardUrl"),
  // Status
  status: varchar("status", { length: 32 }).notNull().default("matched"),
  applyMethod: varchar("applyMethod", { length: 32 }),
  // Match scoring
  matchScore: int("matchScore"),
  matchReasons: text("matchReasons"), // JSON
  // Timestamps
  matchedAt: timestamp("matchedAt").defaultNow().notNull(),
  queuedAt: timestamp("queuedAt"),
  approvedAt: timestamp("approvedAt"),
  appliedAt: timestamp("appliedAt"),
  acceptedAt: timestamp("acceptedAt"),
  declinedAt: timestamp("declinedAt"),
  expiredAt: timestamp("expiredAt"),
  // Application details
  emailSentTo: varchar("emailSentTo", { length: 320 }),
  formSubmittedUrl: text("formSubmittedUrl"),
  confirmationRef: varchar("confirmationRef", { length: 128 }),
  notes: text("notes"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export type JobCallApplication = typeof jobCallApplications.$inferSelect;
export type InsertJobCallApplication = typeof jobCallApplications.$inferInsert;

// ==================== USER PREFERENCES (Server-side sync) ====================
export const userPreferences = mysqlTable("user_preferences", {
  id: int("id").primaryKey().autoincrement(),
  userId: int("user_id").notNull(), // references auth_credentials.id
  // Notification toggles (all default ON)
  pushNotifications: boolean("push_notifications").notNull().default(true),
  emailNotifications: boolean("email_notifications").notNull().default(true),
  smsNotifications: boolean("sms_notifications").notNull().default(true),
  // Feature toggles (all default ON)
  jobCallAlerts: boolean("job_call_alerts").notNull().default(true),
  stormAlerts: boolean("storm_alerts").notNull().default(true),
  autoApply: boolean("auto_apply").notNull().default(true),
  // Timestamps
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().onUpdateNow().notNull(),
});
export type UserPreference = typeof userPreferences.$inferSelect;
export type InsertUserPreference = typeof userPreferences.$inferInsert;
