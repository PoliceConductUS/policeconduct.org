# EGM review of deployment folder routing

## Decision

Only production uses a selection key. Named preview and release pages derive their S3 folder directly from the leftmost hostname label. Terraform publishes wildcard DNS and CloudFront aliases only. The existing preview certificate stays in place. The production deploy publishes to production resources.

## Review evidence and dispositions

| Stage                    | Evidence                                     | Outcome                                                                                                                |
| ------------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Initial Zoom Out         | [Report](zoom_out_report.md)                 | Identified wildcard exposure, redirect capacity, and coordination risks.                                               |
| Comprehension            | [Report](comprehension_report.md)            | Identified unclear migration ownership and rollback conditions.                                                        |
| Design Critique          | [Report](critic_report.md)                   | Added alternatives, operational risks, and scope boundaries.                                                           |
| Intermediate Zoom Out    | [Report](intermediate_zoom_out_report.md)    | Hardened overlap checks and required router and publisher rollback together.                                           |
| Implementation Readiness | [Report](implementation_readiness_report.md) | Enforced DNS-label limits, aligned deploy and cleanup contracts, and checked the maintainer's bare-host clarification. |

The [design](../../../../../docs/deployment-folder-routing.md) records the final contract and cutover gates. The older report text about the proposed bare-preview copy is historical. The latest maintainer decision removes it.

## Deployment gates

- Check which existing folders wildcard release DNS would expose.
- Stage named previews and verify that overlapping legacy prefixes and redirect-store capacity are safe.
- Review Terraform after provider validation and confirm the site certificate replacement and DNS plan.
- Apply and check production, DNS absence for the bare hostnames, `gfn.preview.policeconduct.org`, and a known release host.
