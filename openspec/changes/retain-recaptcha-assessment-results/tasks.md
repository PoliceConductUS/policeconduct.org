## 1. Forms Lambda

- [ ] 1.1 Review `verifyRecaptchaEnterprise`, `submitForm` and the `RECAPTCHA_*` settings in `infrastructure/bootstrap-policeconduct/`.
- [ ] 1.2 Add `sanitizeAssessment` (allow-list) and return the sanitized assessment and applied `minimumScore` from `verifyRecaptchaEnterprise`.
- [ ] 1.3 Write `recaptcha` into the submission object in `submitForm`.
- [ ] 1.3.1 Throw on missing `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY` so the handler returns 500, logs `forms.request.error` and reports to Sentry.
- [ ] 1.3.2 Throw when `RECAPTCHA_MIN_SCORE` is set and does not parse to a finite number.
- [ ] 1.4 Add `category` (`policy` / `operational`) and known score, threshold and reason to `forms.submit.recaptcha_failed`; log the client-build throw as `operational` and rethrow.

## 2. Tests (`index.test.mjs`)

Test notes: `getRecaptchaClient` caches the client promise in the module (`recaptchaClientPromise`), so client-build failure tests must run before any test builds a working client (or in their own process). Test the missing-configuration 500 and the Sentry report through `handler`, not `submitForm`, because the handler catch produces them.

- [ ] 2.1 Accepted submission stores `recaptcha` with `minimumScore` from `RECAPTCHA_MIN_SCORE`.
- [ ] 2.2 Each policy rejection and each operational failure logs the right `category`.
- [ ] 2.3 No token, secret or rejected `data` value appears in the stored object or any log line.
- [ ] 2.4 Email confirmation leaves the submission object untouched.
- [ ] 2.5 Status codes and bodies match the current ones for every rejection except missing configuration, which returns 500 and calls `captureLambdaException`; set or stub `SENTRY_DSN` so Sentry is enabled and the report can be observed.
- [ ] 2.5.1 Client-build failure logs `forms.submit.recaptcha_failed` (`operational`) and `forms.request.error`, and returns 500.
- [ ] 2.5.2 Through `handler`, `RECAPTCHA_MIN_SCORE=high` returns 500, logs `forms.request.error`, reports to Sentry, and stores nothing.
- [ ] 2.5.3 Stored `recaptcha` has only the twelve keys; `challengeTimestamp` is left out for null `createTime` or `seconds` `0`, and `nanos` missing does not throw; empty `hostname` and `name` are left out; a missing score is stored as `0`.
- [ ] 2.5.4 A missing token logs `category: "policy"`.
- [ ] 2.6 A record without `recaptcha` still passes through the verification and notification paths.

## 3. Docs

- [ ] 3.1 Update `infrastructure/bootstrap-policeconduct/lambdas/forms-api/EGM.md` with the submission object shape, log fields, and the 500 for missing `RECAPTCHA_PROJECT_ID` / `RECAPTCHA_SITE_KEY`.

## 4. Verification

- [ ] 4.1 Run `npm run validate` and the forms Lambda tests; record results in `verify.md`.
