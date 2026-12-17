## Why

Production and preview rate-limit public form requests at CloudFront. The Lambda Function URLs also accept unsigned public requests, so a request can reach the forms Lambda without passing through that limit.

## What Changes

- Make each environment's Lambda Function URL accept signed requests from its own CloudFront distribution.
- Hash the exact JSON bytes sent by browser form requests so CloudFront can sign their POSTs. Use the existing public form paths and payloads.
- Send the local Astro proxy through preview CloudFront by default.
- Verify the closed origin and the full submission flow in preview before changing production.

## Capabilities

### New Capabilities

- `forms-origin-access`: Access control and compatibility for the production and preview forms origins.

### Modified Capabilities

None.

## Impact

CloudFront origin configuration, Lambda Function URL authentication and permissions, browser form POSTs, and the Astro development proxy. Existing CloudFront rate rules and application origin checks stay in place.
