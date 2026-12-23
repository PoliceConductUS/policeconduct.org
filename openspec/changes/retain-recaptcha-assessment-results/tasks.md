## 1. Forms Lambda

- [x] 1.1 Review `verifyRecaptchaEnterprise`, `submitForm` and the `RECAPTCHA_*` settings in `infrastructure/bootstrap-policeconduct/`.
- [x] 1.2 Add `sanitizeAssessment` (allow-list). `recaptchaConfig()` reads the threshold; `verifyRecaptchaEnterprise` takes `minimumScore` from that config and returns the sanitized assessment, which holds `minimumScore`.
- [x] 1.3 Write `recaptcha` into the submission object in `submitForm`.
- [x] 1.3.1 Throw on missing `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY` so the handler returns 500, logs `forms.request.error` and reports to Sentry.
- [x] 1.3.2 Throw when `RECAPTCHA_MIN_SCORE` is set and does not parse to a finite number.
- [x] 1.4 Add `category` (`policy` / `operational`) and known score, threshold and reason to `forms.submit.recaptcha_failed`; log the client-build throw as `operational` and rethrow.

## 2. Tests (`index.test.mjs`)

Test notes: `getRecaptchaClient` caches the client promise in the module (`recaptchaClientPromise`), so client-build failure tests must run before any test builds a working client (or in their own process). Test the missing-configuration 500 and the Sentry report through `handler`, not `submitForm`, because the handler catch produces them.

- [x] 2.1 Accepted submission stores `recaptcha` with `minimumScore` from `RECAPTCHA_MIN_SCORE`.
- [x] 2.2 Each policy rejection and each operational failure logs the right `category`.
- [x] 2.3 No token, secret or rejected `data` value appears in the stored object or any log line.
- [x] 2.4 Email confirmation leaves the submission object untouched.
- [x] 2.5 Status codes and bodies match the current ones for every rejection except missing `RECAPTCHA_PROJECT_ID`, missing `RECAPTCHA_SITE_KEY` and a non-numeric `RECAPTCHA_MIN_SCORE`, which return 500 and call `captureLambdaException`, and log `forms.request.error` but no `forms.submit.recaptcha_failed`; set or stub `SENTRY_DSN` so Sentry is enabled and the report can be observed.
- [x] 2.5.1 Client-build failure logs `forms.submit.recaptcha_failed` (`operational`) and `forms.request.error`, and returns 500.
- [x] 2.5.2 Through `handler`, `RECAPTCHA_MIN_SCORE=high` returns 500, logs `forms.request.error` and no `forms.submit.recaptcha_failed`, reports to Sentry, and stores nothing, also when the token is missing. An unset or empty `RECAPTCHA_MIN_SCORE` applies `0.5`.
- [x] 2.5.3 Stored `recaptcha` has only the twelve keys; `challengeTimestamp` is left out for null `createTime` or `seconds` `0`, and `nanos` missing does not throw; empty `hostname` and `name` are left out; a missing score is stored as `0`.
- [x] 2.5.4 A missing token, as an empty string or an absent `recaptchaToken` field, logs `category: "policy"` and returns 400 `Missing reCAPTCHA token.`.
- [x] 2.5.5 `extendedVerdictReasons` and `challenge` are stored when the assessment has them; reason enum numbers are stored as names.
- [x] 2.6 Email confirmation and staff notification read only the verification record, never the submission object, so an object without `recaptcha` cannot affect them; the existing test "a verification record written before submissionKey existed notifies staff without guessing a key" confirms a link with no submission object in the store. The other reader, intake's `EnvelopeSchema`, is `.passthrough()` (intake repo); this repo has no test for it.
- [x] 2.7 Every form in `ALLOWED_FORM_NAMES` stores `recaptcha` with its own `expectedAction`; a `Long` challenge time is stored; a provider error message is logged with the token redacted.
- [x] 2.8 A low-score rejection logs Google's `reasons` as enum names when present (owner, 2026-12-22).
- [x] 2.9 An invalid-token rejection logs `invalidReason` as its enum name.

## 3. Docs

- [x] 3.1 Update `infrastructure/bootstrap-policeconduct/lambdas/forms-api/EGM.md` with the submission object shape, log fields, the 500 for missing `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY`, the 500 for a non-numeric `RECAPTCHA_MIN_SCORE`, the rule that an unset or empty `RECAPTCHA_MIN_SCORE` means `0.5`, and the second log line on a client-build failure.

## 4. Verification

- [x] 4.1 Run `npm run validate` and the forms Lambda tests; record results in `verify.md`.
