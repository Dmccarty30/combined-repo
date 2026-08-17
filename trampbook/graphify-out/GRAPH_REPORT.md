# Graph Report - .  (2026-07-25)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 2059 nodes · 4053 edges · 215 communities (112 shown, 103 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 13 edges (avg confidence: 0.66)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `871a67ce`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- scrapers/utils.ts
- cn
- ComponentShowcase.tsx
- aiDualBackend.ts
- routers.ts
- sidebar.tsx
- schema.ts
- actionEngine.ts
- App.tsx
- useAuth
- crawl4ai_extract.py
- jobCallsScraper.ts
- LocalDetailPanel.tsx
- context.ts
- stormMonitor.ts
- compilerOptions
- react
- alert-dialog.tsx
- tavily_search.py
- lib/utils.ts
- jobCallsScheduler.ts
- jobCallsNotifier.ts
- aiContext.ts
- emailService.ts
- jobCallAutomation.ts
- _core/index.ts
- bulk_enrich.py
- scrapeAllIBEWLocals.mjs
- authService.ts
- ragSystem.ts
- dependencies
- compilerOptions
- scraper.ts
- menubar.tsx
- wageSheetOCR.ts
- components.json
- main
- smsGateway.ts
- devDependencies
- AIAssistant.tsx
- dropdown-menu.tsx
- Dashboard.tsx
- Preferences.tsx
- carousel.tsx
- scrapeCBAPDFs.mjs
- bookSignApproval.ts
- ragLoader.mjs
- resume-cba-upload.mjs
- run-wage-ocr.mjs
- sanitize_and_merge.py
- Map.tsx
- download-cbas-rag.mjs
- bucket_counts
- locals_by_bucket
- form.tsx
- manifest.json
- package.json
- chart.tsx
- ragFullLoader.ts
- upload-apprenticeship-rag.mjs
- extract_wage_sheets.py
- ocr_extract.py
- card.tsx
- extractAndUploadCBAs.mjs
- scripts
- clean_merge.py
- webSearch.ts
- errors.ts
- missingLocalsSchema.ts
- test-rag-search.mjs
- analyze-all-boards.ts
- ErrorBoundary.tsx
- toggle-group.tsx
- Automation.tsx
- label_convention
- hireOnEmail.ts
- models.ts
- scoring_rules
- compute_criteria_hash.py
- rebuild_gold_v2.py
- buildCBADatabase.ts
- LocalCard.tsx
- LocalCardMobile.tsx
- alert.tsx
- VoiceActivation.tsx
- AdminDocuments.tsx
- MyInfo.tsx
- debug-parsers.ts
- deploy-webhook.js
- forbidden_sentinels
- probe_catalog_signal.py
- scrapeWageData.ts
- geocodeLocals.ts
- web-push.d.ts
- uploadPayScalesToRAG
- seed-locals.mjs
- PWAInstallPrompt.tsx
- previous_versions
- fetch
- seed_p0_queue.py
- run-migration.cjs
- bulkUploadRAG.ts
- server/index.ts
- storage.ts
- upload-raw-wage-rag.mjs
- sw.js
- freeze_gold_html_v3.py
- run-migration.mjs
- checkZeroLocals.mjs
- listLocals.mjs
- twilioSms.test.ts
- upload-locals-to-rag.mjs
- add
- axios
- bcryptjs
- class-variance-authority
- clsx
- cmdk
- cookie
- date-fns
- dotenv
- drizzle-kit
- drizzle-orm
- embla-carousel-react
- esbuild
- @hookform/resolvers
- input-otp
- jose
- jsdom
- libphonenumber-js
- lucide-react
- multer
- mysql2
- nanoid
- next-themes
- nodemailer
- pdf-parse
- pg
- @radix-ui/react-accordion
- @radix-ui/react-alert-dialog
- @radix-ui/react-aspect-ratio
- @radix-ui/react-checkbox
- @radix-ui/react-collapsible
- @radix-ui/react-context-menu
- @radix-ui/react-dialog
- @radix-ui/react-dropdown-menu
- @radix-ui/react-hover-card
- @radix-ui/react-label
- @radix-ui/react-menubar
- @radix-ui/react-navigation-menu
- @radix-ui/react-popover
- @radix-ui/react-progress
- @radix-ui/react-scroll-area
- @radix-ui/react-select
- @radix-ui/react-separator
- @radix-ui/react-slider
- @radix-ui/react-slot
- @radix-ui/react-switch
- @radix-ui/react-tabs
- @radix-ui/react-toggle
- @radix-ui/react-toggle-group
- @radix-ui/react-tooltip
- react-day-picker
- react-dom
- react-resizable-panels
- react-router-dom
- recharts
- resend
- sharp
- sonner
- streamdown
- superjson
- tailwind-merge
- @tanstack/react-query
- tesseract.js
- @trpc/client
- @trpc/react-query
- @types/multer
- @types/nodemailer
- vaul
- web-push
- wouter
- zod
- pnpm
- cheerio
- tailwindcss
- @tailwindcss/typography
- @tailwindcss/vite
- tsx
- @types/bcryptjs
- @types/google.maps
- @types/node
- @types/react
- @types/react-dom
- typescript
- vite
- @vitejs/plugin-react
- genSession.mjs
- cookie.d.ts
- scraperStatus.test.ts
- watchList.test.ts
- vitest.config.ts
- ibew-tramp-workbook-pwa

## God Nodes (most connected - your core abstractions)
1. `cn()` - 276 edges
2. `getDb()` - 124 edges
3. `useAuth()` - 34 edges
4. `startServer()` - 32 edges
5. `scrapeLocalJobCalls()` - 29 edges
6. `clean()` - 23 edges
7. `react` - 20 edges
8. `registerAuthRoutes()` - 19 edges
9. `makeCall()` - 19 edges
10. `trpc` - 18 edges

## Surprising Connections (you probably didn't know these)
- `main()` --calls--> `getAllLocals()`  [EXTRACTED]
  analyze-all-boards.ts → server/db.ts
- `StatusBadge()` --indirect_call--> `Calendar()`  [INFERRED]
  client/src/pages/Onboarding.tsx → client/src/components/ui/calendar.tsx
- `CalendarDayButton()` --references--> `react`  [EXTRACTED]
  client/src/components/ui/calendar.tsx → package.json
- `useCarousel()` --references--> `react`  [EXTRACTED]
  client/src/components/ui/carousel.tsx → package.json
- `Carousel()` --references--> `react`  [EXTRACTED]
  client/src/components/ui/carousel.tsx → package.json

## Import Cycles
- None detected.

## Communities (215 total, 103 thin omitted)

### Community 0 - "scrapers/utils.ts"
Cohesion: 0.06
Nodes (70): Board, __dirname, __filename, HTML_DIR, main(), MANIFEST, OUT_DIR, pickParser() (+62 more)

### Community 1 - "cn"
Cohesion: 0.04
Nodes (69): ButtonGroup(), ButtonGroupSeparator(), ButtonGroupText(), buttonGroupVariants, ContextMenu(), ContextMenuCheckboxItem(), ContextMenuContent(), ContextMenuItem() (+61 more)

### Community 2 - "ComponentShowcase.tsx"
Cohesion: 0.05
Nodes (55): Accordion(), AccordionContent(), AccordionItem(), AccordionTrigger(), AspectRatio(), Breadcrumb(), BreadcrumbEllipsis(), BreadcrumbItem() (+47 more)

### Community 3 - "aiDualBackend.ts"
Cohesion: 0.05
Nodes (57): ActiveBackend, aiChat(), aiChatStream(), aiGenerate(), AIResponse, analyzeJobCalls(), cloudChat(), generateApiKey() (+49 more)

### Community 4 - "routers.ts"
Cohesion: 0.07
Nodes (57): InsertContractor, InsertJobPosting, InsertOnboardingForm, InsertOnboardingPackage, InsertScrapeResult, InsertUserBookSigning, InsertUserProfile, userBookSignings (+49 more)

### Community 5 - "sidebar.tsx"
Cohesion: 0.06
Nodes (48): DashboardLayoutContent(), DashboardLayoutContentProps, menuItems, DashboardLayoutSkeleton(), Avatar(), AvatarFallback(), AvatarImage(), DropdownMenu() (+40 more)

### Community 6 - "schema.ts"
Cohesion: 0.04
Nodes (50): ApiKey, apiKeys, ChatMessage, Contractor, contractors, Conversation, conversations, FormTemplate (+42 more)

### Community 7 - "actionEngine.ts"
Cohesion: 0.09
Nodes (36): ActionResult, executeToolCall(), executeToolChain(), ExecutionPlan, getActionStats(), getActionTitle(), getUserActions(), PreflightResult (+28 more)

### Community 8 - "App.tsx"
Cohesion: 0.05
Nodes (15): MobileBottomNav(), NAV_ITEMS, SlimChatWidget(), Toaster(), Theme, ThemeContext, ThemeContextType, ThemeProvider() (+7 more)

### Community 9 - "useAuth"
Cohesion: 0.08
Nodes (27): ALL_BOOKS, BookOption, BookSignSelector(), BookType, Props, DashboardLayout(), FormPreFillPanel(), FormPreFillPanelProps (+19 more)

### Community 10 - "crawl4ai_extract.py"
Cohesion: 0.08
Nodes (37): _assess_confidence(), build_extraction_result(), check_quality_gates(), choose_strategy(), crawl_page(), _extract_field(), extract_patterns(), _extract_phone_with_context() (+29 more)

### Community 11 - "jobCallsScraper.ts"
Cohesion: 0.19
Nodes (38): clean(), deduplicateJobCalls(), detectSiteType(), extractClassification(), extractContractor(), extractDuration(), extractLocation(), extractNumCalls() (+30 more)

### Community 12 - "LocalDetailPanel.tsx"
Cohesion: 0.10
Nodes (23): isUrl(), LinkRenderer(), makeHref(), Props, extractFirstUrl(), isUnionActiveForm(), LocalDetailPanel(), Props (+15 more)

### Community 13 - "context.ts"
Cohesion: 0.09
Nodes (11): User, AuthenticatedUser, CookieCall, TrpcContext, adminProcedure, protectedProcedure, requireUser, t (+3 more)

### Community 14 - "stormMonitor.ts"
Cohesion: 0.10
Nodes (28): userProfiles, sendStormAlertEmail(), addStormUrl(), changeLog, checkPage(), CompanyContact, fetchPageContent(), forceStormCheck() (+20 more)

### Community 15 - "compilerOptions"
Cohesion: 0.07
Nodes (30): build, client/src/**/*, dist, dom, dom.iterable, esnext, node, node_modules (+22 more)

### Community 16 - "react"
Cohesion: 0.08
Nodes (24): ChartContainer(), Command(), CommandDialog(), CommandEmpty(), CommandGroup(), CommandInput(), CommandItem(), CommandList() (+16 more)

### Community 17 - "alert-dialog.tsx"
Cohesion: 0.11
Nodes (20): AlertDialogAction(), AlertDialogCancel(), AlertDialogContent(), AlertDialogDescription(), AlertDialogFooter(), AlertDialogHeader(), AlertDialogOverlay(), AlertDialogTitle() (+12 more)

### Community 18 - "tavily_search.py"
Cohesion: 0.13
Nodes (26): build_worklist(), classify_domain(), expand_query(), filter_result(), find_tvly(), is_official_domain(), load_json(), main() (+18 more)

### Community 19 - "lib/utils.ts"
Cohesion: 0.13
Nodes (19): AIChatBox(), AIChatBoxProps, Message, Badge(), badgeVariants, useDialogComposition(), InputGroup(), InputGroupAddon() (+11 more)

### Community 20 - "jobCallsScheduler.ts"
Cohesion: 0.13
Nodes (21): jobPostings, locals, scrapeResults, processApprovedApplications(), getLastScrapeRun(), getLocalsByNumbers(), getLocalsWithJobBoards(), getPerLocalScrapeStatus() (+13 more)

### Community 21 - "jobCallsNotifier.ts"
Cohesion: 0.13
Nodes (23): notifications, pushSubscriptions, users, getUserProfile(), getUnreadCount(), getUnreadNotifications(), getUserNotifications(), markAllAsRead() (+15 more)

### Community 22 - "aiContext.ts"
Cohesion: 0.12
Nodes (22): buildAIContext(), CBA_KEYWORDS, CDL_KEYWORDS, CLASSIFICATION_KEYWORDS, CONTACT_KEYWORDS, ContextResult, extractLocalNumbers(), getJobCallsContext() (+14 more)

### Community 23 - "emailService.ts"
Cohesion: 0.15
Nodes (14): registerTool(), ToolResult, UserProfile, getTransporter(), isEmailConfigured(), JobCallEmailData, sendEmail(), SendEmailResult (+6 more)

### Community 24 - "jobCallAutomation.ts"
Cohesion: 0.13
Nodes (21): jobCallApplications, jobCallPreferences, acceptCall(), applyToCall(), approveApplication(), declineApplication(), getApplicationStats(), getPreferences() (+13 more)

### Community 25 - "_core/index.ts"
Cohesion: 0.18
Nodes (17): express, express, getAgentSystemPrompt(), parseToolCalls(), buildAugmentedPrompt(), buildApprovalPageHtml(), createContext(), findAvailablePort() (+9 more)

### Community 26 - "bulk_enrich.py"
Cohesion: 0.25
Nodes (19): Pattern, crawl4ai_fallback(), discover_website(), domain_of(), extract_from_corpus(), extract_urls(), is_probable_local_site(), main() (+11 more)

### Community 27 - "scrapeAllIBEWLocals.mjs"
Cohesion: 0.22
Nodes (19): ALL_STATES, chunkText(), __dirname, fetchAllLocalsByState(), fetchHTML(), fetchJSON(), fetchLocalInfo(), fetchLocalTradeClasses() (+11 more)

### Community 28 - "authService.ts"
Cohesion: 0.18
Nodes (18): authCredentials, authenticateFromCookie(), createSessionToken(), generateInviteCode(), generateToken(), getDatabase(), getJwtSecret(), inviteCodes (+10 more)

### Community 29 - "ragSystem.ts"
Cohesion: 0.18
Nodes (17): ragRouter, SEED_DOCUMENTS, SeedDocument, addDocument(), chunkText(), cosineSimilarity(), deleteDocument(), DocumentChunk (+9 more)

### Community 30 - "dependencies"
Cohesion: 0.11
Nodes (19): @aws-sdk/client-s3, @aws-sdk/s3-request-presigner, framer-motion, dependencies, @aws-sdk/client-s3, @aws-sdk/s3-request-presigner, framer-motion, @radix-ui/react-avatar (+11 more)

### Community 31 - "compilerOptions"
Cohesion: 0.11
Nodes (17): ES2023, vite.config.ts, compilerOptions, allowImportingTsExtensions, isolatedModules, lib, module, moduleDetection (+9 more)

### Community 32 - "scraper.ts"
Cohesion: 0.20
Nodes (13): createScrapeResult(), upsertJobPosting(), detectParserFromUrl(), extractGeneric(), extractJobPostings(), extractUrlFromText(), fetchPage(), JobPosting (+5 more)

### Community 33 - "menubar.tsx"
Cohesion: 0.12
Nodes (12): Menubar(), MenubarCheckboxItem(), MenubarContent(), MenubarItem(), MenubarLabel(), MenubarMenu(), MenubarRadioItem(), MenubarSeparator() (+4 more)

### Community 34 - "wageSheetOCR.ts"
Cohesion: 0.18
Nodes (15): ClassificationRate, ContractInfo, DOWNLOAD_DIR, downloadWageSheet(), execAsync, EXTRACTED_DIR, ExtractedWageData, extractPdfText() (+7 more)

### Community 35 - "components.json"
Cohesion: 0.12
Nodes (15): aliases, components, hooks, lib, ui, utils, rsc, $schema (+7 more)

### Community 36 - "main"
Cohesion: 0.23
Nodes (15): aggregate_per_local(), clean_data(), export_csv(), export_json(), export_report(), load_jsonl(), main(), Path (+7 more)

### Community 37 - "smsGateway.ts"
Cohesion: 0.20
Nodes (15): CARRIER_GATEWAYS, CARRIER_OPTIONS, detectCarrier(), getSmsTransporter(), isSmsGatewayConfigured(), lookupCarrierOnline(), normalizeCarrierName(), normalizePhoneNumber() (+7 more)

### Community 38 - "devDependencies"
Cohesion: 0.13
Nodes (15): autoprefixer, @builder.io/vite-plugin-jsx-loc, devDependencies, autoprefixer, @builder.io/vite-plugin-jsx-loc, postcss, prettier, tw-animate-css (+7 more)

### Community 39 - "AIAssistant.tsx"
Cohesion: 0.19
Nodes (11): SpeechInput, SpeechInputHandle, SpeechInputProps, AgentAction, StreamingMessage, useStreamingChat(), UseStreamingChatOptions, TTSOptions (+3 more)

### Community 40 - "dropdown-menu.tsx"
Cohesion: 0.13
Nodes (10): DropdownMenuCheckboxItem(), DropdownMenuContent(), DropdownMenuItem(), DropdownMenuLabel(), DropdownMenuRadioItem(), DropdownMenuSeparator(), DropdownMenuShortcut(), DropdownMenuSubContent() (+2 more)

### Community 41 - "Dashboard.tsx"
Cohesion: 0.14
Nodes (7): JobCall, WatchedLocal, CLASSIFICATIONS, CREDENTIAL_TYPES, CredentialUploader(), Dashboard(), US_STATES

### Community 42 - "Preferences.tsx"
Cohesion: 0.22
Nodes (7): AutoPushSubscribe(), PushNotificationPopup(), PushPermissionState, urlBase64ToUint8Array(), usePushNotifications(), Preferences(), Notification

### Community 43 - "carousel.tsx"
Cohesion: 0.20
Nodes (13): Carousel(), CarouselApi, CarouselContent(), CarouselContext, CarouselContextProps, CarouselItem(), CarouselNext(), CarouselOptions (+5 more)

### Community 44 - "scrapeCBAPDFs.mjs"
Cohesion: 0.26
Nodes (13): downloadPDF(), fetchWithTimeout(), getPageLinks(), isCBARelatedPDF(), isPDFLink(), isRelevantLink(), LOCALS, main() (+5 more)

### Community 45 - "bookSignApproval.ts"
Cohesion: 0.22
Nodes (13): approveBookSign(), BookSignRequest, buildConfirmationEmail(), buildPreviewEmail(), composeBookSignEmail(), composeGenericBookSignEmail(), composeLocal222Email(), generateApprovalToken() (+5 more)

### Community 46 - "ragLoader.mjs"
Cohesion: 0.40
Nodes (12): chunkText(), documentExists(), generateEmbedding(), getPool(), insertDocument(), loadCBAFromFile(), loadClassificationsAndWages(), loadGlovingVsSticking() (+4 more)

### Community 47 - "resume-cba-upload.mjs"
Cohesion: 0.27
Nodes (12): chunkText(), downloadPDF(), env, envContent, envPath, extractText(), generateEmbedding(), getConnection() (+4 more)

### Community 48 - "run-wage-ocr.mjs"
Cohesion: 0.27
Nodes (12): __dirname, DOWNLOAD_DIR, downloadWageSheet(), execAsync, EXTRACTED_DIR, extractPdfText(), formatForRAG(), main() (+4 more)

### Community 49 - "sanitize_and_merge.py"
Cohesion: 0.31
Nodes (12): clean_text(), clean_url_field(), domain(), fill_rates(), is_empty(), load_results(), looks_noisy(), main() (+4 more)

### Community 50 - "Map.tsx"
Cohesion: 0.23
Nodes (9): loadMapScript(), MapView(), MapViewProps, Window, TimerResponse, UseCompositionOptions, UseCompositionReturn, noop (+1 more)

### Community 51 - "download-cbas-rag.mjs"
Cohesion: 0.26
Nodes (11): cbas, chunkText(), downloadPDF(), env, envContent, envPath, extractTextFromPDF(), generateEmbedding() (+3 more)

### Community 52 - "bucket_counts"
Cohesion: 0.17
Nodes (12): bucket_counts, Custom_Static, Custom_WordPress, Empty_control, Google_Sheets, UnionActive_easy, UnionActive_hard, UnionWorx_holdout (+4 more)

### Community 53 - "locals_by_bucket"
Cohesion: 0.17
Nodes (12): locals_by_bucket, Custom_Static, Custom_WordPress, Empty_control, Google_Sheets, UnionActive_easy, UnionActive_hard, UnionWorx_holdout (+4 more)

### Community 54 - "form.tsx"
Cohesion: 0.25
Nodes (9): FormControl(), FormDescription(), FormFieldContext, FormFieldContextValue, FormItemContext, FormItemContextValue, FormLabel(), FormMessage() (+1 more)

### Community 55 - "manifest.json"
Cohesion: 0.18
Nodes (10): actual_size, boards, created_at, fabrication_fix, holdout_locals, selection_rationale, source_catalog, target_size (+2 more)

### Community 56 - "package.json"
Cohesion: 0.18
Nodes (10): license, name, tailwindcss>nanoid, packageManager, wouter@3.7.1, pnpm, overrides, patchedDependencies (+2 more)

### Community 57 - "chart.tsx"
Cohesion: 0.29
Nodes (8): ChartConfig, ChartContext, ChartContextProps, ChartLegendContent(), ChartTooltipContent(), getPayloadConfigFromPayload(), THEMES, useChart()

### Community 58 - "ragFullLoader.ts"
Cohesion: 0.49
Nodes (9): chunkText(), insertDocument(), loadCBADocuments(), loadConstitutionAndPortability(), loadGlovingStickingGuide(), loadLocalsFromDB(), loadSafetyDocuments(), loadStormAgreementDetailed() (+1 more)

### Community 59 - "upload-apprenticeship-rag.mjs"
Cohesion: 0.29
Nodes (9): APPRENTICESHIP_DOCS, chunkText(), env, envContent, generateEmbedding(), getConn(), LOCAL_160_DOCS, main() (+1 more)

### Community 60 - "extract_wage_sheets.py"
Cohesion: 0.31
Nodes (9): extract_from_image(), get_image_files(), get_local_number(), main(), Path, IBEW Wage Sheet Image → JSON Extractor =======================================, Extract the local number from a filename like 'local_42.jpeg' → '42'., Get all image files in the directory, sorted by local number. (+1 more)

### Community 61 - "ocr_extract.py"
Cohesion: 0.33
Nodes (9): extract_from_image(), get_image_files(), get_local_number(), main(), Path, IBEW Wage Sheet Image OCR → JSON Extractor =====================================, Extract the local number from a filename like 'local_42.jpeg' → '42'., Get all image files in the directory, sorted by local number. (+1 more)

### Community 62 - "card.tsx"
Cohesion: 0.28
Nodes (7): Card(), CardAction(), CardContent(), CardDescription(), CardFooter(), CardHeader(), CardTitle()

### Community 63 - "extractAndUploadCBAs.mjs"
Cohesion: 0.36
Nodes (8): categorizeDocument(), CBA_INDICATORS, chunkText(), extractPDFText(), generateTitle(), isCBARelated(), main(), NON_CBA_INDICATORS

### Community 64 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, build, check, db:push, dev, format, start, test

### Community 65 - "clean_merge.py"
Cohesion: 0.54
Nodes (7): clean_url(), domain_of(), is_empty(), main(), origin_of(), rates(), website_ok()

### Community 66 - "webSearch.ts"
Cohesion: 0.39
Nodes (6): extractDDGUrl(), parseDuckDuckGoResults(), searchForContext(), SearchResult, stripHtml(), webSearch()

### Community 68 - "missingLocalsSchema.ts"
Cohesion: 0.25
Nodes (7): ExtractionResult, MissingFieldName, MissingFieldTier, MissingLocalsEnrichmentRecord, MissingLocalsWorklistEntry, SearchQueryTemplate, SearchResultCandidate

### Community 69 - "test-rag-search.mjs"
Cohesion: 0.39
Nodes (7): cosineSimilarity(), env, envContent, generateEmbedding(), getConn(), main(), searchRAG()

### Community 70 - "analyze-all-boards.ts"
Cohesion: 0.48
Nodes (6): analyzeBoard(), BoardAnalysis, detectSiteType(), extractPatterns(), fetchPage(), main()

### Community 71 - "ErrorBoundary.tsx"
Cohesion: 0.29
Nodes (3): ErrorBoundary, Props, State

### Community 72 - "toggle-group.tsx"
Cohesion: 0.43
Nodes (5): ToggleGroup(), ToggleGroupContext, ToggleGroupItem(), Toggle(), toggleVariants

### Community 73 - "Automation.tsx"
Cohesion: 0.29
Nodes (6): AutoApplication, AutoApplyStatus, Automation(), CLASSIFICATIONS, Preferences, SCHEDULES

### Community 74 - "label_convention"
Cohesion: 0.29
Nodes (7): label_convention, empty_boolean, empty_number, empty_text, lane, schema, timezone

### Community 75 - "hireOnEmail.ts"
Cohesion: 0.38
Nodes (6): getTransporter(), LoiEmailParams, sendLoiRequestEmail(), sendSignBookEmail(), SignBookEmailParams, SMTP_PORT

### Community 76 - "models.ts"
Cohesion: 0.33
Nodes (6): CAPABILITY_META, getModelById(), MODEL_REGISTRY, ModelCapability, ModelDefinition, PREMIUM_MODEL_IDS

### Community 77 - "scoring_rules"
Cohesion: 0.33
Nodes (6): scoring_rules, exclude_from_competitive_if_authWalled, holdouts_not_competitively_scored, modes, frozen_html, live

### Community 78 - "compute_criteria_hash.py"
Cohesion: 0.53
Nodes (5): compute(), file_blob(), main(), Path, write()

### Community 79 - "rebuild_gold_v2.py"
Cohesion: 0.53
Nodes (5): build_index(), classify_board(), main(), probe_index(), Return (bucket, role) based on url+platform+probe_score.

### Community 80 - "buildCBADatabase.ts"
Cohesion: 0.47
Nodes (5): extractRate(), LocalInfo, main(), STANDARD_AGREEMENT_TEMPLATE(), WageDoc

### Community 81 - "LocalCard.tsx"
Cohesion: 0.60
Nodes (4): isUrl(), LocalCard(), LocalData, renderLinkOrText()

### Community 82 - "LocalCardMobile.tsx"
Cohesion: 0.60
Nodes (4): isUrl(), LocalCardMobile(), LocalData, renderLinkOrText()

### Community 83 - "alert.tsx"
Cohesion: 0.50
Nodes (4): Alert(), AlertDescription(), AlertTitle(), alertVariants

### Community 84 - "VoiceActivation.tsx"
Cohesion: 0.50
Nodes (4): SpeechRecognitionErrorEvent, SpeechRecognitionEvent, VoiceActivation(), WAKE_WORDS

### Community 85 - "AdminDocuments.tsx"
Cohesion: 0.40
Nodes (3): CATEGORIES, Document, RAGStatus

### Community 87 - "debug-parsers.ts"
Cohesion: 0.80
Nodes (4): debug1249(), debug53(), fetchPage(), main()

### Community 88 - "deploy-webhook.js"
Cohesion: 0.50
Nodes (3): deploy(), log(), server

### Community 89 - "forbidden_sentinels"
Cohesion: 0.40
Nodes (5): forbidden_sentinels, N/A, null, TBD, Unknown

### Community 90 - "probe_catalog_signal.py"
Cohesion: 0.70
Nodes (4): ensure_contentonly(), fetch(), main(), score_html()

### Community 91 - "scrapeWageData.ts"
Cohesion: 0.60
Nodes (4): formatWageDocument(), main(), scrapeWageData(), WageData

### Community 92 - "geocodeLocals.ts"
Cohesion: 0.50
Nodes (4): __dirname, __filename, geocode(), main()

### Community 93 - "web-push.d.ts"
Cohesion: 0.40
Nodes (4): PushSubscription, SendNotificationOptions, SendResult, web-push

### Community 94 - "uploadPayScalesToRAG"
Cohesion: 0.60
Nodes (4): formatPayScaleForRAG(), PayScaleEntry, scrapePayScales(), uploadPayScalesToRAG()

### Community 95 - "seed-locals.mjs"
Cohesion: 0.70
Nodes (4): extractJobBoardUrl(), extractUrl(), jsonData, seed()

### Community 97 - "previous_versions"
Cohesion: 0.50
Nodes (4): previous_versions, v2026-07-22, v2026-07-22-v2, v2026-07-22-v3-draft

### Community 98 - "fetch"
Cohesion: 0.67
Nodes (3): fetch(), main(), Return status, headers, body, final_url, used_insecure.

### Community 99 - "seed_p0_queue.py"
Cohesion: 1.00
Nodes (3): main(), now(), task()

### Community 101 - "bulkUploadRAG.ts"
Cohesion: 0.67
Nodes (3): chunkText(), main(), RAGDocument

### Community 103 - "storage.ts"
Cohesion: 0.83
Nodes (3): getS3Client(), storageGetSignedUrl(), storagePut()

### Community 104 - "upload-raw-wage-rag.mjs"
Cohesion: 0.83
Nodes (3): chunkText(), generateEmbedding(), main()

## Knowledge Gaps
- **530 isolated node(s):** `BoardAnalysis`, `STATIC_ASSETS`, `UseAuthOptions`, `AIChatBoxProps`, `BookType` (+525 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **103 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `dependencies` connect `dependencies` to `jose`, `libphonenumber-js`, `lucide-react`, `multer`, `mysql2`, `nanoid`, `next-themes`, `nodemailer`, `pdf-parse`, `pg`, `@radix-ui/react-accordion`, `@radix-ui/react-alert-dialog`, `@radix-ui/react-aspect-ratio`, `@radix-ui/react-checkbox`, `@radix-ui/react-collapsible`, `@radix-ui/react-context-menu`, `@radix-ui/react-dialog`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-hover-card`, `@radix-ui/react-label`, `@radix-ui/react-menubar`, `_core/index.ts`, `@radix-ui/react-navigation-menu`, `@radix-ui/react-popover`, `@radix-ui/react-progress`, `@radix-ui/react-scroll-area`, `@radix-ui/react-select`, `@radix-ui/react-separator`, `@radix-ui/react-slider`, `@radix-ui/react-slot`, `@radix-ui/react-switch`, `@radix-ui/react-tabs`, `@radix-ui/react-toggle`, `@radix-ui/react-toggle-group`, `@radix-ui/react-tooltip`, `react-day-picker`, `react-dom`, `react-resizable-panels`, `react-router-dom`, `recharts`, `resend`, `sharp`, `sonner`, `streamdown`, `superjson`, `tailwind-merge`, `@tanstack/react-query`, `tesseract.js`, `@trpc/client`, `@trpc/react-query`, `@types/multer`, `@types/nodemailer`, `package.json`, `vaul`, `web-push`, `wouter`, `cheerio`, `zod`, `react`, `axios`, `bcryptjs`, `class-variance-authority`, `clsx`, `cmdk`, `cookie`, `date-fns`, `dotenv`, `drizzle-orm`, `embla-carousel-react`, `@hookform/resolvers`, `input-otp`?**
  _High betweenness centrality (0.186) - this node is a cross-community bridge._
- **Why does `cn()` connect `cn` to `menubar.tsx`, `ComponentShowcase.tsx`, `sidebar.tsx`, `ErrorBoundary.tsx`, `dropdown-menu.tsx`, `toggle-group.tsx`, `carousel.tsx`, `react`, `alert-dialog.tsx`, `Map.tsx`, `alert.tsx`, `lib/utils.ts`, `form.tsx`, `chart.tsx`, `card.tsx`?**
  _High betweenness centrality (0.148) - this node is a cross-community bridge._
- **Why does `express` connect `_core/index.ts` to `authService.ts`, `dependencies`?**
  _High betweenness centrality (0.091) - this node is a cross-community bridge._
- **What connects `BoardAnalysis`, `STATIC_ASSETS`, `UseAuthOptions` to the rest of the system?**
  _530 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `scrapers/utils.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05958485958485959 - nodes in this community are weakly interconnected._
- **Should `cn` be split into smaller, more focused modules?**
  _Cohesion score 0.043697478991596636 - nodes in this community are weakly interconnected._
- **Should `ComponentShowcase.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.04590892262125139 - nodes in this community are weakly interconnected._