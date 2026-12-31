# The intake workspace bucket belongs to infrastructure/intake-workspace. The
# daily search job keeps its private files there, below one prefix.
data "aws_s3_bucket" "intake_workspace" {
  bucket = "${var.project_name}-intake-workspace-${data.aws_caller_identity.current.account_id}"
}

locals {
  daily_search_prefix = "production/daily-search/"
}

data "archive_file" "release_api" {
  type        = "zip"
  source_dir  = "${path.module}/lambdas/release-api"
  output_path = "${path.module}/lambdas/release-api.zip"
  # Runtime files only, never docs, lock files, or local tests.
  excludes = setsubtract(
    fileset("${path.module}/lambdas/release-api", "**"),
    setunion(
      toset(["index.mjs", "service.mjs", "package.json"]),
      fileset("${path.module}/lambdas/release-api", "node_modules/**")
    )
  )
}

resource "aws_iam_role" "release_api" {
  name               = "${var.project_name}-release-api"
  assume_role_policy = data.aws_iam_policy_document.forms_lambda_assume_role.json
}

data "aws_iam_policy_document" "release_api" {
  statement {
    actions   = ["cloudfront-keyvaluestore:GetKey"]
    resources = [aws_cloudfront_key_value_store.site_redirects.arn]
  }
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.site.arn}/*/index.html"]
  }
  statement {
    actions   = ["cloudfront:CreateInvalidation"]
    resources = [aws_cloudfront_distribution.site.arn]
  }
}

resource "aws_iam_role_policy" "release_api" {
  role   = aws_iam_role.release_api.id
  policy = data.aws_iam_policy_document.release_api.json
}

resource "aws_iam_role_policy_attachment" "release_api_logs" {
  role       = aws_iam_role.release_api.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Invoke via the authenticated Lambda API. There is no Function URL.
resource "aws_lambda_function" "release_api" {
  function_name    = "${var.project_name}-release-api"
  role             = aws_iam_role.release_api.arn
  handler          = "index.handler"
  runtime          = var.lambda_nodejs_runtime
  filename         = data.archive_file.release_api.output_path
  source_code_hash = data.archive_file.release_api.output_base64sha256
  timeout          = 30
  environment {
    variables = {
      KVS_ARN            = aws_cloudfront_key_value_store.site_redirects.arn
      S3_BUCKET          = aws_s3_bucket.site.id
      CLOUDFRONT_DIST_ID = aws_cloudfront_distribution.site.id
    }
  }
}

data "aws_iam_policy_document" "intake_news_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [local.oidc_provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_org}/intake:ref:refs/heads/main"]
    }
  }
}

resource "aws_iam_role" "intake_news" {
  name               = "${var.project_name}-intake-news"
  assume_role_policy = data.aws_iam_policy_document.intake_news_trust.json
}

data "aws_iam_policy_document" "intake_news" {
  statement {
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${data.aws_s3_bucket.intake_workspace.arn}/${local.daily_search_prefix}*"]
  }
  statement {
    actions   = ["s3:ListBucket"]
    resources = [data.aws_s3_bucket.intake_workspace.arn]
    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["${local.daily_search_prefix}*"]
    }
  }
  statement {
    actions   = ["lambda:InvokeFunction"]
    resources = [aws_lambda_function.release_api.arn]
  }
  statement {
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.site.arn]
  }
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.site.arn}/*/index.html"]
  }
  statement {
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.site.arn}/*/index.html"]
  }
  statement {
    actions   = ["cloudfront:GetInvalidation"]
    resources = [aws_cloudfront_distribution.site.arn]
  }
  statement {
    actions = ["ssm:GetParameter"]
    resources = [
      for name in ["SERPAPI_KEY", "SEARCH_CONSOLE_CREDENTIALS", "NEWS_INFERENCE_API_KEY"] :
      "arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter/policeconduct/secrets/${name}"
    ]
  }
  statement {
    actions   = ["kms:Decrypt"]
    resources = [data.aws_kms_alias.ssm.target_key_arn]
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["ssm.${var.aws_region}.amazonaws.com"]
    }
  }
}

data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

resource "aws_iam_role_policy" "intake_news" {
  role   = aws_iam_role.intake_news.id
  policy = data.aws_iam_policy_document.intake_news.json
}

output "intake_news_configuration" {
  value = {
    AWS_ROLE_ARN          = aws_iam_role.intake_news.arn
    AWS_REGION            = var.aws_region
    NEWS_RELEASE_FUNCTION = aws_lambda_function.release_api.function_name
    NEWS_PRIVATE_BUCKET   = data.aws_s3_bucket.intake_workspace.id
    NEWS_PRIVATE_PREFIX   = local.daily_search_prefix
    NEWS_SITE_BUCKET      = aws_s3_bucket.site.id
    NEWS_DISTRIBUTION_ID  = aws_cloudfront_distribution.site.id
  }
}
