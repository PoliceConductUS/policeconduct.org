# Brainstorm: retain-recaptcha-assessment-results

Written by an agent from the owner's written request; no interactive session. Open points are in `design.md` under Open Questions.

## Outcome

- Staff can read, on every newly accepted submission object in S3, the reCAPTCHA Enterprise assessment that let it through and the minimum score applied.
- CloudWatch logs tell a security rejection (missing or bad token, wrong action, low score) apart from an operational failure (client or network error). Missing `RECAPTCHA_PROJECT_ID` or `RECAPTCHA_SITE_KEY`, or a non-numeric `RECAPTCHA_MIN_SCORE`, is a misdeploy bug and fails loudly: 500, `forms.request.error`, Sentry (owner, 2026-12-22).
- Tokens, secrets and rejected form contents are never stored or logged.
- Thresholds, rate limits, status codes and response bodies stay as they are, except the misdeploy 500s above (approved security-behavior changes, owner, 2026-12-22).

## Approaches considered

1. **Store the assessment on the submission object only (chosen).** The forms Lambda already writes one object per accepted submission and never rewrites it; email confirmation writes the verification record and the status file, not the submission object. Adding a `recaptcha` property there keeps it for the whole lifecycle with no new write.
2. Copy it onto the verification record too. Rejected: intake reads verification records with `z.strictObject` (`VerifySchema`), so a new property would fail intake; nothing needs it there.
3. A separate assessment object per submission. Rejected: a new key layout and a new reader for no gain.
