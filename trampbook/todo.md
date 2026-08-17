# IBEW Tramp Guide PWA - TODO

## Phase 1: PWA Infrastructure
- [x] Create web app manifest (manifest.webmanifest) with app name, icons, theme colors, display: standalone
- [x] Generate PWA icons (multiple sizes: 192x192, 512x512, maskable)
- [x] Create service worker with offline caching strategy (cache-first for static assets, network-first for API)
- [x] Register service worker (registered in index.html)
- [x] Add manifest link and meta tags to index.html (theme-color, apple-touch-icon, etc.)
- [x] Add iOS-specific PWA meta tags (apple-mobile-web-app-capable, status-bar-style)
- [x] Add "Install App" prompt/banner for eligible devices (PWAInstallPrompt.tsx)

## Phase 2: Voice Features ("Hey SLIM" + STT + TTS)
- [ ] Implement Web Speech API continuous listening for wake word "Hey SLIM"
- [x] Create VoiceActivation component with mic permission handling (SpeechInput.tsx)
- [ ] On wake word detection, navigate to AI Assistant and activate chat input
- [x] Add visual indicator when voice listening is active
- [x] Add voice settings toggle in app (Preferences page)
- [x] Add speech-to-text input on AI Assistant (speak questions hands-free)
- [x] Add text-to-speech for AI responses (read answers aloud) (useTextToSpeech.ts)
- [x] Add TTS toggle in AI Assistant settings

## Phase 2b: RAG Context Injection
- [x] Build context retrieval from locals database for AI queries (ragSystem.ts, aiContext.ts)
- [x] Build context retrieval from active job calls for AI queries
- [x] Inject relevant context into AI prompts before sending to LLM
- [x] Improve AI responses with real-time data awareness

## Phase 3: Push Notifications
- [x] Add push notification subscription endpoint to server (Web Push API) (webPush.ts)
- [x] Store push subscriptions in database (push_subscriptions table in schema)
- [x] Integrate push sending into jobCallsNotifier (sendPushNotification after scrape)
- [x] Add notification permission request UI in the app (AutoPushSubscribe, PushNotificationPopup)
- [x] Handle push events in service worker (show notification with job call details)
- [x] Add click handler to open app from push notification

## Phase 4: Mobile-First UI Optimization
- [x] Ensure all pages render well on mobile viewport (320px-428px)
- [x] Add touch-friendly tap targets (min 44px)
- [ ] Add pull-to-refresh gesture on Job Calls page
- [x] Bottom navigation bar for mobile (easier thumb reach) (MobileBottomNav.tsx)
- [x] Splash screen for PWA launch

## Phase 5: Database Seeding & Scraper
- [x] Seed locals data from locals_data.json into database (seed-locals.mjs)
- [x] Run initial job board scrape to populate job_postings (jobCallsScraper.ts)
- [x] Verify twice-daily scheduler is running correctly (jobCallsScheduler.ts)

## Phase 6: Cloud Computer Deployment
- [x] Build production bundle (vite build + esbuild in package.json)
- [x] Deploy config (nginx-ibewtrampguide.conf, deploy-webhook.js)
- [ ] Open firewall port for HTTPS access
- [ ] Test PWA install from phone browser
- [ ] Test voice activation on mobile device

## Phase 7: Code Quality (Added 2026-07-22)
- [x] Fix all 65 TypeScript compilation errors (tsc --noEmit now passes clean)
- [x] Create missing server/storage.ts S3 storage module
- [x] Add web-push type declarations
- [x] Fix ScrapeResult type mismatch between scraper and DB modules
- [x] Add null-safety checks in ragFullLoader
- [ ] Fix 32 pre-existing test failures (tests mock old Supabase REST API, code migrated to Drizzle ORM)
- [ ] Consider splitting routers.ts (1377 lines) into domain-specific router files
