# Student Portal deployment

## Original live checks

For the newer Atlas latency comparison and the 700-request single-IP run, see [performance results](PERFORMANCE.md).

The API ran on this workstation with MongoDB Atlas and Cloudinary. The test used a random collection prefix and synthetic records in student_portal. It did not seed a permanent administrator, migrate local students or publish a website.

- Atlas index creation, admin seed and login, two student registrations, enrollment by code and membership checks passed.
- A private resource download and both assignment downloads returned HTTP 200. The PDF and uncompressed 6 MiB ZIP matched the uploaded buffers byte for byte. The PDF was a synthetic fixture for transport, not a document rendering test.
- Access was denied for another enrolled student requesting a submission link. After the two-minute validity window, the same signed resource URL returned HTTP 401 while the asset still existed.
- Resubmission retained both previous files. Feedback, review, CSV export and assignment deletion passed. Cleanup completed for all four asset IDs and 11 temporary collections.

| Atlas operation | p50 | p95 | Maximum |
| --- | ---: | ---: | ---: |
| Start | 3932 ms | 4120 ms | 4406 ms |
| Save | 2621 ms | 2835 ms | 3035 ms |
| Submit | 3053 ms | 3714 ms | 3803 ms |

The test created 500 students and ten courses. Fifty students in one course started the same ten-question quiz together, saved ten answers once, then submitted. All fifty scores were correct. JWTs were generated before timing. The run did not simulate 50 simultaneous logins, sustained autosave, or browser-to-production network traffic. No latency guarantee follows from this test.

Run `npm run test:live` from a development workstation to repeat. This writes temporary cloud data and uses provider quota. For database-only retesting with the current configuration use `npm run test:live -- --load-only`. Do not use this command as the production startup command.

## Before uploading any code

1. Rotate the disclosed Atlas database password and Cloudinary key pair. Revoke the old credentials after replacing them in the development environment. Do not reuse the pasted JWT secret or admin password. Replace those wherever they were already used. Never send new secrets through chat.
2. Use a dedicated Atlas user scoped to readWrite on student_portal and restrict its allowed hosts. For production use a separate project or database and a dedicated Cloudinary environment. Enable backups and test a restore before accepting student work.
3. Keep secrets in the host secret manager. The local project lives under OneDrive, so check sync permissions. Keep server/.env, .local, node_modules and client/dist out of source control. Check staged files before the first push. The repository root contains package.json and package-lock.json.
4. Choose a domain, verified sender for password resets and an operator for restoring backups. A provider subdomain is sufficient for staging.

## Suggested single-service setup

Use a private Git repository and a [Render Web Service](https://render.com/docs/web-services) in a region close to Atlas. Serve the React build and Express API from the same HTTPS origin. Use an always-on instance for classes because [free services can sleep](https://render.com/docs/free).

| Setting | Value |
| --- | --- |
| Root directory | Repository root |
| Runtime | Node.js, pin and verify a supported LTS version |
| Build command | npm ci --include=dev && npm run build |
| Pre-deploy command for initial admin | npm run seed:admin |
| Start command | npm start |
| Health check path | /healthz |
| Public origin | HTTPS hostname with no trailing slash |

Check [Render pre-deploy availability](https://render.com/docs/deploys). If unavailable, run the seed command once in a trusted environment with the production variables and an approved network source before opening registration. Seeding creates a missing account and does not change an existing password. Remove seed credentials and the pre-deploy command after first use. Do not seed the demo admin. The server reads PORT from the platform.

Add the service's [outbound address ranges](https://render.com/docs/outbound-ip-addresses) to the [Atlas project IP access list](https://www.mongodb.com/docs/atlas/driver-connection/). Avoid unrestricted inbound access. A dedicated static egress IP narrows access further. Redeploy after the network rule becomes active.

## Environment variables

Set these in the host dashboard. Replace placeholders, and leave MONGODB_DNS_SERVERS unset unless the host actually needs an override. The local Windows DNS resolver refused SRV queries, so this workstation uses a Node-only override. Do not copy it blindly to hosting.

```dotenv
NODE_ENV=production
SERVE_CLIENT=true
CLIENT_URL=https://your-portal.example
TRUST_PROXY=1
MONGODB_URI=mongodb+srv://USER:ENCODED_PASSWORD@CLUSTER/student_portal?retryWrites=true&w=majority
CLOUDINARY_URL=cloudinary://KEY:SECRET@CLOUD_NAME
JWT_ACCESS_SECRET=GENERATE_A_FRESH_RANDOM_SECRET_OF_AT_LEAST_32_BYTES
JWT_ACCESS_EXPIRES=15m
REFRESH_TOKEN_DAYS=7
MAX_FILE_SIZE_MB=10
ADMIN_NAME=YOUR_NAME
ADMIN_EMAIL=YOUR_ADMIN_EMAIL
ADMIN_PASSWORD=NEW_UNIQUE_RANDOM_PASSWORD
SMTP_HOST=YOUR_SMTP_HOST
SMTP_USER=YOUR_VERIFIED_SENDER
SMTP_PASS=YOUR_SMTP_SECRET
```

TRUST_PROXY=1 assumes exactly one trusted reverse proxy. Verify this with the host and restrict direct traffic to the service. Never expose secrets via VITE_ variables. Leave VITE_API_URL unset for the default /api/v1. SMTP uses port 587. If email is unavailable, omit all three SMTP values and treat password recovery as unavailable.

## Release checks

- Test /healthz for HTTP 200, /api/v1/auth/me without credentials for 401, a direct refresh of a nested route, secure cookies, role restrictions and sign-out.
- Verify the staging hostname, HTTPS, database region, private upload, authorized download, expiry, real reset email and link reuse. Run [manual checks](TESTING.md) on mobile and desktop.
- Verify the real client IP behind the hosting proxy. The single-IP simulation passed for 50 students. Recheck the [per-account and public IP limits](PERFORMANCE.md) with actual classroom traffic. Use shared counters and coordinate the expiry job before scaling beyond one instance.
- Monitor API p95, errors, memory, Atlas connections, storage and Cloudinary usage. Check simultaneous uploads, not just quiz attempts. Test the rollback to a previous build and a separate restore of backups.
- For deployment from this workstation, confirm the target repository, hosting account, domain and any paid plan first. No external publish is performed by these instructions.
