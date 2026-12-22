## Current implementation

- Client: `src/lib/client/forms.ts` gets a token with action `{formName}Submit` and posts `recaptchaToken` with the form to `POST /forms/submit`. All forms share this path.
- Server: `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs`. `submitForm` calls `verifyRecaptchaEnterprise`, which uses reCAPTCHA Enterprise `createAssessment` (`@google-cloud/recaptcha-enterprise`, Workload Identity Federation credentials), not `siteverify`.
- Threshold: `RECAPTCHA_MIN_SCORE`, read on every call with `Number(process.env.RECAPTCHA_MIN_SCORE || "0.5")`. Terraform sets it from `var.recaptcha_min_score` (`infrastructure/bootstrap-policeconduct/variables.tf`, `policeconduct.auto.tfvars` = `0.5`, `main.tf`).
- Checks, in order: missing `RECAPTCHA_PROJECT_ID`, missing `RECAPTCHA_SITE_KEY`, missing token (each returns `ok: false`, 400); client build (`getRecaptchaClient`, outside the `try`, so a credential error throws and the handler returns 500 with `forms.request.error`); `createAssessment` error (400 `Failed to verify reCAPTCHA Enterprise.`); `tokenProperties.valid` false; `tokenProperties.action` not the expected action; score below the threshold.
- Logging: `console.info(JSON.stringify({ msg, requestId, ... }))` lines to CloudWatch, plus Sentry `captureLambdaException`. Every `ok: false` logs `forms.submit.recaptcha_failed` at info with `error` and `details`; a pass logs `forms.submit.recaptcha_passed` with `score`.
- Persistence: `submitForm` writes one object with `PutObjectCommand` to `${SUBMISSIONS_PREFIX}{yyyy-mm-dd}/{formName}/{submissionId}.json` (SSE-KMS): `{ submissionId, receivedAt, formsApiVersion, sourceIp, userAgent, payload }`. The assessment is dropped.
- Email confirmation: a separate verification record under `SUBMISSIONS_VERIFY_PREFIX` holds `submissionKey`; `/forms/verify-link` rewrites that record and the status file and sends the staff notification. It never reads or rewrites the submission object.

## Decisions

1. **`recaptcha` lives on the submission object only.** It is written in the same `PutObjectCommand` as the rest of the record, so it lasts through email confirmation without a new write. The verification record and status file do not change.
2. **Shape.** Built only from the `createAssessment` response and the Lambda's own values. The stored `recaptcha` holds only these keys (owner, 2026-12-22):

   ```json
   "recaptcha": {
     "success": true,
     "score": 0.9,
     "minimumScore": 0.5,
     "action": "contactSubmit",
     "expectedAction": "contactSubmit",
     "hostname": "policeconduct.org",
     "challengeTimestamp": "2026-12-22T17:03:11.000Z",
     "verifiedAt": "2026-12-22T17:03:12.412Z",
     "reasons": [],
     "extendedVerdictReasons": [],
     "challenge": "CHALLENGE_UNSPECIFIED",
     "name": "projects/example-project/assessments/abc123"
   }
   ```

   Values are illustrative. Sources and storage rules:

   - `success`: `createAssessment` has no such field. It is `true` when every check in `verifyRecaptchaEnterprise` passed (`tokenProperties.valid` true, action equal to `expectedAction`, score finite and at least `minimumScore`). Only accepted submissions are stored, so a stored `success` is always `true`.
   - `score`: the exact number the code compared, `Number(riskAnalysis.score ?? 0)`. The code treats a missing score as `0` (`index.mjs`, `verifyRecaptchaEnterprise`), so the stored value is what was compared, never a new default. Always stored.
   - `minimumScore`: the threshold the code compared against. Always stored.
   - `action`: `tokenProperties.action`, which the code compared with `expectedAction`. Always stored.
   - `expectedAction`: `{formName}Submit`. Always stored.
   - `hostname`: `tokenProperties.hostname`. Left out when it is `""`, null or missing.
   - `challengeTimestamp`: `tokenProperties.createTime`, a Google protobuf Timestamp `{ seconds, nanos }`, converted with `new Date(Number(seconds) * 1000 + Math.floor((nanos ?? 0) / 1e6)).toISOString()`. `seconds` may arrive as a number, string or `Long`, hence `Number`. Left out when `createTime` is null or missing, when `seconds` is missing, `0` or `"0"`, or when the result is not a valid date. The conversion never throws on an accepted submission.
   - `verifiedAt`: the Lambda's `new Date().toISOString()` when `createAssessment` returned. Always stored.
   - `reasons` and `extendedVerdictReasons`: `riskAnalysis.reasons` and `riskAnalysis.extendedVerdictReasons` as returned, as arrays of strings; reason enum numbers are mapped to names with the client's enum. An empty array is stored as `[]`, because that is what Google returned. Left out when missing.
   - `challenge`: `riskAnalysis.challenge` as its enum name string, as returned (including `CHALLENGE_UNSPECIFIED`). Left out when missing.
   - `name`: the assessment resource name `projects/{project}/assessments/{id}`, kept so a later `annotateAssessment` call or the Google Cloud console can find the assessment (owner, 2026-12-22). Left out when `""` or missing.
   - Not stored: `accountDefenderAssessment`, `fraudPreventionAssessment` (owner, 2026-12-22), the `event` block, the token and every other field.

   Rule for provider defaults: the client can return `""`, `[]`, `0` or a zero timestamp for fields Google did not fill. A value the code compared against is stored as compared. Other empty strings and zero timestamps are left out. Arrays are stored as returned. Nothing is invented.
3. **Allow-list, not deny-list.** A small pure function `sanitizeAssessment(result, { minimumScore, expectedAction, verifiedAt })` copies named fields only. The token, `siteKey`, the `event` block, IP and user agent from the response are never copied (IP and user agent already sit on the record from the request).
4. **`minimumScore` is the number used in the comparison.** `verifyRecaptchaEnterprise` reads the threshold once and returns it with the result, so the stored value cannot drift from the one applied.
5. **One rejection log line with a category.** `forms.submit.recaptcha_failed` keeps its name and gains `category`:
   - `policy`: missing token (owner, 2026-12-22), invalid token (with `invalidReason`), wrong action (with `action`, `expectedAction`), low score (with `score`, `minimumScore`).
   - `operational`: `createAssessment` error (with `providerError` message and gRPC `code` when present). Policy rejections log at `info` as today; operational failures log at `error`.
   A client-build failure (`getRecaptchaClient` throws, for example on bad WIF settings) writes two log lines: `submitForm` catches it, logs `forms.submit.recaptcha_failed` with `category: "operational"` at error, and rethrows; the handler catch then logs `forms.request.error`, reports to Sentry, and returns 500 `Internal server error`, as today.
6. **Never logged or stored:** the token, any secret or credential setting, and the rejected request's `data`. The existing `forms.submit.request` line already logs field names (`dataFields`), not values; it is untouched.
7. **Missing `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY` is a bug and fails loudly (owner, 2026-12-22).** Terraform refuses empty values (`infrastructure/bootstrap-policeconduct/variables.tf`, `recaptcha_project_id` and `recaptcha_site_key` validations), so this happens only when the Lambda is misdeployed. `verifyRecaptchaEnterprise` throws instead of returning `{ ok: false }` with 400. The existing handler catch returns 500 `Internal server error`, logs `forms.request.error` at error, and reports to Sentry through `captureLambdaException`.
7.1 **A non-numeric `RECAPTCHA_MIN_SCORE` fails loudly the same way (owner, 2026-12-22).** Today `Number(process.env.RECAPTCHA_MIN_SCORE || "0.5")` gives `NaN` for a value like `"high"`, and `score < NaN` is always false, so the score check is off. `verifyRecaptchaEnterprise` throws when the parsed value is not finite: 500, `forms.request.error` at error, Sentry. An unset value still means `0.5`.
   Decisions 7 and 7.1 are approved security-behavior changes (owner, 2026-12-22). They are the only intended changes to responses.
8. **No other security change.** Same checks, same order, same threshold source, same rate limits; every other status code and body stays the same.
9. **Backward compatibility (owner's request).** Objects written before this change have no `recaptcha` and remain valid; no reader in this repo requires it, and intake's `EnvelopeSchema` passes unknown properties through. No backfill.

## Files

- `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.mjs`
- `infrastructure/bootstrap-policeconduct/lambdas/forms-api/index.test.mjs`
- `infrastructure/bootstrap-policeconduct/lambdas/forms-api/EGM.md`

## Open Questions

1. **Does anyone get an email when Sentry records a new error?** The repo sets the Sentry DSN, org and project (`infrastructure/bootstrap-policeconduct/main.tf`, `variables.tf`) but has no Sentry Terraform provider and no alert rule, and no doc describes Sentry alerts. Whether a new issue sends an email depends on settings in the Sentry project itself, which the repo does not show. The loud failures in decisions 7 and 7.1 are only as loud as that setting. Confirm alerts are on, or say whether a change should add them.
