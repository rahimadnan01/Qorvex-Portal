# Local verification record

For the subsequent shared-IP and latency runs against Atlas, see [performance results](PERFORMANCE.md).

The development machine ran Node 20.20.2 and MongoDB 7.0.14 locally. Tests used temporary databases, separate from the instructor preview.

- Vite build and ESLint passed.
- Jest and Supertest passed 11 tests in six suites. Tests include a real multipart 6 MB ZIP with a PDF, with storage and link generation mocked. They check a failed second upload and cleanup, ownership, score release, resubmission history, refresh replay, direct expiry and the scheduled worker function.
- Edge tested instructor login and creation of a course, assignment and quiz at 1366 × 850. A separate 390 × 844 student session registered, enrolled with a code, answered, refreshed, resumed and scored 1/1. The auth form also passed layout and empty-field checks at 1300 and 390 px.
- A local HTTP smoke check returned 200 for /login and 401 for unauthenticated /api/v1/auth/me.

## Concurrency

The last standalone run of `npm run benchmark` used 500 student records across ten courses. Fifty enrolled students sent each operation concurrently for one quiz with ten questions. All fifty received full marks. Each metric below is in milliseconds.

| Operation | p50 | p95 | Maximum |
| --- | ---: | ---: | ---: |
| Start | 1173 | 1316 | 1318 |
| Save ten answers | 677 | 694 | 694 |
| Submit and grade | 567 | 588 | 593 |

Results vary with machine load. The final Jest run measured p95 values of 2099, 1776 and 1686 ms in the same order. An earlier busy run reached 8113 ms for submit. No production latency commitment follows from a local burst. Repeat on staging with realistic networks, shared classroom IPs, longer quiz sessions, concurrent file transfers and deployment-size CPU and memory limits.

## Subsequent live verification

Atlas and Cloudinary were tested separately with live services. See [live results and deployment steps](DEPLOYMENT.md). Real SMTP delivery and the hosted site still need verification. See [the acceptance checklist](TESTING.md).
