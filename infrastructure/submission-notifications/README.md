# Submission notifications

Staff are notified after email verification. The forms API sends metadata through
Resend and SNS; an S3 notification on `submissions/status/` provides a second path.
Initial submission writes do not notify staff. Notifications contain no request
content. Receipt records do not establish that anyone reviewed the request.

No scheduled monitor remains in this stack. Its Lambda, schedule, IAM resources,
alert topic/subscription, metrics, alarms, tests, and provider configuration are
removed. The actual notification topic, staff subscriptions, bucket notifications,
and forms API remain.

## Deploy

The inputs for this stack are tracked in `submission-notifications.auto.tfvars`.
Use the existing S3-backed state for this stack. Review `terraform plan` before
applying. Apply from `main` after the pull request merges; there is no approval gate.

The recovered bootstrap stack owns the forms Lambda environment. Change its
notification inputs through the guarded Terraform wrapper after inspecting a
scoped plan. The forms API deployment script accepts `--topic-arn` and
`--recipients` as assertions against existing configuration, with
`--only policeconduct-forms-api-preview` for preview. It checks every selected
function before any release writes and stops on mismatches or failed reads.
It deploys code only and never changes environment variables.

## Verify

Check that the staff SNS subscription is confirmed and both buckets notify only
on `submissions/status/`. Submit a clearly synthetic request through the preview
form with reCAPTCHA intact. Confirm the submitter verification email, no staff
notification before verification, and staff notification after verification.
Record receipt metadata only. Never use synthetic production requests.

Code deletion does not prove AWS resource deletion. Verify the retired resources
are absent after the apply. Historical secret cleanup remains INS-78.
