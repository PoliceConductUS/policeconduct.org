## ADDED Requirements

### Requirement: Public forms requests enter through CloudFront

Each production and preview forms Function URL SHALL require IAM authentication. The CloudFront service principal SHALL have Function URL invocation access scoped to the corresponding distribution. The distributions SHALL use signed origin requests and retain their AWS WAF attachments.

#### Scenario: Public request to the origin

- **WHEN** an unsigned public request reaches either Function URL
- **THEN** AWS rejects it before it invokes the forms handler

#### Scenario: Request from the corresponding distribution

- **WHEN** CloudFront forwards a signed forms request from the owning distribution
- **THEN** the forms handler processes it under the existing application rules

### Requirement: Browser writes include the body digest

A browser forms POST SHALL include the SHA-256 digest of the exact request bytes. The application SHALL preserve its existing paths and JSON contracts.

#### Scenario: A form is submitted

- **WHEN** the browser sends a draft, submission, resend, or verification POST
- **THEN** its digest header matches the bytes received by CloudFront

### Requirement: Local development uses preview CloudFront by default

The Astro development proxy SHALL resolve its default target to preview CloudFront and preserve explicit overrides and the Origin header.

#### Scenario: Development starts without an override

- **WHEN** Astro resolves the forms proxy target
- **THEN** it uses the preview CloudFront distribution URL
