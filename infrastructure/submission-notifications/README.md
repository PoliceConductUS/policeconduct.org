# Submission notifications

Staff get one notice per confirmed submission: after the submitter confirms the
email address, the forms API publishes one message to the SNS topic, which
emails every confirmed subscriber. The submissions buckets publish no events,
and the forms API sends no staff email of its own. Initial submission writes do
not notify staff. Notifications contain no request content. Receipt records do
not establish that anyone reviewed the request.

No scheduled monitor remains in this stack. Its Lambda, schedule, IAM resources,
alert topic/subscription, metrics, alarms, tests, and provider configuration are
removed. The actual notification topic, staff subscriptions, and forms API
remain.

## Deploy

The inputs for this stack are tracked in `submission-notifications.auto.tfvars`.
Use the existing S3-backed state for this stack. Review `terraform plan` before
applying. Apply from `main` after the pull request merges; there is no approval gate.

From the repository root, using the configured AWS operator profile. The init
script names the state bucket from the signed-in account, and the account guard
refuses a caller outside the account recorded in this stack's state:

```sh
bash scripts/terraform-init.sh infrastructure/submission-notifications
bash scripts/require-terraform-account.sh infrastructure/submission-notifications
terraform -chdir=infrastructure/submission-notifications plan -out=notifications.tfplan
terraform -chdir=infrastructure/submission-notifications apply notifications.tfplan
```

The recovered bootstrap stack owns the forms Lambda environment. Change its
notification inputs through the guarded Terraform wrapper after inspecting a
scoped plan. The forms API deployment script accepts `--topic-arn` as an
assertion against existing configuration, with
`--only policeconduct-forms-api-preview` for preview. It checks every selected
function before any release writes and stops on mismatches or failed reads.
It deploys code only and never changes environment variables.

## Verify

Check that the staff SNS subscription is confirmed and neither submissions
bucket has an event notification rule. Submit a clearly synthetic request
through the preview form with reCAPTCHA intact. Confirm the submitter
verification email, no staff notification before verification, and exactly one
staff email from the topic after verification.
Record receipt metadata only. Never use synthetic production requests.

Code deletion does not prove AWS resource deletion. Verify the retired resources
are absent after the apply. Historical secret cleanup remains INS-78.
