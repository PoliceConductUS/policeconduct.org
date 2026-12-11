## 1. Prepare clients

- [x] 1.1 Inventory browser form POSTs and route them through a common JSON request helper. Cover exact UTF-8 bytes, errors, and abort signals.
- [x] 1.2 Move the default dev proxy target to preview CloudFront. Keep explicit overrides and existing Origin checks.

## 2. Restrict the origins

- [ ] 2.1 Configure signed CloudFront origin access and distribution-scoped Lambda grants for each environment.
- [ ] 2.2 Verify the client and infrastructure changes locally and review the preview Terraform plan.

## 3. Verify rollout

- [ ] 3.1 Deploy and exercise the full preview forms flow. Verify unsigned origin requests are rejected and the WAF attachment remains.
- [ ] 3.2 Release the compatible production client and review the production cutover plan. Verify the normal path and the restricted origin after deployment.
