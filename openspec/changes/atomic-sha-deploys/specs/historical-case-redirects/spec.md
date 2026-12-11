## REMOVED Requirements

### Requirement: Workspace URL redirects

**Reason**: The redirect generator that merged `INTAKE_WORKSPACE/redirects.json` is deleted. Redirects come from the redirect build.

**Migration**: The mappings are in the `/_redirect-map.json` that `www` serves and are carried forward. To retire one, add its old path to `route-absences.json`.
