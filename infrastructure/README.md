# Infrastructure

This repo uses five Terraform entrypoints, each with its own state:

1. `infrastructure/bootstrap-policeconduct` (policeconduct.org foundation + static-site infra)
2. `infrastructure/bootstrap-iceconduct` (independent iceconduct.org redirect infra)
3. `infrastructure/bootstrap-recaptcha` (independent Google reCAPTCHA Enterprise infra)
4. `infrastructure/intake-workspace` (private intake workspace bucket and its operator roles)
5. `infrastructure/submission-notifications` (staff notification topic and the S3 event notifications on the submissions buckets)

`scripts/bootstrap-all.sh` applies only the first and third. Apply the others from their own folders as their READMEs describe. Apply `infrastructure/submission-notifications` before `infrastructure/bootstrap-policeconduct`: its `scripts/apply.sh` reads the topic ARN from that stack's output and refuses to apply without it.

## Zero-to-Deploy

Use these steps in order if you are starting from a brand-new AWS account.

1. Sign in to AWS Console as root and enable MFA.
2. Create IAM user `policeconduct-setup-admin`.
3. Attach `AdministratorAccess` to that user (setup phase only).
4. Create an access key for that user.
5. Configure local CLI and verify account:

```bash
aws configure --profile policeconduct-setup-admin
export AWS_PROFILE=policeconduct-setup-admin
aws sts get-caller-identity
```

6. Run the full bootstrap in the correct order:

```bash
bash scripts/bootstrap-all.sh
```

This wrapper runs:

1. `infrastructure/bootstrap-recaptcha/scripts/apply.sh`
2. `infrastructure/bootstrap-policeconduct/scripts/apply.sh`

Load credentials and local env first if needed:

```bash
set -a
source .env
set +a
bash scripts/bootstrap-all.sh
```

Optional: if you are only working on the AWS/bootstrap stack and want the phased flow, use:

```bash
PHASE=foundation bash infrastructure/bootstrap-policeconduct/scripts/apply.sh
PHASE=full bash infrastructure/bootstrap-policeconduct/scripts/apply.sh
```

7. If bootstrap created a new hosted zone, update nameservers at your registrar to the Route 53 values:

```bash
terraform -chdir=infrastructure/bootstrap-policeconduct output route53_name_servers
dig +short NS <your-domain>
```

8. Wait for DNS propagation, then rerun the bootstrap if ACM is still pending:

```bash
bash scripts/bootstrap-all.sh
```

If apply is waiting at `aws_acm_certificate_validation.site`, fetch nameservers from the just-created zone and update your registrar:

```bash
terraform -chdir=infrastructure/bootstrap-policeconduct output route53_name_servers
```

9. Bootstrap also creates GitHub environments and environment variables for workflows:
   `production` (`AWS_ROLE_ARN`, `S3_BUCKET`, `CLOUDFRONT_DIST_ID`) and
   `preview` (`AWS_ROLE_ARN`, `S3_BUCKET`, `CLOUDFRONT_DIST_ID`).
   If GA IDs are set in `policeconduct.auto.tfvars`, it also writes `GA_MEASUREMENT_ID` per environment.
   If Sentry DSNs are set in `policeconduct.auto.tfvars`, it also writes `PUBLIC_SENTRY_DSN` and `PUBLIC_SENTRY_ENVIRONMENT` per environment.
   If `sentry_org`/`sentry_project` are set, workflows can upload source maps to Sentry.
   If `sentry_auth_token` is set in bootstrap inputs, bootstrap also writes `SENTRY_AUTH_TOKEN` as a GitHub environment secret for `production` only.

If `bucket_name` is omitted in `infrastructure/bootstrap-policeconduct/policeconduct.auto.tfvars`, bootstrap uses `<project_name>-site-<account_id>`.

10. Optional hardening: remove `AdministratorAccess` from `policeconduct-setup-admin`, then disable or delete its access key.

## PII Handling Defaults

- Draft and submission buckets are encrypted with SSE-KMS (customer-managed keys).
- Draft bucket keeps versioning enabled and stores objects indefinitely.
- Draft API only returns drafts updated within `forms_draft_active_window_seconds` (default `3600`).
- Submission bucket retains objects indefinitely by default.
- Forms API is served at `/api/*` through CloudFront to a Lambda Function URL origin.
- Production and preview forms drafts/submissions are isolated in separate buckets and Lambda APIs.
- Forms API is rate-limited with AWS WAF and monitored with CloudWatch alarms.

## Account Selection

Terraform runs in whichever AWS account your active credentials point to.

```bash
aws sts get-caller-identity
```

To switch:

```bash
export AWS_PROFILE=<profile-name>
aws sts get-caller-identity
```

## GitHub Actions

Bootstrap is manual/local only and creates infra.

1. Run `bash scripts/bootstrap-all.sh` locally once.
2. Then content is published locally with `npm run deploy -- <environment>`, which assumes the infrastructure exists. The only deploy-related workflow is `.github/workflows/cleanup-preview.yml`, which cleans up a closed PR's preview.

Credentials used by `cleanup-preview.yml`:

1. OIDC role via `AWS_ROLE_ARN`

## More Detail

1. `infrastructure/bootstrap-policeconduct/README.md`
2. `infrastructure/bootstrap-iceconduct/README.md`
3. `infrastructure/bootstrap-recaptcha/README.md`
4. `infrastructure/intake-workspace/README.md`
5. `infrastructure/submission-notifications/README.md`

## Tags

Every AWS resource carries these tags, set as provider default tags in each stack:

| Tag           | Value                                                         |
| ------------- | ------------------------------------------------------------- |
| `Project`     | The site the resource serves, for example `policeconduct.org` |
| `Environment` | `production`, `preview`, or `shared` when it serves both      |
| `Stack`       | The Terraform folder that owns the resource                   |
| `Repository`  | The GitHub repository that holds that folder                  |
| `ManagedBy`   | `Terraform`                                                   |

A resource that serves one environment sets its own `Environment` tag; everything
else inherits `shared` from the stack.
