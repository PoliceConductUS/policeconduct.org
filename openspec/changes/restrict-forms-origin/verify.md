# Verification

## Preview, 2026-12-11

Commit `6bcc15cb6a601dca9dfb0f35d9c3026380377d4a`, PR 58.

- Task 2.2: the client and infrastructure changes pass `npm run validate` (exit 0). The preview plan had 3 to add, 6 to change and 1 to replace, `aws_lambda_permission.forms_api_function_url_preview`. No production resource was in the plan.
- The new client went to `pr-58` before the apply. The apply: 3 added, 5 changed, 1 replaced. `forms_api_preview_origin` is `https://d2flv0tbm7nwq0.cloudfront.net`.
- Task 3.1: the preview Function URL uses `AWS_IAM`. A direct unsigned `GET` and `POST` to it return 403. The preview distribution still has the `policeconduct-forms-api` web ACL.
- Full form flow on `pr-58`, from Chrome: a contact form submission (body hash sent, reCAPTCHA passed, stored), the confirmation email, the link opened by the owner, status `in_review`, and the staff notice sent. A report draft saved and was restored after a reload. A forged confirmation link and a forged resend were refused with 400.
- The first submission found that the preview's stored `RESEND_API_KEY` was not a Resend key. The owner stored a preview key on 2026-12-11; one targeted apply changed only that variable.
- A confirmation link whose ID does not exist returns 500, not 400: the role may not list the submissions bucket, so S3 answers AccessDenied, not NoSuchKey. Production has the same grants. Not changed here.

Task 2.1 stays open for production: its Function URL stays `NONE` until task 3.2 releases the production client.
