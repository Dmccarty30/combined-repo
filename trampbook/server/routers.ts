import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import {
  getAllLocals, getLocalByNumber, bulkUpsertLocals,
  getActiveJobPostings, getLatestScrapeResults,
  getUserProfile, upsertUserProfile,
  getUserCredentials, createUserCredential, deleteUserCredential,
  getUserBookSignings, createBookSigning, updateBookSigningStatus,
  getContractors, getContractorById, createContractor, updateContractor,
  getOnboardingPackages, getOnboardingPackageById, createOnboardingPackage, updateOnboardingPackage,
  getOnboardingForms, createOnboardingForm, updateOnboardingForm,
  getFormTemplates, getFormTemplateById, createFormTemplate,
} from "./db";
import { scrapeJobBoard, scrapeWebsiteInfo, extractUrlFromText } from "./scraper";
import { parseFormPage, mapUserDataToFields, submitForm, generateBookmarkletCode } from "./formSubmitter";
import { storagePut } from "./storage";
import { nanoid } from "nanoid";
import { scrapeLocalJobCalls, batchScrapeAllJobCalls } from "./jobCallsScraper";
import {
  getLocalsWithJobBoards, storeJobCalls, storeScrapeRecord,
  getActiveJobCalls, getJobCallsSummary, getLastScrapeRun, getLocalsByNumbers,
  getPerLocalScrapeStatus,
} from "./jobCallsDb";
import {
  getUserWatchList, addToWatchList, removeFromWatchList,
  updateWatchPreferences, getWatchedLocalNumbers,
} from "./watchListDb";
import {
  getUnreadNotifications, getUserNotifications,
  markNotificationRead, markAllNotificationsRead, getUnreadCount,
  notifyNewJobCalls,
} from "./jobCallsNotifier";
import { sendSms, isSmsGatewayConfigured, CARRIER_OPTIONS } from "./smsGateway";
import { aiChat, getAIStatus, analyzeJobCalls, generateDailyBriefing, listOllamaModels, scrapeUrl, pullModel, aiGenerate, hashApiKey, generateApiKey } from "./aiDualBackend";
import { buildAIContext, buildAugmentedPrompt } from "./aiContext";
import { IBEW_SYSTEM_PROMPT, JOB_ANALYSIS_PROMPT, DAILY_BRIEFING_PROMPT } from "./ibewKnowledge";
import { getVapidPublicKey, savePushSubscription, removePushSubscription, isWebPushConfigured, sendPushNotification, sendTestPush } from "./webPush";
import { getStormMonitorStatus, forceStormCheck, addStormUrl, removeStormUrl } from "./stormMonitor";
import { isEmailConfigured, sendTestEmail, verifyEmailConnection } from "./emailService";
import {
  createLoiRequest, getUserLoiRequests, updateLoiRequestStatus,
  createSignBookSubmission, getUserSignBookSubmissions,
} from "./hireOnDb";
import { sendLoiRequestEmail, sendSignBookEmail } from "./hireOnEmail";
import {
  getUserPreferences, upsertPreferences, getUserApplications,
  getQueuedApplications, getApplicationStats,
  approveApplication, declineApplication, acceptCall,
  applyToCall, processApprovedApplications,
} from "./jobCallAutomation";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),

  locals: router({
    list: publicProcedure.query(async () => {
      return getAllLocals();
    }),
    getByNumber: publicProcedure
      .input(z.object({ localNumber: z.number() }))
      .query(async ({ input }) => {
        return getLocalByNumber(input.localNumber);
      }),
    seed: protectedProcedure
      .input(z.object({
        locals: z.array(z.object({
          localNumber: z.number(),
          city: z.string().default(""),
          state: z.string().default(""),
          address: z.string().optional(),
          email: z.string().optional(),
          phone: z.string().optional(),
          website: z.string().optional(),
          bookSignReq: z.string().optional(),
          signBook2: z.string().optional(),
          signResignInfo: z.string().optional(),
          resignDates: z.string().optional(),
          jobBoard: z.string().optional(),
          jobBoardUrl: z.string().optional(),
          jobLine: z.string().optional(),
          signBook2Url: z.string().optional(),
          lat: z.string().optional(),
          lng: z.string().optional(),
        })),
      }))
      .mutation(async ({ input }) => {
        await bulkUpsertLocals(input.locals);
        return { success: true, count: input.locals.length };
      }),
  }),

  scraper: router({
    scrapeJobBoard: protectedProcedure
      .input(z.object({ localNumber: z.number(), url: z.string().url() }))
      .mutation(async ({ input }) => {
        return scrapeJobBoard(input.localNumber, input.url);
      }),
    scrapeWebsite: protectedProcedure
      .input(z.object({ localNumber: z.number(), url: z.string().url() }))
      .mutation(async ({ input }) => {
        return scrapeWebsiteInfo(input.localNumber, input.url);
      }),
    batchScrapeJobBoards: protectedProcedure
      .input(z.object({
        locals: z.array(z.object({ localNumber: z.number(), url: z.string() })),
      }))
      .mutation(async ({ input }) => {
        const results = [];
        for (const local of input.locals) {
          try {
            const result = await scrapeJobBoard(local.localNumber, local.url);
            results.push({ localNumber: local.localNumber, ...result });
          } catch (error: any) {
            results.push({ localNumber: local.localNumber, success: false, postingsFound: 0, error: error.message });
          }
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        return { results, totalScraped: results.length, totalSuccess: results.filter(r => r.success).length };
      }),
    getHistory: publicProcedure
      .input(z.object({ localNumber: z.number(), scrapeType: z.string().default("job_board") }))
      .query(async ({ input }) => {
        return getLatestScrapeResults(input.localNumber, input.scrapeType);
      }),
  }),

  jobs: router({
    list: publicProcedure
      .input(z.object({ localNumber: z.number().optional() }).optional())
      .query(async ({ input }) => {
        return getActiveJobPostings(input?.localNumber);
      }),
  }),

  // ==================== USER PROFILE ====================
  profile: router({
    /** Get the current user's profile */
    get: protectedProcedure.query(async ({ ctx }) => {
      return getUserProfile(ctx.user.id);
    }),

    /** Create or update the current user's profile */
    upsert: protectedProcedure
      .input(z.object({
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        dateOfBirth: z.string().optional(),
        phone: z.string().optional(),
        phoneCarrier: z.string().optional(),
        email: z.string().optional(),
        streetAddress: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        zipCode: z.string().optional(),
        homeLocal: z.number().optional(),
        cardNumber: z.string().optional(),
        classification: z.string().optional(),
        journeymanTicketDate: z.string().optional(),
        duesCurrentThrough: z.string().optional(),
        ssnLast4: z.string().optional(),
        lastEmployer: z.string().optional(),
        cdlClass: z.string().optional(),
        cdlNumber: z.string().optional(),
        cdlState: z.string().optional(),
        cdlExpiration: z.string().optional(),
        osha10: z.boolean().optional(),
        osha20: z.boolean().optional(),
        osha30: z.boolean().optional(),
        craneCert: z.boolean().optional(),
        firstAidCprExpiration: z.string().optional(),
        dotMedicalCard: z.boolean().optional(),
        dotMedicalExpiration: z.string().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await upsertUserProfile({ userId: ctx.user.id, ...input });
        return { success: true };
      }),

    /** Generate pre-fill data for a specific local's Book 2 form */
    getPreFillData: protectedProcedure
      .input(z.object({ localNumber: z.number() }))
      .query(async ({ ctx }) => {
        const profile = await getUserProfile(ctx.user.id);
        if (!profile) return null;

        // Build a flat key-value map of common form field names → user values
        // These map to typical fields found on JotForm, UnionActive, and custom union forms
        return {
          // Standard name fields
          firstName: profile.firstName || "",
          lastName: profile.lastName || "",
          fullName: [profile.firstName, profile.lastName].filter(Boolean).join(" "),
          dateOfBirth: (profile as any).dateOfBirth || "",
          // Contact
          phone: profile.phone || "",
          email: profile.email || "",
          // Address
          streetAddress: profile.streetAddress || "",
          city: profile.city || "",
          state: profile.state || "",
          zipCode: profile.zipCode || "",
          fullAddress: [profile.streetAddress, profile.city, profile.state, profile.zipCode].filter(Boolean).join(", "),
          // IBEW Membership
          homeLocal: profile.homeLocal?.toString() || "",
          cardNumber: profile.cardNumber || "",
          classification: profile.classification || "",
          journeymanTicketDate: (profile as any).journeymanTicketDate || "",
          duesCurrentThrough: profile.duesCurrentThrough || "",
          ssnLast4: (profile as any).ssnLast4 || "",
          lastEmployer: (profile as any).lastEmployer || "",
          // CDL
          cdlClass: (profile as any).cdlClass || "",
          cdlNumber: profile.cdlNumber || "",
          cdlState: profile.cdlState || "",
          cdlExpiration: profile.cdlExpiration || "",
          // Certs
          osha10: profile.osha10 ? "Yes" : "No",
          osha20: (profile as any).osha20 ? "Yes" : "No",
          osha30: profile.osha30 ? "Yes" : "No",
          craneCert: (profile as any).craneCert ? "Yes" : "No",
          firstAidCprExpiration: profile.firstAidCprExpiration || "",
          drugTestCurrent: (profile as any).drugTestCurrent ? "Yes" : "No",
          drugTestExpiration: (profile as any).drugTestExpiration || "",
          dotMedicalCard: (profile as any).dotMedicalCard ? "Yes" : "No",
          dotMedicalExpiration: (profile as any).dotMedicalExpiration || "",
        };
      }),
  }),

  // ==================== USER CREDENTIALS ====================
  credentials: router({
    /** List all credentials for the current user */
    list: protectedProcedure.query(async ({ ctx }) => {
      return getUserCredentials(ctx.user.id);
    }),

    /** Upload a credential file */
    upload: protectedProcedure
      .input(z.object({
        credentialType: z.string(),
        label: z.string().optional(),
        credentialNumber: z.string().optional(),
        fileBase64: z.string(), // base64-encoded file data
        fileName: z.string(),
        mimeType: z.string(),
        fileSize: z.number(),
        expirationDate: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        // Decode base64 to buffer
        const buffer = Buffer.from(input.fileBase64, "base64");

        // Upload to S3 with unique key
        const fileKey = `credentials/${ctx.user.id}/${input.credentialType}-${nanoid(8)}-${input.fileName}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);

        // Store metadata in database
        await createUserCredential({
          userId: ctx.user.id,
          credentialType: input.credentialType,
          label: input.label || input.fileName,
          credentialNumber: input.credentialNumber,
          fileUrl: url,
          fileKey,
          mimeType: input.mimeType,
          fileSize: input.fileSize,
          expirationDate: input.expirationDate,
        });

        return { success: true, url };
      }),

    /** Delete a credential */
    delete: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteUserCredential(input.id, ctx.user.id);
        return { success: true };
      }),
  }),

  // ==================== FORM AUTO-FILL ====================
  formFill: router({
    /** Parse a signing form page to discover its fields */
    parseForm: protectedProcedure
      .input(z.object({ url: z.string() }))
      .mutation(async ({ input }) => {
        const parsed = await parseFormPage(input.url);
        if (!parsed) return { success: false, error: "Could not parse form" };
        return {
          success: true,
          platform: parsed.platform,
          fieldCount: parsed.fields.length,
          fields: parsed.fields.map(f => ({ name: f.name, type: f.type, options: f.options })),
        };
      }),

    /** Submit a signing form with the user's saved profile data */
    submitSigningForm: protectedProcedure
      .input(z.object({
        localNumber: z.number(),
        url: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        // Get user profile
        const profile = await getUserProfile(ctx.user.id);
        if (!profile) {
          return { success: false, message: "No profile data found. Please fill in your Dashboard first." };
        }

        // Parse the form
        const parsed = await parseFormPage(input.url);
        if (!parsed) {
          return { success: false, message: "Could not load or parse the signing form. The website may be down or blocking automated access." };
        }

        // Map user data to form fields
        const userData = {
          firstName: profile.firstName || "",
          lastName: profile.lastName || "",
          email: profile.email || "",
          phone: profile.phone || "",
          homeLocal: profile.homeLocal?.toString() || "",
          cardNumber: profile.cardNumber || "",
          classification: profile.classification || "",
          cdlNumber: profile.cdlNumber || undefined,
          osha10: profile.osha10 || false,
          osha30: profile.osha30 || false,
          notes: profile.notes || undefined,
        };

        const formData = mapUserDataToFields(userData, parsed.fields, parsed.hiddenFields);

        // Submit the form
        const result = await submitForm(parsed, formData);

        // Record the signing attempt
        if (result.success) {
          try {
            await createBookSigning({
              userId: ctx.user.id,
              localNumber: input.localNumber,
              bookType: "book2",
              notes: `Auto-submitted via Tramp Guide on ${new Date().toLocaleDateString()}`,
            });
          } catch (e) {
            // Non-critical - signing record is optional
          }
        }

        return result;
      }),

    /** Get bookmarklet code for the current user */
    getBookmarklet: protectedProcedure
      .query(({ ctx }) => {
        // Use the origin from the request to build the API URL
        const protocol = ctx.req.protocol || "https";
        const host = ctx.req.get("host") || "localhost:3000";
        const apiBaseUrl = `${protocol}://${host}`;
        return {
          bookmarkletCode: generateBookmarkletCode(apiBaseUrl),
          instructions: [
            "Drag the button below to your browser's bookmarks bar.",
            "Navigate to any union hall's book signing page.",
            "Click the bookmarklet to auto-fill the form with your saved profile data.",
            "Review the filled fields and click Submit on the form.",
          ],
        };
      }),

    /** Generate a self-contained fill script with user data embedded (no cross-origin fetch needed) */
    generateFillScript: protectedProcedure
      .query(async ({ ctx }) => {
        const profile = await getUserProfile(ctx.user.id);
        if (!profile) {
          return { success: false, script: null, message: "No profile data found. Please save your info in the Dashboard first." };
        }

        // Build the data object to embed
        const d = {
          fn: profile.firstName || "",
          ln: profile.lastName || "",
          full: [profile.firstName, profile.lastName].filter(Boolean).join(" "),
          dob: (profile as any).dateOfBirth || "",
          em: profile.email || "",
          ph: profile.phone || "",
          st: profile.streetAddress || "",
          ci: profile.city || "",
          sa: profile.state || "",
          zp: profile.zipCode || "",
          hl: profile.homeLocal?.toString() || "",
          cn: profile.cardNumber || "",
          cl: profile.classification || "",
          cdlc: (profile as any).cdlClass || "",
          cdl: profile.cdlNumber || "",
          ssn: (profile as any).ssnLast4 || "",
          o10: profile.osha10 || false,
          o30: profile.osha30 || false,
        };

        // Generate compact self-contained fill script
        const dataJson = JSON.stringify(d);
        const script = `javascript:void(function(){var d=${dataJson};var m={firstname:d.fn,first_name:d.fn,fname:d.fn,first:d.fn,lastname:d.ln,last_name:d.ln,lname:d.ln,last:d.ln,name:d.full,fullname:d.full,full_name:d.full,dob:d.dob,dateofbirth:d.dob,date_of_birth:d.dob,birthday:d.dob,email:d.em,email_address:d.em,emailaddress:d.em,phone:d.ph,phonenumber:d.ph,phone_number:d.ph,telephone:d.ph,tel:d.ph,cell:d.ph,mobile:d.ph,address:d.st,streetaddress:d.st,street_address:d.st,street:d.st,city:d.ci,state:d.sa,zip:d.zp,zipcode:d.zp,zip_code:d.zp,postal:d.zp,local:d.hl,homelocal:d.hl,home_local:d.hl,local_number:d.hl,localnumber:d.hl,localunion:d.hl,cardnumber:d.cn,card_number:d.cn,card:d.cn,ticket:d.cn,ticketnumber:d.cn,classification:d.cl,class:d.cl,trade:d.cl,craft:d.cl,cdlclass:d.cdlc,cdl_class:d.cdlc,cdl:d.cdl,cdlnumber:d.cdl,ssn:d.ssn,socialsecurity:d.ssn,last4:d.ssn,homelu:d.hl};var f=0;document.querySelectorAll('input,select,textarea').forEach(function(el){var n=(el.name||el.id||'').toLowerCase().replace(/[\\s_-]+/g,'');if(!n||el.type==='hidden'||el.type==='submit'||el.type==='button')return;if(el.type==='checkbox'){var cn=n;if(cn.includes('osha')&&cn.includes('10')&&d.o10){el.checked=true;f++}if(cn.includes('osha')&&cn.includes('30')&&d.o30){el.checked=true;f++}return}for(var k in m){if(!m[k])continue;var nk=k.replace(/[\\s_-]+/g,'');if(n===nk||n.includes(nk)){if(el.tagName==='SELECT'){for(var i=0;i<el.options.length;i++){if(el.options[i].value.toLowerCase().includes(m[k].toLowerCase())||el.options[i].text.toLowerCase().includes(m[k].toLowerCase())){el.selectedIndex=i;f++;break}}}else{el.value=m[k];el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));f++}break}}});alert('TRAMP GUIDE: Filled '+f+' field'+(f!==1?'s':'')+'. Review and submit.')}())`;

        const filledCount = Object.entries(d).filter(([, v]) => typeof v === 'boolean' ? v : !!v).length;
        return { success: true, script, message: `Fill script generated with ${filledCount} data fields.` };
      }),

    /** Generate a vCard (.vcf) file with the user's profile data for Android/iOS autofill */
    generateVCard: protectedProcedure
      .query(async ({ ctx }) => {
        const profile = await getUserProfile(ctx.user.id);
        if (!profile) {
          return { success: false, vcard: null, message: "No profile data found. Please save your info in the Dashboard first." };
        }

        // Build vCard 3.0 format
        const lines: string[] = [
          "BEGIN:VCARD",
          "VERSION:3.0",
        ];

        // Name
        const fn = [profile.firstName, profile.lastName].filter(Boolean).join(" ");
        lines.push(`FN:${fn || "IBEW Member"}`);
        lines.push(`N:${profile.lastName || ""};${profile.firstName || ""};;;`);

        // Contact
        if (profile.phone) lines.push(`TEL;TYPE=CELL:${profile.phone}`);
        if (profile.email) lines.push(`EMAIL:${profile.email}`);

        // Address
        if (profile.streetAddress || profile.city || profile.state || profile.zipCode) {
          lines.push(`ADR;TYPE=HOME:;;${profile.streetAddress || ""};${profile.city || ""};${profile.state || ""};${profile.zipCode || ""};`);
        }

        // Organization — use IBEW info
        if (profile.homeLocal) {
          lines.push(`ORG:IBEW Local ${profile.homeLocal}`);
        }
        if (profile.classification) {
          lines.push(`TITLE:${profile.classification}`);
        }

        // Store IBEW-specific info in NOTE field for reference
        const noteLines: string[] = [];
        if (profile.cardNumber) noteLines.push(`Card#: ${profile.cardNumber}`);
        if ((profile as any).journeymanTicketDate) noteLines.push(`Ticket Date: ${(profile as any).journeymanTicketDate}`);
        if (profile.homeLocal) noteLines.push(`Home Local: ${profile.homeLocal}`);
        if (profile.classification) noteLines.push(`Classification: ${profile.classification}`);
        if (profile.cdlNumber) noteLines.push(`CDL: ${profile.cdlNumber} (${profile.cdlState || ""})`);
        if (profile.cdlExpiration) noteLines.push(`CDL Exp: ${profile.cdlExpiration}`);
        if (profile.firstAidCprExpiration) noteLines.push(`CPR/FA Exp: ${profile.firstAidCprExpiration}`);
        if (profile.osha10) noteLines.push("OSHA 10: Yes");
        if (profile.osha30) noteLines.push("OSHA 30: Yes");
        if (profile.duesCurrentThrough) noteLines.push(`Dues Through: ${profile.duesCurrentThrough}`);
        if (noteLines.length > 0) {
          lines.push(`NOTE:IBEW Info\\n${noteLines.join("\\n")}`);
        }

        lines.push("END:VCARD");

        return {
          success: true,
          vcard: lines.join("\r\n"),
          filename: `ibew-profile-${(profile.firstName || "member").toLowerCase()}.vcf`,
          message: "vCard generated. Save as a contact on your phone for autofill.",
        };
      }),
  }),

  // ==================== JOB CALLS TODAY ====================
  jobCalls: router({
    /** Get all active job calls, optionally filtered by local */
    list: publicProcedure
      .input(z.object({ localNumber: z.number().optional() }).optional())
      .query(async ({ input }) => {
        const calls = await getActiveJobCalls(input?.localNumber);
        // Enrich with local info
        const localNumbers = Array.from(new Set(calls.map((c: any) => c.localNumber)));
        const localsMap = await getLocalsByNumbers(localNumbers);
        return calls.map((c: any) => ({
          ...c,
          city: localsMap.get(c.localNumber)?.city || "",
          state: localsMap.get(c.localNumber)?.state || "",
        }));
      }),

    /** Get summary of job calls per local */
    summary: publicProcedure.query(async () => {
      const summary = await getJobCallsSummary();
      const localNumbers = summary.map(s => s.localNumber);
      const localsMap = await getLocalsByNumbers(localNumbers);
      return summary.map(s => ({
        ...s,
        city: localsMap.get(s.localNumber)?.city || "",
        state: localsMap.get(s.localNumber)?.state || "",
      }));
    }),

    /** Get last scrape run info */
    lastRun: publicProcedure.query(async () => {
      return getLastScrapeRun();
    }),

    /** Scrape a single local's job board */
    scrapeOne: protectedProcedure
      .input(z.object({ localNumber: z.number(), url: z.string().url() }))
      .mutation(async ({ input }) => {
        const result = await scrapeLocalJobCalls(input.localNumber, input.url);
        await storeScrapeRecord(result);
        const { stored } = await storeJobCalls(result);
        return {
          success: result.success,
          jobCallsFound: result.jobCalls.length,
          stored,
          siteType: result.siteType,
          error: result.errorMessage,
        };
      }),

    /** Trigger a full batch scrape of all locals with job board URLs */
    scrapeAll: protectedProcedure.mutation(async () => {
      const locals = await getLocalsWithJobBoards();
      if (locals.length === 0) {
        return { success: false, message: "No locals with job board URLs found" };
      }

      const batchResult = await batchScrapeAllJobCalls(
        locals.map(l => ({ localNumber: l.localNumber, url: l.jobBoardUrl, city: l.city, state: l.state })),
        2000 // 2 second delay between requests
      );

      // Store results in database
      for (const result of batchResult.results) {
        await storeScrapeRecord(result);
        await storeJobCalls(result);
      }

      // Send notifications (email + SMS + in-app)
      try {
        const localLookup = new Map(locals.map(l => [l.localNumber, { city: l.city, state: l.state, jobBoardUrl: l.jobBoardUrl }]));
        const notifResults = batchResult.results.map(r => {
          const localInfo = localLookup.get(r.localNumber);
          return {
            localNumber: r.localNumber,
            city: localInfo?.city || "",
            state: localInfo?.state || "",
            jobBoardUrl: localInfo?.jobBoardUrl || "",
            jobCallsCount: r.jobCalls.length,
            jobCalls: r.jobCalls.map(jc => ({
              contractor: jc.contractor || "",
              classification: jc.classification || "",
              duration: jc.duration || "",
              wage: jc.wage || "",
              location: jc.location || "",
              numCalls: jc.numCalls ?? 0,
            })),
            success: r.success,
          };
        });
        const { notificationsSent, emailsSent, smsSent } = await notifyNewJobCalls(notifResults);
        console.log(`[ScrapeAll] Notifications: ${notificationsSent} in-app, ${emailsSent} emails, ${smsSent} SMS`);
      } catch (notifErr: any) {
        console.warn(`[ScrapeAll] Notification error (non-fatal):`, notifErr.message);
      }

      return {
        success: true,
        totalScraped: batchResult.totalScraped,
        totalSuccess: batchResult.totalSuccess,
        totalJobCalls: batchResult.totalJobCalls,
        startedAt: batchResult.startedAt,
        completedAt: batchResult.completedAt,
      };
    }),

    /** Get list of locals with scrapeable URLs */
    scrapeableLocals: publicProcedure.query(async () => {
      return getLocalsWithJobBoards();
    }),

    /** Get per-local scrape status (latest result for each local) */
    scrapeStatus: publicProcedure.query(async () => {
      const [status, locals] = await Promise.all([
        getPerLocalScrapeStatus(),
        getLocalsWithJobBoards(),
      ]);
      // Merge local info with scrape status
      const localsMap = new Map(locals.map(l => [l.localNumber, l]));
      const statusMap = new Map(status.map(s => [s.localNumber, s]));

      // Build combined list: all scrapeable locals with their status
      return locals.map(l => {
        const s = statusMap.get(l.localNumber);
        return {
          localNumber: l.localNumber,
          city: l.city,
          state: l.state,
          jobBoardUrl: l.jobBoardUrl,
          status: s?.status || "never",
          siteType: s?.siteType || "unknown",
          jobCallsCount: s?.jobCallsCount || 0,
          scrapedAt: s?.scrapedAt || null,
          errorMessage: s?.errorMessage || null,
        };
      });
    }),
  }),

  // ==================== BOOK SIGNINGS TRACKER ====================
  bookSignings: router({
    /** List all book signings for the current user */
    list: protectedProcedure.query(async ({ ctx }) => {
      return getUserBookSignings(ctx.user.id);
    }),

    /** Record a new book signing */
    create: protectedProcedure
      .input(z.object({
        localNumber: z.number(),
        bookType: z.string().default("book2"),
        resignBy: z.date().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await createBookSigning({
          userId: ctx.user.id,
          localNumber: input.localNumber,
          bookType: input.bookType,
          resignBy: input.resignBy,
          notes: input.notes,
        });
        return { success: true };
      }),

    /** Update a signing status (e.g., mark as expired) */
    updateStatus: protectedProcedure
      .input(z.object({
        id: z.number(),
        status: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        await updateBookSigningStatus(input.id, ctx.user.id, input.status);
        return { success: true };
      }),
  }),

  // ==================== WATCH LIST ====================
  watchList: router({
    /** Get all watched locals for the current user */
    list: protectedProcedure.query(async ({ ctx }) => {
      const items = await getUserWatchList(ctx.user.id);
      // Enrich with local info
      const localNumbers = items.map(i => i.localNumber);
      const localsMap = await getLocalsByNumbers(localNumbers);
      return items.map(item => ({
        ...item,
        city: localsMap.get(item.localNumber)?.city || "",
        state: localsMap.get(item.localNumber)?.state || "",
      }));
    }),

    /** Get just the watched local numbers (for toggle state) */
    watchedNumbers: protectedProcedure.query(async ({ ctx }) => {
      return getWatchedLocalNumbers(ctx.user.id);
    }),

    /** Add a local to watch list */
    add: protectedProcedure
      .input(z.object({
        localNumber: z.number(),
        notifyJobCalls: z.boolean().default(true),
        notifyResignDates: z.boolean().default(true),
      }))
      .mutation(async ({ ctx, input }) => {
        await addToWatchList(
          ctx.user.id,
          input.localNumber,
          input.notifyJobCalls,
          input.notifyResignDates
        );
        return { success: true };
      }),

    /** Remove a local from watch list */
    remove: protectedProcedure
      .input(z.object({ localNumber: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await removeFromWatchList(ctx.user.id, input.localNumber);
        return { success: true };
      }),

    /** Update notification preferences for a watched local */
    updatePreferences: protectedProcedure
      .input(z.object({
        localNumber: z.number(),
        notifyJobCalls: z.boolean().optional(),
        notifyResignDates: z.boolean().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await updateWatchPreferences(
          ctx.user.id,
          input.localNumber,
          input.notifyJobCalls,
          input.notifyResignDates
        );
        return { success: true };
      }),

    /** Get job calls for watched locals only */
    jobCalls: protectedProcedure.query(async ({ ctx }) => {
      const watchedNumbers = await getWatchedLocalNumbers(ctx.user.id);
      if (watchedNumbers.length === 0) return [];
      const allCalls = await getActiveJobCalls();
      const localsMap = await getLocalsByNumbers(watchedNumbers);
      return allCalls
        .filter((c: any) => watchedNumbers.includes(c.localNumber))
        .map((c: any) => ({
          ...c,
          city: localsMap.get(c.localNumber)?.city || "",
          state: localsMap.get(c.localNumber)?.state || "",
        }));
    }),
  }),

  // ==================== NOTIFICATIONS ====================
  notifications: router({
    /** Get unread notifications */
    unread: protectedProcedure.query(async ({ ctx }) => {
      return getUnreadNotifications(ctx.user.id);
    }),

    /** Get all notifications (paginated) */
    list: protectedProcedure
      .input(z.object({ limit: z.number().default(50), offset: z.number().default(0) }).optional())
      .query(async ({ ctx, input }) => {
        return getUserNotifications(ctx.user.id, input?.limit || 50, input?.offset || 0);
      }),

    /** Get unread count */
    unreadCount: protectedProcedure.query(async ({ ctx }) => {
      return { count: await getUnreadCount(ctx.user.id) };
    }),

    /** Mark a single notification as read */
    markRead: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await markNotificationRead(input.id, ctx.user.id);
        return { success: true };
      }),

    /** Mark all notifications as read */
    markAllRead: protectedProcedure
      .mutation(async ({ ctx }) => {
        await markAllNotificationsRead(ctx.user.id);
        return { success: true };
      }),

    /** Check if SMS notifications are available */
    smsStatus: protectedProcedure.query(async ({ ctx }) => {
      const profile = await getUserProfile(ctx.user.id);
      return {
        smsConfigured: isSmsGatewayConfigured(),
        twilioConfigured: isSmsGatewayConfigured(), // backward compat
        hasPhoneNumber: !!(profile?.phone),
        phoneNumber: profile?.phone ? profile.phone.replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3') : null,
        phoneCarrier: (profile as any)?.phoneCarrier || null,
        carrierOptions: CARRIER_OPTIONS,
      };
    }),

    /** Send a test SMS to the user's phone number */
    sendTestSms: protectedProcedure
      .mutation(async ({ ctx }) => {
        if (!isSmsGatewayConfigured()) {
          return { success: false, error: "SMS not configured" };
        }
        const profile = await getUserProfile(ctx.user.id);
        if (!profile?.phone) {
          return { success: false, error: "No phone number in profile. Add your phone number in Dashboard settings." };
        }
        const result = await sendSms(
          profile.phone,
          `TRAMP GUIDE TEST: SMS working! You'll get alerts for new job calls.`,
          (profile as any)?.phoneCarrier || null
        );
        return result;
      }),

    /** Check email notification status */
    emailStatus: protectedProcedure.query(async ({ ctx }) => {
      const profile = await getUserProfile(ctx.user.id);
      return {
        emailConfigured: isEmailConfigured(),
        hasEmail: !!(profile?.email),
        email: profile?.email || null,
      };
    }),

    /** Send a test email to the user's email address */
    sendTestEmail: protectedProcedure
      .mutation(async ({ ctx }) => {
        if (!isEmailConfigured()) {
          return { success: false, error: "Email not configured" };
        }
        const profile = await getUserProfile(ctx.user.id);
        if (!profile?.email) {
          return { success: false, error: "No email in profile. Add your email in Dashboard settings." };
        }
        const result = await sendTestEmail(profile.email);
        return result;
      }),
  }),

  // ==================== STORM MONITOR ====================
  storm: router({
    /** Get storm monitor status */
    status: protectedProcedure.query(async () => {
      return getStormMonitorStatus();
    }),

    /** Force an immediate storm check cycle */
    forceCheck: protectedProcedure.mutation(async () => {
      const changes = await forceStormCheck();
      return {
        success: true,
        changesDetected: changes.length,
        changes: changes.map(c => ({
          company: c.company,
          type: c.type,
          signupUrl: c.signupUrl,
          details: c.details,
          detectedAt: c.detectedAt.toISOString(),
        })),
      };
    }),

    /** Add a new storm roster URL to monitor */
    addUrl: protectedProcedure
      .input(z.object({ company: z.string(), url: z.string().url() }))
      .mutation(async ({ input }) => {
        addStormUrl(input.company, input.url);
        return { success: true };
      }),

    /** Remove a storm roster URL from monitoring */
    removeUrl: protectedProcedure
      .input(z.object({ url: z.string() }))
      .mutation(async ({ input }) => {
        removeStormUrl(input.url);
        return { success: true };
      }),
  }),

  push: router({
    /** Get VAPID public key for client-side subscription */
    vapidKey: publicProcedure.query(() => {
      return { key: getVapidPublicKey(), configured: isWebPushConfigured() };
    }),

    /** Subscribe to push notifications */
    subscribe: protectedProcedure
      .input(z.object({
        endpoint: z.string().url(),
        p256dh: z.string(),
        auth: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        await savePushSubscription(ctx.user.id, input.endpoint, input.p256dh, input.auth);
        return { success: true };
      }),

    /** Unsubscribe from push notifications */
    /** Send a test push notification */
    testPush: protectedProcedure
      .mutation(async ({ ctx }) => {
        const success = await sendTestPush(ctx.user.id);
        return { success, message: success ? "Push notification sent!" : "No push subscriptions found. Enable notifications first." };
      }),
    unsubscribe: protectedProcedure
      .input(z.object({ endpoint: z.string() }))
      .mutation(async ({ input, ctx }) => {
        await removePushSubscription(ctx.user.id, input.endpoint);
        return { success: true };
      }),
  }),

  ai: router({
    status: publicProcedure.query(async () => {
      return getAIStatus();
    }),

    models: publicProcedure.query(async () => {
      return listOllamaModels();
    }),

    chat: protectedProcedure
      .input(z.object({
        message: z.string().min(1).max(2000),
        model: z.string().optional(),
        context: z.enum(["general", "job_analysis", "briefing"]).default("general"),
        preferCloud: z.boolean().default(false),
      }))
      .mutation(async ({ input, ctx }) => {
        // RAG: Build context from database based on user's question
        const ragResult = await buildAIContext(input.message, ctx.user?.id);
        const augmentedPrompt = buildAugmentedPrompt(IBEW_SYSTEM_PROMPT, ragResult.context);

        const messages = [
          { role: "system", content: augmentedPrompt },
          { role: "user", content: input.message },
        ];
        const response = await aiChat(messages, { preferCloud: input.preferCloud, model: input.model });
        return {
          ...response,
          sources: ragResult.sources,
        };
      }),

    analyzeJobCalls: protectedProcedure
      .input(z.object({ localNumbers: z.array(z.number()).optional() }))
      .mutation(async ({ input }) => {
        const calls = await getActiveJobCalls();
        const filtered = input.localNumbers
          ? calls.filter((c: any) => input.localNumbers!.includes(c.localNumber))
          : calls;
        return analyzeJobCalls(filtered as any);
      }),

    scrape: protectedProcedure
      .input(z.object({
        url: z.string().url(),
        summarize: z.boolean().optional().default(false),
        maxLength: z.number().optional().default(10000),
      }))
      .mutation(async ({ input }) => {
        return scrapeUrl(input.url, { summarize: input.summarize, maxLength: input.maxLength });
      }),
    generate: protectedProcedure
      .input(z.object({ prompt: z.string(), model: z.string().optional() }))
      .mutation(async ({ input }) => {
        const content = await aiGenerate(input.prompt, input.model);
        return { content };
      }),
    pullModel: protectedProcedure
      .input(z.object({ modelId: z.string() }))
      .mutation(async ({ input }) => {
        const success = await pullModel(input.modelId);
        return { success };
      }),
    dailyBriefing: protectedProcedure.mutation(async ({ ctx }) => {
      const watchedLocals = await getWatchedLocalNumbers(ctx.user!.id);
      const calls = await getActiveJobCalls();
      return generateDailyBriefing(watchedLocals, calls as any);
    }),
  }),

  // ==================== LOI (Letter of Introduction) ====================
  loi: router({
    /** List user's LOI requests */
    list: protectedProcedure.query(async ({ ctx }) => {
      return getUserLoiRequests(ctx.user.id);
    }),

    /** Request LOI from home local (hall-to-hall email) */
    request: protectedProcedure
      .input(z.object({
        targetLocalNumber: z.number(),
        homeLocalNumber: z.number(),
        method: z.enum(["email", "fax", "self_carry"]).default("email"),
      }))
      .mutation(async ({ ctx, input }) => {
        const profile = await getUserProfile(ctx.user.id);
        const homeLocal = await getLocalByNumber(input.homeLocalNumber);
        
        const loiReq = await createLoiRequest({
          userId: ctx.user.id,
          targetLocalNumber: input.targetLocalNumber,
          homeLocalNumber: input.homeLocalNumber,
          method: input.method,
          status: input.method === "self_carry" ? "received" : "pending",
          emailSentTo: homeLocal?.email || undefined,
        });

        // If email method, send LOI request email to home local
        if (input.method === "email" && homeLocal?.email) {
          await sendLoiRequestEmail({
            toEmail: homeLocal.email,
            memberName: [profile?.firstName, profile?.lastName].filter(Boolean).join(" ") || "Member",
            cardNumber: profile?.cardNumber || "N/A",
            homeLocalNumber: input.homeLocalNumber,
            targetLocalNumber: input.targetLocalNumber,
          });
          await updateLoiRequestStatus(loiReq.id, "sent");
        }

        return { success: true, id: loiReq.id, method: input.method };
      }),

    /** Upload self-carried LOI document */
    uploadSelfCarry: protectedProcedure
      .input(z.object({
        targetLocalNumber: z.number(),
        homeLocalNumber: z.number(),
        fileBase64: z.string(),
        fileName: z.string(),
        mimeType: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        const buffer = Buffer.from(input.fileBase64, "base64");
        const fileKey = `loi/${ctx.user.id}/loi-${input.homeLocalNumber}-to-${input.targetLocalNumber}-${nanoid(6)}-${input.fileName}`;
        const { url } = await storagePut(fileKey, buffer, input.mimeType);

        const loiReq = await createLoiRequest({
          userId: ctx.user.id,
          targetLocalNumber: input.targetLocalNumber,
          homeLocalNumber: input.homeLocalNumber,
          method: "self_carry",
          selfCarried: 1,
          status: "received",
          loiFileUrl: url,
          loiFileKey: fileKey,
        });

        return { success: true, id: loiReq.id, url };
      }),
  }),

  // ==================== SIGN BOOKS ====================
  signBooks: router({
    /** Get a local's sign book requirements */
    getRequirements: protectedProcedure
      .input(z.object({ localNumber: z.number() }))
      .query(async ({ input }) => {
        const local = await getLocalByNumber(input.localNumber);
        if (!local) return null;
        return {
          localNumber: local.localNumber,
          city: local.city,
          state: local.state,
          email: local.email,
          bookSignReq: local.bookSignReq,
          signBook2: local.signBook2,
          signBook2Url: local.signBook2Url,
          signResignInfo: local.signResignInfo,
        };
      }),

    /** Submit sign book application (email credentials to hall) */
    submit: protectedProcedure
      .input(z.object({
        localNumber: z.number(),
        method: z.enum(["email", "online", "in_person"]).default("email"),
        credentialIds: z.array(z.number()).optional(),
        loiRequestId: z.number().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const local = await getLocalByNumber(input.localNumber);
        const profile = await getUserProfile(ctx.user.id);
        const credentials = await getUserCredentials(ctx.user.id);

        // Filter to selected credentials
        const selectedCreds = input.credentialIds
          ? credentials.filter(c => input.credentialIds!.includes(c.id))
          : credentials;

        const submission = await createSignBookSubmission({
          userId: ctx.user.id,
          localNumber: input.localNumber,
          method: input.method,
          status: "submitted",
          credentialIds: JSON.stringify(input.credentialIds || []),
          loiRequestId: input.loiRequestId,
          emailSentTo: local?.email || undefined,
          formUrl: local?.signBook2Url || undefined,
          notes: input.notes,
        });

        // If email method, send credentials package to hall
        if (input.method === "email" && local?.email) {
          await sendSignBookEmail({
            toEmail: local.email,
            memberName: [profile?.firstName, profile?.lastName].filter(Boolean).join(" ") || "Member",
            cardNumber: profile?.cardNumber || "N/A",
            homeLocal: profile?.homeLocal || 0,
            classification: profile?.classification || "Journeyman Lineman",
            localNumber: input.localNumber,
            credentials: selectedCreds,
            notes: input.notes,
          });
        }

        return {
          success: true,
          id: submission.id,
          method: input.method,
          formUrl: input.method === "online" ? local?.signBook2Url : undefined,
        };
      }),

    /** Get user's submission history */
    history: protectedProcedure.query(async ({ ctx }) => {
      return getUserSignBookSubmissions(ctx.user.id);
    }),
  }),

  // ==================== CONTRACTOR ONBOARDING ====================
  onboarding: router({
    /** List all contractors */
    contractors: protectedProcedure.query(async () => {
      return getContractors();
    }),
    /** Get a single contractor */
    contractor: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        return getContractorById(input.id);
      }),
    /** Create a new contractor */
    createContractor: protectedProcedure
      .input(z.object({
        name: z.string(),
        shortName: z.string().optional(),
        contactName: z.string().optional(),
        contactEmail: z.string().optional(),
        contactPhone: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        zipCode: z.string().optional(),
        website: z.string().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        await createContractor(input as any);
        return { success: true };
      }),
    /** Update a contractor */
    updateContractor: protectedProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().optional(),
        shortName: z.string().optional(),
        contactName: z.string().optional(),
        contactEmail: z.string().optional(),
        contactPhone: z.string().optional(),
        address: z.string().optional(),
        city: z.string().optional(),
        state: z.string().optional(),
        zipCode: z.string().optional(),
        website: z.string().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateContractor(id, data as any);
        return { success: true };
      }),
    /** List onboarding packages for current user */
    packages: protectedProcedure.query(async ({ ctx }) => {
      const packages = await getOnboardingPackages(ctx.user.id);
      // Enrich with contractor name
      const enriched = await Promise.all(packages.map(async (pkg) => {
        const contractor = await getContractorById(pkg.contractorId);
        return { ...pkg, contractorName: contractor?.name || "Unknown" };
      }));
      return enriched;
    }),
    /** Get a single onboarding package with its forms */
    package: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const pkg = await getOnboardingPackageById(input.id);
        if (!pkg) return null;
        const forms = await getOnboardingForms(input.id);
        const contractor = await getContractorById(pkg.contractorId);
        return { ...pkg, forms, contractorName: contractor?.name || "Unknown" };
      }),
    /** Create a new onboarding package */
    createPackage: protectedProcedure
      .input(z.object({
        contractorId: z.number(),
        jobTitle: z.string().optional(),
        jobLocation: z.string().optional(),
        dispatchLocal: z.number().optional(),
        orientationDate: z.string().optional(),
        orientationTime: z.string().optional(),
        orientationLocation: z.string().optional(),
        paperworkDeadline: z.string().optional(),
        drugTestDeadline: z.string().optional(),
        checklist: z.string().optional(),
        whatToBring: z.string().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await createOnboardingPackage({ ...input, userId: ctx.user.id, status: "pending" } as any);
        return { success: true };
      }),
    /** Update an onboarding package */
    updatePackage: protectedProcedure
      .input(z.object({
        id: z.number(),
        status: z.string().optional(),
        orientationDate: z.string().optional(),
        orientationTime: z.string().optional(),
        orientationLocation: z.string().optional(),
        paperworkDeadline: z.string().optional(),
        drugTestDeadline: z.string().optional(),
        checklist: z.string().optional(),
        whatToBring: z.string().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateOnboardingPackage(id, data as any);
        return { success: true };
      }),
    /** Add a form to an onboarding package */
    addForm: protectedProcedure
      .input(z.object({
        packageId: z.number(),
        formName: z.string(),
        formType: z.string().optional(),
        formNumber: z.string().optional(),
        partLabel: z.string().optional(),
        isOptional: z.boolean().optional(),
        externalUrl: z.string().optional(),
        envelopeId: z.string().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        await createOnboardingForm({ ...input, userId: ctx.user.id, status: "pending" } as any);
        return { success: true };
      }),
    /** Update a form status */
    updateForm: protectedProcedure
      .input(z.object({
        id: z.number(),
        status: z.string().optional(),
        fieldMapping: z.string().optional(),
        notes: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateOnboardingForm(id, data as any);
        return { success: true };
      }),
    /** Get auto-fill data for a specific form template */
    autoFillForm: protectedProcedure
      .input(z.object({ templateId: z.number() }))
      .query(async ({ ctx, input }) => {
        const template = await getFormTemplateById(input.templateId);
        if (!template) return { success: false, message: "Template not found" };
        const profile = await getUserProfile(ctx.user.id);
        if (!profile) return { success: false, message: "No profile data. Fill in Dashboard first." };
        const mapping = template.autoFillMapping ? JSON.parse(template.autoFillMapping as string) : {};
        const profileData: any = {
          fullName: [profile.firstName, profile.lastName].filter(Boolean).join(" "),
          firstName: profile.firstName || "",
          lastName: profile.lastName || "",
          homeLocal: profile.homeLocal?.toString() || "",
          cardNumber: profile.cardNumber || "",
          classification: profile.classification || "",
          email: profile.email || "",
          phone: profile.phone || "",
          currentDate: new Date().toLocaleDateString("en-US"),
          streetAddress: (profile as any).streetAddress || "",
          city: (profile as any).city || "",
          state: (profile as any).state || "",
          zipCode: (profile as any).zipCode || "",
          ssnLast4: (profile as any).ssnLast4 || "",
          cdlNumber: profile.cdlNumber || "",
          cdlState: profile.cdlState || "",
          cdlExpiration: profile.cdlExpiration || "",
          dateOfBirth: (profile as any).dateOfBirth || "",
        };
        const filledFields: Record<string, string> = {};
        for (const [formField, profileField] of Object.entries(mapping)) {
          filledFields[formField] = profileData[profileField as string] || "";
        }
        return { success: true, templateName: template.templateName, filledFields };
      }),
    /** List all form templates */
    templates: protectedProcedure
      .input(z.object({ category: z.string().optional() }).optional())
      .query(async ({ input }) => {
        return getFormTemplates(input?.category);
      }),
  }),

  // ==================== JOB CALL AUTOMATION ====================
  automation: router({
    /** Get user's job call preferences */
    getPreferences: protectedProcedure.query(async ({ ctx }) => {
      return getUserPreferences(ctx.user.id);
    }),
    /** Save/update job call preferences */
    savePreferences: protectedProcedure
      .input(z.object({
        classifications: z.string().optional(),
        minWage: z.number().optional(),
        preferredWage: z.number().optional(),
        preferredSchedules: z.string().optional(),
        excludeSchedules: z.string().optional(),
        preferredStates: z.string().optional(),
        excludeStates: z.string().optional(),
        maxDistanceMiles: z.number().optional(),
        preferredContractors: z.string().optional(),
        excludeContractors: z.string().optional(),
        requiresCdl: z.boolean().optional(),
        requiresDrugScreen: z.boolean().optional(),
        autoApplyEnabled: z.boolean().optional(),
        autoApplyMinWage: z.number().optional(),
        autoApplyClassifications: z.string().optional(),
        autoApplyLocals: z.string().optional(),
        requiresApproval: z.boolean().optional(),
        priorityOnly: z.boolean().optional(),
        instantNotify: z.boolean().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        return upsertPreferences(ctx.user.id, input);
      }),
    /** Get all applications for the user */
    applications: protectedProcedure
      .input(z.object({ status: z.string().optional() }).optional())
      .query(async ({ ctx, input }) => {
        return getUserApplications(ctx.user.id, input?.status);
      }),
    /** Get queued applications awaiting approval */
    queue: protectedProcedure.query(async ({ ctx }) => {
      return getQueuedApplications(ctx.user.id);
    }),
    /** Get application stats */
    stats: protectedProcedure.query(async ({ ctx }) => {
      return getApplicationStats(ctx.user.id);
    }),
    /** Approve a queued application (triggers apply) */
    approve: protectedProcedure
      .input(z.object({ applicationId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        return approveApplication(input.applicationId, ctx.user.id);
      }),
    /** Decline a matched/queued application */
    decline: protectedProcedure
      .input(z.object({ applicationId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        return declineApplication(input.applicationId, ctx.user.id);
      }),
    /** Accept a call (mark as got the job) */
    accept: protectedProcedure
      .input(z.object({ applicationId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        return acceptCall(input.applicationId, ctx.user.id);
      }),
    /** Manually apply to a specific application */
    applyToCall: protectedProcedure
      .input(z.object({ applicationId: z.number() }))
      .mutation(async ({ ctx, input }) => {
        return applyToCall(input.applicationId);
      }),
  }),
});
export type AppRouter = typeof appRouter;
