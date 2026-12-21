# Webxy Studio Internship Aggregator

React/Vite student-facing internship search with a Node/Express backend, Firebase Authentication/Firestore, scheduled multi-source ingestion, duplicate merging, company submissions, student accounts, and a role-protected admin console. The frontend searches Firestore only. No sample listings are included.

## Run locally

1. Install Node.js 18 or newer.
2. In this directory run `npm install`.
3. Copy `.env.example` to `.env`.
4. Create a Firebase project. Enable **Authentication → Email/Password** and create a Firestore database.
5. Download a Firebase Admin service-account JSON and put the complete JSON on one line in `FIREBASE_SERVICE_ACCOUNT_JSON` in `.env`. Never put this service-account credential in `VITE_*`, source code, or a committed file.
6. Copy the Firebase project's **Web API key** to `VITE_FIREBASE_API_KEY`. This is public Firebase client configuration; Authentication providers and Firestore rules still control access.
7. Add one or more source credentials/board slugs below. Start with public feeds that are enabled by default.
8. Run `npm run dev`. Open the Vite URL, usually `http://localhost:5173`.

Without Firebase server credentials, the app intentionally shows a setup state and does not invent listings. Source adapters run on server startup after a short delay, then once per day by default. Search requests read Firestore; they do not call external job APIs.

## Configure sources

Add credentials in `.env` on the server only. Each API adapter is independent; a failure is recorded in `source_status` and does not stop other adapters.

- **Jooble:** `JOOBLE_API_KEY`. Jooble keys are region-specific; use a key authorized for India.
- **Adzuna:** `ADZUNA_APP_ID` and `ADZUNA_APP_KEY`.
- **JSearch:** `RAPIDAPI_KEY`.
- **Himalayas:** optional `HIMALAYAS_API_KEY`; its public API works without a key. The card links to the Himalayas listing as source and uses its `applicationLink` for Apply.
- **Jobicy:** public feed enabled; requests are limited to at most hourly. Cards preserve the Jobicy source link and attribution.
- **Greenhouse, Lever, Ashby:** set `CAREER_BOARDS_JSON`, for example:

```env
CAREER_BOARDS_JSON='[{"type":"greenhouse","company":"Example Co","token":"exampleco"},{"type":"lever","company":"Another Co","token":"anotherco"},{"type":"ashby","company":"Third Co","token":"thirdco"}]'
```

Use the board slug from the employer's public careers URL. These endpoints return published jobs for the configured companies only.

**Arbeitnow** is disabled until `ARBEITNOW_USAGE_APPROVED=true`, because its current API documentation says commercial integrations should be agreed with the provider. **Remotive is disabled**: its free API terms prohibit using its listings to collect signups/email addresses, which conflicts with this portal's student-account features. Enable it only after arranging an appropriate paid integration and adapting the service to that contract.

Useful source references: [Himalayas API and attribution terms](https://himalayas.app/api), [Jobicy API and fair-use rules](https://github.com/Jobicy/remote-jobs-api), [Arbeitnow API](https://www.arbeitnow.com/blog/job-board-api), [Remotive API terms](https://github.com/remotive-com/remote-jobs-api), [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html), [Ashby Job Postings API](https://developers.ashbyhq.com/docs/public-job-posting-api), and [Jooble REST API docs](https://jooblehelpcenter.freshdesk.com/en/support/solutions/articles/60001448238-rest-api-documentation).

## Firebase access setup

- Firestore collections are server-only. The included `firestore.rules` denies all client reads/writes; the Express server uses Firebase Admin and verifies Firebase ID tokens.
- Users sign in through Firebase Authentication. Student profile, saved listings, recently viewed jobs, and application status are stored below `users/{uid}`.
- To allow an account into the admin console, sign that account in once, copy its UID from Firebase Authentication, then create `admins/{uid}` in Firestore with `{ "active": true }`. Never expose the admin service account in the browser.
- Company submissions are public, rate-limited, HTTPS-link validated, and stored with `status: pending`. They never appear in search until an admin approves them; approval marks them verified.
- Admin-created/approved jobs are labeled verified. API/feed/ATS records stay unverified until an administrator reviews them.

## Data pipeline

Adapters run independently, normalize to a shared schema, validate HTTPS apply links, retain source/apply references, filter to internships and India-eligible or remote opportunities, merge exact and near duplicates, and save active results. The daily refresh marks missing feed/ATS listings inactive only when every enabled source completed successfully. Admin records and approved company submissions are not auto-deactivated by source refresh. Expired deadlines are excluded during Firestore search.

Google Jobs/SerpApi from the earlier single-source prototype is no longer used. Set credentials only for sources you intend to operate.

## Deployment

### Split Vercel frontend + backend host

1. Build the frontend with `npm run build` and deploy the `dist/` directory to Vercel.
2. Deploy this Node app to a persistent Node host (for example, Render, Railway, or Cloud Run). The backend needs outbound HTTPS and persistent scheduled execution; configure Firebase Admin and source secrets there.
3. Set backend `CORS_ORIGINS` to the exact Vercel/site origin(s), comma-separated.
4. Set Vercel `VITE_API_BASE` to the backend API origin ending in `/api`, such as `https://api.example.com/api`, then rebuild/redeploy.
5. Set `VITE_FIREBASE_API_KEY` in Vercel build environment. This public config enables Firebase Auth REST; it is not a secret.
6. Set `REFRESH_INTERVAL_HOURS=24` or a provider-compliant interval. For multiple backend replicas, replace the in-process timer with a single Cloud Scheduler/cron trigger to prevent duplicate refreshes.

### Single Node host

Set `NODE_ENV=production`, Firebase/source variables, run `npm run build`, then `npm start`. Express serves `dist/` and `/api` from the same origin. Keep only one scheduler instance unless refresh is triggered by an external scheduler.

## Known MVP limits

- Job providers often omit stipend, duration, deadlines, eligibility, and skills; missing values remain “Not specified”.
- Resume upload, email alerts, and external generative-AI features are not enabled in this MVP. Skill-based recommendations use the saved profile and collected listing fields locally.
- API quotas are surfaced per source through source status and errors; provider dashboards remain authoritative for billed usage.
- Public feed attribution/link requirements are preserved where documented. Review each provider's latest terms and obtain approval/paid access where required before public/commercial use.
