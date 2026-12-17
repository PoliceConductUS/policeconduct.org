## Context

CloudFront routes `/api/*` to separate production and preview Lambda Function URLs. Both URLs currently use `NONE` authentication with public invocation grants. Browser calls use same-origin paths. The default Astro proxy currently forwards directly to the preview Lambda.

## Goals

- Make CloudFront the only public entry point for each forms API.
- Preserve the current draft, submission, status, resend, and verification flows.
- Verify preview before changing the production origin.

## Decisions

1. Use a Lambda-type CloudFront Origin Access Control that always signs with SigV4. Scope the Lambda grants for `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction` to the owning distribution's ARN. Scope normal invocation to Function URL requests. Switch the Function URLs to `AWS_IAM` and retire the public grants after CloudFront is ready. Keep the preview and production grants separate.
2. Use a shared browser helper for JSON POSTs. Serialize once, hash those UTF-8 bytes with SHA-256, send the same body with `x-amz-content-sha256`, and preserve each caller's abort signal, response handling, and other headers. Status and draft GETs keep their existing request flow. No AWS credential goes to the browser. AWS documents the [Lambda origin signing requirements](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-lambda.html).
3. Resolve the default development proxy to the preview distribution over HTTPS. Preserve explicit test or local overrides and the browser's Origin header. The forms API already requires an allowed HTTPS Origin for POST, so the end-to-end write check uses a deployed PR preview.
4. Roll out the hash-capable clients first. Coordinate publishing the signing configuration and authenticated origin in preview, then repeat for production after preview passes. Retained browser tabs can keep older JavaScript without the hash. Verify the refreshed build and document reloading stale tabs. For rollback to an older production build, pair the rollback with compatible origin configuration.

## Alternatives

- A shared header between CloudFront and Lambda would add a secret to manage and still leave a public Lambda URL. Use AWS service authentication for the origin.
- Moving the forms API to API Gateway would change the public ingress and origin integration. CloudFront already handles the site path and rate rules.

## Deployment checks

For each environment, review the plan for unrelated AWS changes, stage the signed distribution route and grants, and verify the AWS update order in preview before applying it to production. Confirm a delayed CloudFront rollout cannot be mistaken for a passing cutover. Smoke-test a complete preview form flow with an approved test submission. Confirm unsigned direct-origin requests are refused using a read-only endpoint. Confirm rate rules remain attached without load testing the public site.
