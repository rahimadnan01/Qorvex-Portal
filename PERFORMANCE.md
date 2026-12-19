# Atlas latency and shared network retest

## Login retest with 50 simultaneous students

The earlier shared-IP login p95 was 6891 ms. Repeating the same workload before these changes gave 7452 ms. Fresh reads of active accounts and lockout records now share a short batch, and the API uses eight native worker threads by default on this workstation. Passwords and bcrypt results are never cached or shared. Each eligible login performs its own bcrypt comparison at the stored cost. The test asserts cost 12, distinct refresh cookies and matching account IDs. The API checks active status and token version again before sending credentials. New visitors without a valid cookie format skip database reads for session restoration.

Values below are milliseconds. Stage timings include queueing. Each percentile is calculated independently, so the stage percentiles do not add up to the total.

| Login run | p50 | p95 | Max | Lookup p95 | Verify p95 | Session p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Before, 4 workers | 4373 | 7452 | 7992 | 2265 | 5867 | 219 |
| Updated, 4 workers | 4274 | 7616 | 7667 | 275 | 6704 | 183 |
| Updated, 6 workers | 3200 | 5500 | 5654 | 318 | 5032 | 179 |
| Updated, 8 workers | 3207 | 5487 | 5518 | 177 | 4800 | 159 |
| Updated, 8 workers, 50 independent passwords and salts | 3697 | 6179 | 6546 | 156 | 5860 | 97 |

The first four runs used the earlier test fixture with a shared synthetic password hash across 50 separate accounts. The last run generated 50 different hashes before timing. The updated four- and six-worker runs measured login only. The other three runs each completed 700 requests, with no 429s and 50 correct quiz scores. All temporary collections were removed. These are individual bursts on one development computer with live Atlas. Six and eight workers were effectively tied. CPU capacity for verification remains the main constraint. Recheck the worker setting against the actual CPU allocation and sustained load before rollout.

| Independent-password workload | Requests | p50 ms | p95 ms | Max ms |
| --- | ---: | ---: | ---: | ---: |
| Login | 50 | 3697 | 6179 | 6546 |
| Refresh | 50 | 1385 | 1702 | 2350 |
| Start | 50 | 733 | 1193 | 1205 |
| Autosave | 500 | 908 | 2025 | 2034 |
| Submit | 50 | 1334 | 1343 | 1344 |

Run `npm run test:live -- --load-only --wifi --distinct` for this full test, or `npm run test:live -- --load-only --login-only --distinct` to measure login alone. A host can set UV_THREADPOOL_SIZE in its process environment before launching Node to override server/runtime.env. Use a supported Node version with --env-file. The performance test uses synthetic accounts and consumes Atlas quota.

## Previous quiz optimization

These runs used the API on the development machine, a single loopback client IP and a live MongoDB Atlas database. Each run created 500 temporary student records, ten courses and one ten-question quiz. The 50 students enrolled in the first course ran each operation concurrently. All three runs verified 50 completed submissions with full marks and removed their 11 temporary collections. No deployment was performed.

## Matched benchmark

The baseline and optimized runs both used pre-issued test JWTs. Login was outside the timing. Each student saved all ten answers in one request. Values are milliseconds, including Node request handling, database round trips and the local HTTP client.

| Operation | Baseline p50 | Baseline p95 | Baseline max | Updated p50 | Updated p95 | Updated max | p95 reduction |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Start | 3542 | 3695 | 4030 | 890 | 1180 | 1396 | 68% |
| Save | 2583 | 2791 | 3132 | 1241 | 1639 | 1645 | 41% |
| Submit | 3041 | 3652 | 11279 | 1136 | 1517 | 1528 | 58% |

## Shared IP with actual logins

The additional run used 50 different accounts with bcrypt cost 12, real login and cookie rotation, then 50 concurrent starts, ten waves of 50 progressively larger autosaves and 50 submits. All 700 measured HTTP requests returned 200. There were zero HTTP 429 responses. The test used one source IP, with no spoofed forwarding headers. It does not measure wireless signal, real browser rendering or an external reverse proxy.

| Operation | Requests | p50 ms | p95 ms | Max ms |
| --- | ---: | ---: | ---: | ---: |
| Login | 50 | 3973 | 6891 | 7275 |
| Refresh | 50 | 1789 | 2091 | 2332 |
| Start | 50 | 1324 | 2201 | 2380 |
| Autosave | 500 | 1015 | 1683 | 2008 |
| Submit | 50 | 1273 | 1282 | 1284 |

Login is still the slowest burst. Password verification uses native bcrypt in the worker pool with the cost unchanged. Repeat on target hardware near Atlas before drawing production conclusions. Measurements are individual runs, subject to network and CPU variability.

## Implementation and limits

- Concurrent account reads, quiz starts, attempt reads and grading reads are grouped for up to 6 ms or 64 inputs. Each batch checks active users and token versions, and uses current enrollment and course records. Results are discarded after the batch. Each student's write still checks its own attempt revision.
- Atlas SRV connections use a minimum of ten pooled connections and up to six concurrent connection establishments. Account for these connections when planning additional processes.
- Signed-in general requests allow 300 per 15 minutes per verified account. Quiz answer saves have a separate 90 per minute per account. Invalid bearer credentials are limited to 300 per IP per 15 minutes.
- Login, registration and forgot-password each allow ten requests per normalized email plus IP per 15 minutes. The existing lock after five failed logins for an email and IP remains. Each public auth route also has a 150-request IP ceiling per 15 minutes, with 600 for refresh. A class sharing an address can still reach these ceilings if many students retry repeatedly.
- Rate counters are process-local. Verify proxy trust, allow enough CPU for login bursts, and use a shared counter store when running multiple API processes.

## Reproduce

With development credentials configured, run each command separately on an idle machine. Both consume Atlas quota. The load-only flag skips file uploads.

```sh
npm run test:live -- --load-only
npm run test:live -- --load-only --wifi
```
