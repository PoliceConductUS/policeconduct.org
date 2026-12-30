# Verified-submission notifications. No scheduled monitoring.
#
# The forms API publishes one message to this topic after a submitter confirms
# the email address. Nothing else publishes to it.

data "aws_caller_identity" "current" {}

# Warn at plan and apply time when the caller is in the wrong account. A check
# block reports a failed assertion as a warning; it does not stop the run.
check "correct_account" {
  assert {
    condition     = data.aws_caller_identity.current.account_id == var.aws_account_id
    error_message = "Caller is in account ${data.aws_caller_identity.current.account_id}, expected ${var.aws_account_id}. Check AWS_PROFILE."
  }
}

locals {
  recipients = distinct([
    for e in var.submission_notification_recipients : trimspace(e) if trimspace(e) != ""
  ])
}

# ------------------------------------------------------------------- topics --

resource "aws_sns_topic" "submission_notifications" {
  name = "${var.project_name}-submission-notifications"
}

data "aws_iam_policy_document" "submission_notifications" {
  # Keep the account-owner statement AWS puts on a topic by default. A custom
  # policy replaces it wholesale, and dropping it locks the topic.
  statement {
    sid    = "AllowAccountOwnerManagement"
    effect = "Allow"
    actions = [
      "SNS:GetTopicAttributes",
      "SNS:SetTopicAttributes",
      "SNS:AddPermission",
      "SNS:RemovePermission",
      "SNS:DeleteTopic",
      "SNS:Subscribe",
      "SNS:ListSubscriptionsByTopic",
      "SNS:Publish",
    ]

    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"]
    }

    resources = [aws_sns_topic.submission_notifications.arn]
  }
}

resource "aws_sns_topic_policy" "submission_notifications" {
  arn    = aws_sns_topic.submission_notifications.arn
  policy = data.aws_iam_policy_document.submission_notifications.json
}

# Each subscription sends a confirmation email that a human has to click. That
# click is not a formality — it is the only evidence available that somebody
# actually reads the mailbox. An unconfirmed subscription receives nothing and
# reports PendingConfirmation, so a recipient who never clicks is visibly
# uncovered rather than silently uncovered.
resource "aws_sns_topic_subscription" "submission_notifications" {
  for_each = toset(local.recipients)

  topic_arn = aws_sns_topic.submission_notifications.arn
  protocol  = "email"
  endpoint  = each.value
}
