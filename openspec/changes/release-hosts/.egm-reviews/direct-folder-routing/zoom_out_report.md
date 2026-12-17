# Initial Zoom Out Review

Independent reviewers used the Zoom Out and Inventive Catalyst personas.

| Finding                                                                                           | Disposition                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A feature preview could overwrite bare preview by deploying as `main`.                            | Reserved the label for the production mirror at the deploy entry point.                                                                                             |
| Wildcard release DNS can expose previously unselected and partially uploaded site-bucket folders. | Require an exposure inventory before wildcard activation. Exact-folder serving deliberately does not test a release-completion marker per request.                  |
| Deploy and cleanup can race during cutover.                                                       | Pause preview publishers and cleanup during staging and activation. Document in-place behavior and retry limits.                                                    |
| Moving redirect namespaces can exceed the shared 5 MiB store limit.                               | Check total capacity before cutover and retain the existing redirect implementation for this change. A capacity failure blocks cutover until a migration is agreed. |
| Static hostname rules do not govern `/api/*`.                                                     | Document API behavior and existing origin restrictions independently.                                                                                               |
| Certificate failure can leave preview routing ahead of release DNS.                               | Preserve prior preview objects and selections for rollback and verify active hosts after CloudFront deployment.                                                     |

No false compromise detected in exact hostname-to-folder selection.
