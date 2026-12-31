## ADDED Requirements

### Requirement: Staff notifications require email confirmation

The system SHALL send staff exactly one notice about a form submission, and only after the submitter confirms the email address. That notice SHALL be the message the forms API publishes to the submission notifications SNS topic. The submissions buckets SHALL publish no events, and the forms API SHALL send no staff email. The notice SHALL contain no submission content.

#### Scenario: A submission is received

- **WHEN** `POST /forms/submit` stores a submission
- **THEN** no staff email is sent
- **AND** no message is published to the submission notifications SNS topic
- **AND** no `forms.notify.*` log line is written
- **AND** no notification receipt record is stored under `notifications/`

#### Scenario: An object is stored in a submissions bucket

- **WHEN** an object is written under any prefix of a submissions bucket, including `submissions/<date>/` and `submissions/status/`
- **THEN** the bucket publishes no event to the submission notifications topic

#### Scenario: The submitter confirms the email address

- **WHEN** the `in_review` status and then the used verification record are stored
- **THEN** the forms API publishes exactly one message to the topic named by `SUBMISSION_NOTIFICATIONS_TOPIC_ARN`
- **AND** the forms API sends no staff email; its only request to the email provider is the submitter's confirmation email
- **AND** the message contains no submission content; it names the form, the submission ID, the bucket and the submission object key
- **AND** a notification receipt record is stored at `notifications/<date>/<submissionId>-verified.json`

#### Scenario: The status write fails during confirmation

- **WHEN** storing the `in_review` status fails while the submitter confirms the email address
- **THEN** the verification record is not marked used
- **AND** a second request with the same link, before the link expires, does not return `already_used`
- **AND** that request confirms the email address and staff are notified as in "The submitter confirms the email address"

#### Scenario: Marking the verification record used fails during confirmation

- **WHEN** the `in_review` status is stored and storing the used verification record fails
- **THEN** the confirmation request fails and the forms API does not notify staff
- **AND** a second request with the same link, before the link expires, stores the status again, stores the used verification record and notifies staff as in "The submitter confirms the email address"

#### Scenario: The publish fails or no topic is configured

- **WHEN** the SNS publish fails, or `SUBMISSION_NOTIFICATIONS_TOPIC_ARN` is not set
- **THEN** a `forms.notify.publish_failed` line (failed publish) or a `forms.notify.topic_not_configured` line (no topic) is logged at error level
- **AND** a CloudWatch alarm reads each of those lines
- **AND** the notification receipt record is still stored, with `snsPublished` false
- **AND** the confirmation still succeeds for the submitter

#### Scenario: An event other than verified is supplied

- **WHEN** `notifySubmissionEvent` receives an event other than `verified`
- **THEN** it sends nothing, logs no `forms.notify.*` line and stores no notification receipt record

#### Scenario: The verification record has no submission key

- **WHEN** the verification record has no `submissionKey`
- **THEN** the staff notice says the key was not recorded and how to find the object
- **AND** the notification receipt record stores `submissionKey` as `null`
