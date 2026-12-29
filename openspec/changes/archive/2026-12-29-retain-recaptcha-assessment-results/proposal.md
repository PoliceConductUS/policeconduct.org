## Why

The forms Lambda checks every submission with reCAPTCHA Enterprise, then discards the result. Staff reviewing a submission cannot see its score or the threshold it passed. A rejected submission logs `forms.submit.recaptcha_failed` for every cause, so a low score and a Google outage look alike in CloudWatch.

## What Changes

- Every accepted submission object written to S3 gets a `recaptcha` property: the sanitized server-side assessment with only these keys: `success`, `score`, `minimumScore`, `action`, `expectedAction`, `hostname`, `challengeTimestamp`, `verifiedAt`, `reasons`, `extendedVerdictReasons`, `challenge` and `name`. `minimumScore` is the threshold applied at that moment; `name` is the assessment resource name.
- The submission object is not rewritten by email confirmation, so the property lasts through the existing lifecycle.
- Rejections log one structured line with a `category` of `policy` (missing token, invalid token, wrong action, low score) or `operational` (client build failure, provider or network error), with score, threshold and reason when known. A client-build failure also writes a second line, the existing `forms.request.error`.
- Tokens, the site key, service-account and workload identity federation (WIF) settings, and rejected `data` are never written to S3 or the logs.
- Missing `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY` is a misdeploy bug: the Lambda throws, returns 500 through the existing handler, logs `forms.request.error` at error and reports to Sentry, instead of the current 400 (owner, 2026-12-22).
- A non-numeric `RECAPTCHA_MIN_SCORE`, which today turns the score check off, fails loudly the same way (owner, 2026-12-22). Both are approved security-behavior changes.
- A client-build failure (bad Google credential settings) still returns 500. It now writes two log lines: `forms.submit.recaptcha_failed` with `category: "operational"`, then the existing `forms.request.error` with the Sentry report.
- No other change to thresholds, rate limits, status codes, response bodies, Terraform, or dependencies. No backfill.

## Capabilities

### New Capabilities

- `form-submission-assessment`: what the forms Lambda keeps and logs from each reCAPTCHA Enterprise assessment.

### Modified Capabilities

None.

## Impact

- Code: `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs` (`verifyRecaptchaEnterprise`, `submitForm`), `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.test.mjs`, `infrastructure/bootstrap-policeconduct/lambdas/forms-api/recaptcha-config.test.mjs` (Sentry-enabled tests, run in their own process), and `package.json` (`test:lambda` lists the new file).
- Docs: `infrastructure/bootstrap-policeconduct/lambdas/forms-api/EGM.md` (submission object shape, log lines).
- Client: none. `src/lib/client/forms.ts` already sends `recaptchaToken` for every form through the one `POST /forms/submit` path.
- Deploy: the Lambda ships through the existing `infrastructure/bootstrap-policeconduct` apply. No Terraform variable changes.
- intake (read only, no edit): `sources/org/policeconduct/submissions/submissions.ts` reads submission objects with `EnvelopeSchema`, which is `.passthrough()`, so the new property is accepted with no intake change. The strict `VerifySchema` reads verification records, which this change does not touch.
- Existing submission objects have no `recaptcha` property and stay valid.
