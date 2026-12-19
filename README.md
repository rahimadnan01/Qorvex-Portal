# Orbit Student Course Portal

See [live cloud verification and release instructions](DEPLOYMENT.md). The preview command always uses local MongoDB with Cloudinary and email disabled. Use npm run dev for the configured Atlas and Cloudinary connections.

React, Vite, React Router, TanStack Query and Axios on the client. Express, Mongoose, MongoDB, JWT and Cloudinary on the server. All commands run from the project root. Use Node 22 LTS and npm. The local build was also tested on Node 20.20.2.

The npm server scripts load non-secret startup settings from server/runtime.env. Set UV_THREADPOOL_SIZE in the host environment before Node starts to override the default eight workers. Keep credentials in server/.env or the host secret manager. See [login measurements](PERFORMANCE.md) for details.

## Local preview

This workspace already has a local server/.env. Keep it private. ADMIN_EMAIL and ADMIN_PASSWORD are the instructor login. Use a separate browser profile for a student. The generated local account is for development only.

1. On a fresh checkout run `npm ci`, copy server/.env.example to server/.env and set a random JWT_ACCESS_SECRET of at least 32 characters. Set ADMIN_NAME, ADMIN_EMAIL and a unique ADMIN_PASSWORD with a letter and digit, at least 8 characters and up to 72 bytes.
2. Leave MONGODB_URI empty for local development. Run `npm run build` and `npm run preview`. Open http://127.0.0.1:5174/login. The first run downloads MongoDB 7.0.14. The database persists in .local/db. Stop with Ctrl+C before starting another process against this data directory. Use synthetic data only, especially in a synced workspace.
3. For hot reload use `npm run dev` instead and open http://localhost:5173. Vite proxies /api to the API on port 5000. The dev server seeds the local instructor on startup. Changing ADMIN_PASSWORD after seeding does not overwrite the account. Use profile settings to change it.
4. For hosted MongoDB set MONGODB_URI with database name and run `npm run seed:admin` before starting the API. That script requires a configured MongoDB URI. It is safe to repeat. Public registration always creates a student.
5. Set CLOUDINARY_URL on the API for real attachments and file submissions. It must contain the provider key, secret and cloud name. Without it, file uploads report a configuration error. Link-only resources and assignments without attachments work offline. Set SMTP_HOST, SMTP_USER and SMTP_PASS for reset email through port 587. Restart after environment changes.

## Code map

- server/src/app.js mounts /api/v1. Routes register role guards, validators and handlers through the controller factory. Business logic lives in services. Mongoose indexes and schema definitions are in models/index.js.
- server/src/services/auth.js handles access tokens, cookie rotation, replay response, lockout, password changes and reset links.
- services/course.js handles code, approval and open enrollment. work.js and file.js handle resources, assignment versions, review, authenticated uploads and short-lived downloads.
- services/quiz.js and attempt.js handle draft editing, timing, randomized order, autosave, grading, expiry and result release. Publish only after questions are ready. Question editing locks after the first attempt. To publish a revision create another quiz. Unpublishing blocks access during active attempts.
- services/stats.js builds dashboards, activity and the gradebook. CSV includes the current submission grade and best completed quiz score per student. Missing marks are blank. Quiz accuracy counts positive awards, including partial credit on manually graded answers.
- client/src/pages contains the public screens, responsive layouts and course, work and quiz screens. The API client stores bearer tokens in memory and serializes refresh requests. Times use the browser time zone. Set the instructor device to Asia/Karachi. Class dates use calendar days.

## Quiz import

Paste a JSON array or CSV text in Bulk import. Imported correct indices start at zero. The individual visual editor uses numbers starting at one.

```csv
type,text,options,correct,marks,negativeMarks,explanation
single,Which is a JS keyword?,const|hello,0,2,0,const declares a binding
multiple,Select even numbers,1|2|3|4,1|3,4,1,Select both
short,Explain closures,,,5,0,
```

## Verification

Run `npm run lint`, `npm test`, `npm run build`, then `npm run test:browser` with Edge installed. Tests use isolated databases. The file flow uses actual multipart validation and simulated Cloudinary calls. Browser screenshots go to .local. See [manual checks](TESTING.md).

Run `npm run benchmark` separately on an idle machine. It creates 500 synthetic students across ten courses, then sends 50 simultaneous starts, 50 answer saves and 50 submissions for a ten-question quiz over loopback. It asserts all 50 scores. JWT creation and login are outside the timing. The measurements include the local HTTP client and database. They do not measure real student networks, sustained traffic, Atlas or file transfer.

## Deployment checklist

- Set NODE_ENV=production, CLIENT_URL to the exact HTTPS origin without trailing slash, MONGODB_URI, fresh JWT and admin credentials, CLOUDINARY_URL and optional SMTP settings in the host secret manager. Never ship server/.env or .local. Set TRUST_PROXY to the actual number of trusted reverse proxy hops and restrict direct access. Terminate TLS upstream. The production server rejects plain HTTP.
- Run `npm ci`, `npm run build`, `npm run seed:admin`, and `npm start` with SERVE_CLIENT=true for a single origin. Alternatively serve client/dist with SPA fallback and proxy /api/v1 to the API on the same site. Keep VITE_API_URL=/api/v1 unless a different same-site origin is configured. Cross-site cookies are restricted by SameSite=Lax.
- Use the same region for the API and Atlas. Verify indexes, backups, CORS, login rotation, provider limits, signed raw and image downloads, and SMTP on staging. Restrict database network access to approved API hosts. Check memory under parallel multipart uploads. A request can buffer three files in memory.
- Signed-in API requests are limited per account. Autosaves have their own quota. Public routes have separate limits for shared networks. See [limits and Atlas retest](PERFORMANCE.md). Before scaling replicas use a shared rate-limit store and single scheduled worker. Cron checks expiry each minute, with lazy finalization on attempt access. Writes check revisions to prevent stale overwrites.
- Archiving a course intentionally retains coursework and files. Individual resource or assignment deletion removes its assets. There is no permanent course purge endpoint. Multi-document operations and remote asset cleanup are not transactional. Failed cleanup may require provider reconciliation. There is no malware scanner. Treat uploaded code and documents as untrusted.
- Do a staged capacity test with actual class size, geography, Atlas tier and real upload mix before declaring a latency target. This repository does not provision a public deployment.
