# Notification paths

The forms API stores the request and sends its submitter a verification link.
After successful verification it writes `submissions/status/<id>.json`, then
publishes one message to the SNS topic. That message is the only staff notice.
The submissions buckets publish no events, and the forms API sends no staff
email. Initial request writes do not trigger staff notifications.

Notification receipts retain the SNS publish outcome for audit and acceptance
checks.
No request body is copied into a notification. Reviewing or ignoring requests
remains a manual responsibility.

The board removed monitoring from scope. All scheduled checks and their dedicated
infrastructure are deleted. No replacement monitor is introduced.
