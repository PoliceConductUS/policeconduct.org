## ADDED Requirements

### Requirement: Accepted submissions keep their assessment

Every submission object the forms Lambda writes to S3 after this change MUST contain a `recaptcha` property built from the server-side reCAPTCHA Enterprise assessment with only these keys: `success`, `score`, `minimumScore`, `action`, `expectedAction`, `hostname`, `challengeTimestamp`, `verifiedAt`, `reasons`, `extendedVerdictReasons`, `challenge` and `name`. `minimumScore` MUST be the threshold used in the comparison for that request. A value MUST NOT be invented.

#### Scenario: Accepted submission

- **WHEN** a submission passes the reCAPTCHA check and is written to S3
- **THEN** the object holds `recaptcha` with the assessment's score and action, its hostname and challenge time when present, and `minimumScore` equal to the `RECAPTCHA_MIN_SCORE` in effect

#### Scenario: Every form

- **WHEN** any allowed form posts to `POST /forms/submit`
- **THEN** its stored object holds `recaptcha` the same way

### Requirement: Assessment key sources

The `recaptcha` keys MUST come from the assessment as the code used it: `score`, `action` and `minimumScore` are stored as the checks compared them, and `success` is `true` because every check passed. `challengeTimestamp` is `tokenProperties.createTime` as an ISO 8601 string. Other empty strings and zero timestamps MUST be left out; `reasons` is stored as enum names; other arrays MUST be stored as returned. `accountDefenderAssessment` and `fraudPreventionAssessment` MUST NOT be stored.

#### Scenario: Challenge time

- **WHEN** the assessment's `tokenProperties.createTime` is `{ seconds: 1797267791 }` with no `nanos`
- **THEN** the stored `challengeTimestamp` is that moment as an ISO 8601 string

#### Scenario: No challenge time

- **WHEN** `tokenProperties.createTime` is null, or its `seconds` is missing, `0`, `"0"` or not a number
- **THEN** the submission is stored without `challengeTimestamp` and the request does not fail

#### Scenario: Verdict reasons and challenge

- **WHEN** the assessment has `riskAnalysis.extendedVerdictReasons` and `riskAnalysis.challenge`
- **THEN** both are stored as returned

#### Scenario: Reason numbers

- **WHEN** `riskAnalysis.reasons` holds enum numbers
- **THEN** `reasons` stores their enum names, and an unknown number as its decimal string

#### Scenario: Missing score

- **WHEN** an accepted assessment has no `riskAnalysis.score` and the threshold is `0`
- **THEN** the stored `score` is `0`, the value the check compared

### Requirement: Assessment lasts through email confirmation

Email confirmation MUST NOT remove or change the `recaptcha` property of a submission object.

#### Scenario: Submitter confirms email

- **WHEN** the submitter opens the confirmation link and the submission moves to `in_review`
- **THEN** the submission object still holds the `recaptcha` written when it was received

### Requirement: Rejections are logged by category

Each rejected reCAPTCHA check MUST log one `forms.submit.recaptcha_failed` line through the existing structured console logging, with `category` `policy` for a missing token, an invalid token, a wrong action or a low score, and `operational` for a client build failure or a provider or network error. The line MUST include the score, threshold and rejection reason when known. A client build failure MUST also log the existing `forms.request.error` line.

#### Scenario: Missing token

- **WHEN** a submission has no `recaptchaToken`
- **THEN** the response is 400 `Missing reCAPTCHA token.` and the log line has `category: "policy"`

#### Scenario: Low score

- **WHEN** the score is below the threshold
- **THEN** the log line has `category: "policy"`, the score, the threshold, and Google's `reasons` as enum names when the assessment has them

#### Scenario: Client build failure

- **WHEN** the reCAPTCHA client cannot be built
- **THEN** `forms.submit.recaptcha_failed` is logged with `category: "operational"`, then `forms.request.error` is logged and sent to Sentry, and the response is 500 `Internal server error`

#### Scenario: Provider error

- **WHEN** `createAssessment` fails with a network or provider error
- **THEN** the log line has `category: "operational"` and the provider error message

### Requirement: No tokens, secrets or rejected contents

The forms Lambda MUST NOT write a reCAPTCHA token, site key, credential setting or secret to S3 or the logs, and MUST NOT log or store the `data` of a rejected submission.

#### Scenario: Redaction

- **WHEN** a submission is accepted or rejected
- **THEN** neither the stored object nor any log line contains the token or the rejected form values

### Requirement: Missing reCAPTCHA configuration fails loudly

When `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY` is missing, the forms Lambda MUST throw, so the handler returns 500 `Internal server error`, logs `forms.request.error` at error, and reports the error to Sentry. It MUST NOT log `forms.submit.recaptcha_failed`. This is an approved security-behavior change (owner, 2026-12-22).

#### Scenario: Misdeployed Lambda

- **WHEN** a submission arrives and `RECAPTCHA_SITE_KEY` is not set
- **THEN** the response is 500, `forms.request.error` is logged, and the error is sent to Sentry

### Requirement: Non-numeric minimum score fails loudly

When `RECAPTCHA_MIN_SCORE` is set to a value that is not a finite number, the forms Lambda MUST throw, so the handler returns 500 `Internal server error`, logs `forms.request.error` at error, and reports the error to Sentry. It MUST NOT log `forms.submit.recaptcha_failed`. The settings are checked before the token, so a missing token does not change this. An unset or empty `RECAPTCHA_MIN_SCORE` means `0.5`. This is an approved security-behavior change (owner, 2026-12-22).

#### Scenario: Bad threshold

- **WHEN** a submission arrives and `RECAPTCHA_MIN_SCORE` is `high`
- **THEN** the response is 500, `forms.request.error` is logged, the error is sent to Sentry, and nothing is stored

#### Scenario: Unset threshold

- **WHEN** `RECAPTCHA_MIN_SCORE` is unset or empty
- **THEN** the threshold applied and stored as `minimumScore` is `0.5`

### Requirement: Security behavior is unchanged

Apart from missing configuration and a non-numeric minimum score, the reCAPTCHA checks, their order, the threshold source, rate limits, status codes and response bodies MUST stay as they were before this change.

#### Scenario: Same responses

- **WHEN** a request is rejected for any reCAPTCHA reason other than missing configuration or a non-numeric minimum score
- **THEN** the status code and response body are the same as before this change

### Requirement: No new infrastructure or dependencies

The change MUST reuse the existing S3 submission write, console logging and Sentry reporting, and MUST NOT add infrastructure, Terraform variables or dependencies.

#### Scenario: Same deploy

- **WHEN** the change is deployed
- **THEN** it ships through the existing `infrastructure/bootstrap-policeconduct` apply with no new resource, variable or package

### Requirement: Earlier submissions stay valid

Earlier submission objects have no `recaptcha` property and MUST NOT be backfilled. No code in this repository reads a submission object back: email confirmation reads only the verification record. The one reader is intake's `EnvelopeSchema` (intake repo, `sources/org/policeconduct/submissions/submissions.ts`), which is `.passthrough()` and does not require `recaptcha`.

#### Scenario: Old object

- **WHEN** intake reads a submission object written before this change
- **THEN** `EnvelopeSchema` accepts it, because `recaptcha` is not one of its required fields
