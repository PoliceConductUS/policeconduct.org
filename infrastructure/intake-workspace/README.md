# Intake workspace infrastructure

This standalone Terraform root owns the private workspace bucket and its three
prefix-scoped operator roles. Its state is in the S3 state bucket with the other
roots, at `intake-workspace/terraform.tfstate` (`backend.tf`), so any checkout
can plan and apply it.

From the repository root, using the configured AWS operator profile. The init
script names the state bucket from the signed-in account, and the account guard
refuses a caller outside the account recorded in this root's state:

```sh
bash scripts/terraform-init.sh infrastructure/intake-workspace
bash scripts/require-terraform-account.sh infrastructure/intake-workspace
terraform -chdir=infrastructure/intake-workspace plan -out=workspace.tfplan
terraform -chdir=infrastructure/intake-workspace apply workspace.tfplan
npm run workspace:push -- --dry-run
npm run workspace:push
```

Push/pull resolve `intake_workspace_bucket_name` from this root. The bucket name
is derived from the authenticated account unless explicitly supplied. The
operator role prefix defaults to `policeconduct-intake-workspace`. Default trust
allows account-authorized principals to assume the roles; their identity policy
must separately grant AssumeRole. Storage remains private, encrypted, versioned,
and protected from deletion. Versions have no expiration.
