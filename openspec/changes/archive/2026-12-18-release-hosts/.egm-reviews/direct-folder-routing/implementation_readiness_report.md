# Implementation Readiness Review

Three independent reviewers checked implementation readiness, codebase details, and writing clarity. The readiness reviewer also checked the updated publishing behavior after the maintainer clarified bare-host routing.

| Finding                                                                                             | Disposition                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Preview labels longer than 63 characters could report a successful deploy for an invalid hostname.  | Enforced the DNS label limit in both the publisher and router. Added boundary coverage.                                                                                                      |
| PR close must clear only matching rules and handle large, paginated lists.                          | Added paginated, batched cleanup coverage with a fresh ETag for each batch and assertions covering adjacent PR names.                                                                        |
| The deploy and workflow contract still described preview pointers.                                  | Updated `scripts/EGM.md`, the hosting specs, and the supersession notes in both OpenSpec changes.                                                                                            |
| Cutover directions did not identify legacy S3 and key namespaces or executable rollback boundaries. | Added exact mappings, overlap and capacity stop conditions, the publish/cleanup pause, and rollback for the router and publishing workflows together.                                        |
| Earlier review assumed bare preview was mandatory and recommended reserving `main`.                 | Superseded by the maintainer's later decision. Bare preview and bare release reject page requests. `main.preview` is an ordinary named preview, and production publishes only to production. |
| Forms authorization and static host routing were mixed in the previous release-host spec.           | Forms-origin work remains a separate change. The page router leaves existing API behaviors in place.                                                                                         |

The rollout is open. It still needs an inventory of public release folders, a reviewed Terraform plan and certificate validation, preview migration checks, and live verification. The review did not establish that CloudFront has been updated.

The final clarification recheck confirmed both bare hosts return 404 for pages, named hosts select exact folders, production uploads only to production, and the ordered API behaviors are unchanged. Live TLS and HTTP behavior remain unverified.
