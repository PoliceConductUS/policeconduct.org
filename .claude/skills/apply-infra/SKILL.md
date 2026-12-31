---
name: apply-infra
description: Apply merged Terraform changes to production from main. Plans each named stack, lists every destroy in plain words, applies, and checks the live result.
disable-model-invocation: true
---

Apply merged Terraform changes from `main`. The argument names the stacks to
apply, for example `/apply-infra submission-notifications bootstrap-policeconduct`.
With no argument, plan all five stacks and apply only those whose plan shows a
change.

The stacks are the folders in `infrastructure/`: `bootstrap-policeconduct`,
`bootstrap-iceconduct`, `bootstrap-recaptcha`, `intake-workspace` and
`submission-notifications`.

## Rules

- Run from the `main` folder only. `main` must be clean and equal to
  `origin/main`. Never apply from a task branch folder.
- Nothing may edit the `main` folder while an apply runs.
- Read only the `AWS_PROFILE` key from `.env`. Never source the whole file and
  never print its values.
- Never run an apply whose plan you have not read. Never approve a destroy you
  cannot tie to the merged change.
- Keep the real exit status of every command.

## Steps

1. `git fetch`, then confirm `main` is clean and at `origin/main`. Record the
   commit.
2. For each stack to apply, run
   `bash scripts/terraform-init.sh infrastructure/<stack>` and then
   `bash scripts/require-terraform-account.sh infrastructure/<stack>`. Stop on a
   non-zero exit. If init reports a changed backend, rerun it with
   `-reconfigure`.
3. Apply `submission-notifications` and `bootstrap-recaptcha` before
   `bootstrap-policeconduct`, because it reads their outputs.
4. Plan first.
   - `bootstrap-policeconduct`: run
     `bash infrastructure/bootstrap-policeconduct/scripts/apply.sh -no-color`
     with standard input closed. It plans, then stops before applying. When
     the plan destroys resources it prints each address and refuses.
   - Other stacks: `terraform -chdir=infrastructure/<stack> plan -input=false -out=<file outside the repository>`.
     `bootstrap-recaptcha` needs
     `GOOGLE_OAUTH_ACCESS_TOKEN="$(gcloud auth print-access-token)"`.
5. Report the plan to the owner in plain words: the add, change and destroy
   counts, and every resource that is destroyed or replaced with the reason the
   merged change removes it. Stop and ask when a destroy is not explained by the
   merged change.
6. Apply.
   - `bootstrap-policeconduct`: set `TERRAFORM_APPROVED_DESTROYS` to the
     explained destroy addresses, one per line, and run the same script with
     `-auto-approve`.
   - Other stacks: `terraform apply` on the saved plan file, then delete the
     plan file.
7. Check the live result and report it:
   - both forms API functions are `Active` with `LastUpdateStatus` `Successful`
     and `FORMS_API_VERSION` equal to the commit from step 1;
   - `https://www.policeconduct.org/` and `https://gfn.preview.policeconduct.org/`
     return 200;
   - any resource the change removed is gone, and any it added exists;
   - `main` is still clean.
8. Delete every log and plan file you wrote. Leave nothing in temporary folders.

Report the commit, each stack's counts, the checks from step 7, and anything
that was not tested.
