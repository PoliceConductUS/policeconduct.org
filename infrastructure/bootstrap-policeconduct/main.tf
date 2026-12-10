data "aws_caller_identity" "current" {}

data "aws_cloudwatch_event_bus" "default" {
  name = "default"
}

data "external" "resend_domain" {
  program = [
    "node",
    "${path.module}/../../scripts/bootstrap-resend-domain.mjs",
    "--read",
  ]

  query = {}
}

locals {
  provided_oidc_provider_arn            = var.existing_oidc_provider_arn == null || trimspace(var.existing_oidc_provider_arn) == "" ? null : trimspace(var.existing_oidc_provider_arn)
  create_oidc_provider                  = local.provided_oidc_provider_arn == null
  oidc_provider_arn                     = local.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : local.provided_oidc_provider_arn
  state_bucket_name                     = var.state_bucket_name == null || trimspace(var.state_bucket_name) == "" ? "${var.project_name}-tfstate-${data.aws_caller_identity.current.account_id}" : trimspace(var.state_bucket_name)
  site_bucket_name                      = var.bucket_name == null || trimspace(var.bucket_name) == "" ? "${var.project_name}-site-${data.aws_caller_identity.current.account_id}" : trimspace(var.bucket_name)
  preview_bucket_name                   = var.preview_bucket_name == null || trimspace(var.preview_bucket_name) == "" ? "${var.project_name}-preview-${data.aws_caller_identity.current.account_id}" : trimspace(var.preview_bucket_name)
  forms_drafts_bucket_name              = var.forms_drafts_bucket_name == null || trimspace(var.forms_drafts_bucket_name) == "" ? "${var.project_name}-drafts-${data.aws_caller_identity.current.account_id}" : trimspace(var.forms_drafts_bucket_name)
  forms_submissions_bucket_name         = var.forms_submissions_bucket_name == null || trimspace(var.forms_submissions_bucket_name) == "" ? "${var.project_name}-submissions-${data.aws_caller_identity.current.account_id}" : trimspace(var.forms_submissions_bucket_name)
  forms_drafts_preview_bucket_name      = var.forms_drafts_preview_bucket_name == null || trimspace(var.forms_drafts_preview_bucket_name) == "" ? "${var.project_name}-preview-drafts-${data.aws_caller_identity.current.account_id}" : trimspace(var.forms_drafts_preview_bucket_name)
  forms_submissions_preview_bucket_name = var.forms_submissions_preview_bucket_name == null || trimspace(var.forms_submissions_preview_bucket_name) == "" ? "${var.project_name}-preview-submissions-${data.aws_caller_identity.current.account_id}" : trimspace(var.forms_submissions_preview_bucket_name)
  forms_readonly_role_name              = var.forms_readonly_role_name == null || trimspace(var.forms_readonly_role_name) == "" ? "${var.project_name}-forms-readonly" : trimspace(var.forms_readonly_role_name)
  forms_readonly_role_assume_principals = length(var.forms_readonly_role_assume_principals) > 0 ? var.forms_readonly_role_assume_principals : ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"]
  effective_site_bucket_names = [
    local.site_bucket_name,
    local.preview_bucket_name,
  ]
  github_repo_sub                      = "repo:${var.github_org}/${var.github_repo}:*"
  www_domain                           = "www.${var.domain_name}"
  include_www                          = var.www_record_mode != "none"
  create_www_alias_records             = var.www_record_mode == "alias"
  create_www_cname_record              = var.www_record_mode == "cname"
  preview_wildcard_domain              = "*.preview.${var.domain_name}"
  release_wildcard_domain              = "*.release.${var.domain_name}"
  distribution_aliases                 = concat([var.domain_name], local.certificate_san_names)
  preview_distribution_aliases         = [local.preview_wildcard_domain]
  certificate_san_names                = concat([local.release_wildcard_domain], local.include_www ? [local.www_domain] : [])
  origin_id                            = "s3-${local.site_bucket_name}"
  preview_origin_id                    = "s3-${local.preview_bucket_name}"
  redirect_origin_id                   = "s3-${local.site_bucket_name}-redirect"
  preview_redirect_origin_id           = "s3-${local.preview_bucket_name}-redirect"
  forms_api_origin_id                  = "forms-api-prod-url"
  forms_api_preview_origin_id          = "forms-api-preview-url"
  forms_api_origin_domain_name         = trimsuffix(replace(aws_lambda_function_url.forms_api_prod.function_url, "https://", ""), "/")
  forms_api_preview_origin_domain_name = trimsuffix(replace(aws_lambda_function_url.forms_api_preview.function_url, "https://", ""), "/")
  site_oac_name                        = "${var.project_name}-oac"
  index_rewrite_function_name          = "${var.project_name}-index-rewrite"
  preview_router_function_name         = "${var.project_name}-preview-router"
  site_security_headers_policy_name    = "${var.project_name}-site-security-headers"
  provided_hosted_zone_id              = var.hosted_zone_id == null || trimspace(var.hosted_zone_id) == "" ? null : trimspace(var.hosted_zone_id)
  manage_hosted_zone                   = local.provided_hosted_zone_id == null
  route53_zone_id                      = local.manage_hosted_zone ? aws_route53_zone.site[0].zone_id : local.provided_hosted_zone_id
  cloudfront_hosted_zone_id            = "Z2FDTNDATAQYW2"
  acm_validation_domains               = local.distribution_aliases
  unmanaged_acm_validation_domains = [
    for domain in local.certificate_san_names : domain
    if !contains(local.acm_validation_domains, domain)
  ]
  normalized_extra_dns_records = [
    for record in var.extra_dns_records : merge(record, {
      name = trimspace(record.name) == "" || trimspace(record.name) == "@" ? var.domain_name : trimspace(record.name)
      type = upper(trimspace(record.type))
      ttl  = try(record.ttl, 300)
    })
  ]
  extra_dns_records_map = {
    for idx, record in local.normalized_extra_dns_records : tostring(idx) => record
  }
  ga_measurement_id_production = var.ga_measurement_id_production == null || trimspace(var.ga_measurement_id_production) == "" ? null : trimspace(var.ga_measurement_id_production)
  ga_measurement_id_preview    = var.ga_measurement_id_preview == null || trimspace(var.ga_measurement_id_preview) == "" ? null : trimspace(var.ga_measurement_id_preview)
  sentry_dsn_production        = var.sentry_dsn_production == null || trimspace(var.sentry_dsn_production) == "" ? null : trimspace(var.sentry_dsn_production)
  sentry_dsn_preview           = var.sentry_dsn_preview == null || trimspace(var.sentry_dsn_preview) == "" ? null : trimspace(var.sentry_dsn_preview)
  sentry_org                   = var.sentry_org == null || trimspace(var.sentry_org) == "" ? null : trimspace(var.sentry_org)
  sentry_project               = var.sentry_project == null || trimspace(var.sentry_project) == "" ? null : trimspace(var.sentry_project)
  sentry_auth_token            = var.sentry_auth_token == null || trimspace(var.sentry_auth_token) == "" ? null : trimspace(var.sentry_auth_token)
  recaptcha_project_id         = var.recaptcha_project_id == null || trimspace(var.recaptcha_project_id) == "" ? null : trimspace(var.recaptcha_project_id)
  recaptcha_site_key           = var.recaptcha_site_key == null || trimspace(var.recaptcha_site_key) == "" ? null : trimspace(var.recaptcha_site_key)
  forms_email_mail_from_domain = "${var.forms_email_mail_from_subdomain}.${var.forms_email_verification_domain}"
  forms_email_dmarc_value = join("; ", compact([
    "v=DMARC1",
    "p=${var.forms_email_dmarc_policy}",
    "adkim=s",
    "aspf=r",
    var.forms_email_dmarc_aggregate_report_address == null || trimspace(var.forms_email_dmarc_aggregate_report_address) == "" ? null : "rua=mailto:${trimspace(var.forms_email_dmarc_aggregate_report_address)}",
  ]))
  resend_domain_records = jsondecode(data.external.resend_domain.result.records_json)
  resend_domain_records_map = {
    for record in local.resend_domain_records : record.id => record
  }
  alert_topic_name = var.alert_topic_name == null || trimspace(var.alert_topic_name) == "" ? "${var.project_name}-alerts" : trimspace(var.alert_topic_name)
  normalized_alert_email_endpoints = distinct([
    for endpoint in var.alert_email_endpoints : trimspace(endpoint)
    if trimspace(endpoint) != ""
  ])
  # Submission notifications (INS-35) live in their OWN stack —
  # infrastructure/submission-notifications — which owns the topic and the S3
  # event notifications. This stack only has to know the topic ARN so the forms
  # API can publish to it; it neither creates nor owns the topic.
  normalized_submission_notification_emails = distinct([
    for endpoint in var.submission_notification_email_endpoints : trimspace(endpoint)
    if trimspace(endpoint) != ""
  ])
  enable_submission_notifications = trimspace(var.submission_notifications_topic_arn) != ""
  has_sentry_auth_token           = nonsensitive(local.sentry_auth_token != null)
  effective_alarm_actions         = concat(var.alarm_actions, length(local.normalized_alert_email_endpoints) > 0 ? [aws_sns_topic.infrastructure_alerts[0].arn] : [])
  github_environment_names        = toset(["production", "preview"])
  github_environment_variables = {
    production = merge(
      {
        AWS_ROLE_ARN       = aws_iam_role.github_actions.arn
        S3_BUCKET          = aws_s3_bucket.site.id
        CLOUDFRONT_DIST_ID = aws_cloudfront_distribution.site.id
        FORMS_API_URL      = "/api"
      },
      local.ga_measurement_id_production == null ? {} : {
        GA_MEASUREMENT_ID = local.ga_measurement_id_production
      },
      local.sentry_dsn_production == null ? {} : {
        PUBLIC_SENTRY_DSN         = local.sentry_dsn_production
        PUBLIC_SENTRY_ENVIRONMENT = "production"
      },
      local.sentry_org == null ? {} : {
        SENTRY_ORG = local.sentry_org
      },
      local.sentry_project == null ? {} : {
        SENTRY_PROJECT = local.sentry_project
      },
      local.recaptcha_site_key == null ? {} : {
        RECAPTCHA_SITE_KEY = local.recaptcha_site_key
      }
    )
    preview = merge(
      {
        AWS_ROLE_ARN       = aws_iam_role.github_actions.arn
        S3_BUCKET          = aws_s3_bucket.preview.id
        CLOUDFRONT_DIST_ID = aws_cloudfront_distribution.preview.id
        FORMS_API_URL      = "/api"
      },
      local.ga_measurement_id_preview == null ? {} : {
        GA_MEASUREMENT_ID = local.ga_measurement_id_preview
      },
      local.sentry_dsn_preview == null ? {} : {
        PUBLIC_SENTRY_DSN         = local.sentry_dsn_preview
        PUBLIC_SENTRY_ENVIRONMENT = "preview"
      },
      local.recaptcha_site_key == null ? {} : {
        RECAPTCHA_SITE_KEY = local.recaptcha_site_key
      }
    )
  }
  github_environment_variable_bindings = merge([
    for environment_name, env_vars in local.github_environment_variables : {
      for variable_name, variable_value in env_vars :
      "${environment_name}:${variable_name}" => {
        environment = environment_name
        name        = variable_name
        value       = variable_value
      }
    }
  ]...)
  content_security_policy = join(" ", [
    "default-src 'self';",
    "base-uri 'self';",
    "object-src 'none';",
    "frame-ancestors 'self';",
    "form-action 'self';",
    # NOTE: Disqus sources are intentionally still allowed here even though the
    # Disqus embed was removed from the site. This value is SHARED by the
    # preview and prod response-headers policies, and prod has not
    # yet dropped Disqus. Removing the Disqus allowances now would tighten prod's
    # CSP too and could break any Disqus still live there. Leaving them is inert
    # (an unused allowance never breaks anything). Drop these when this branch
    # merges to prod so both distributions lose Disqus together.
    "img-src 'self' data: blob: https://tile.openstreetmap.org https://i.ytimg.com https://www.google-analytics.com https://stats.g.doubleclick.net https://c.disquscdn.com https://*.disqus.com https://www.gstatic.com https://www.google.com;",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.googletagmanager.com https://www.google.com https://www.gstatic.com https://policeconduct.disqus.com https://*.disqus.com;",
    "style-src 'self' 'unsafe-inline';",
    "connect-src 'self' https://www.google-analytics.com https://region1.google-analytics.com https://www.googletagmanager.com https://www.google.com https://www.gstatic.com https://policeconduct.disqus.com https://*.disqus.com https://*.ingest.us.sentry.io https://*.sentry.io;",
    "font-src 'self' data:;",
    "frame-src 'self' https://www.youtube.com https://www.google.com https://recaptcha.google.com https://disqus.com https://*.disqus.com;",
    "worker-src 'self' blob:;",
    "upgrade-insecure-requests",
  ])
  permissions_policy = join(", ", [
    "accelerometer=()",
    "autoplay=(self \"https://www.youtube.com\")",
    "camera=()",
    "clipboard-read=()",
    "clipboard-write=(self)",
    "encrypted-media=(self \"https://www.youtube.com\")",
    "fullscreen=(self \"https://www.youtube.com\")",
    "geolocation=()",
    "gyroscope=()",
    "magnetometer=()",
    "microphone=()",
    "payment=()",
    "picture-in-picture=(self \"https://www.youtube.com\")",
    "publickey-credentials-get=(self)",
    "usb=()",
  ])
}

locals {
  existing_site_oac_id             = trimspace(try(data.external.cloudfront_existing.result.oac_id, ""))
  existing_index_rewrite_arn       = trimspace(try(data.external.cloudfront_existing.result.index_function_arn, ""))
  existing_preview_router_arn      = trimspace(try(data.external.cloudfront_existing.result.preview_function_arn, ""))
  existing_site_distribution_id    = trimspace(try(data.external.cloudfront_existing.result.site_distribution_id, ""))
  existing_preview_distribution_id = trimspace(try(data.external.cloudfront_existing.result.preview_distribution_id, ""))
}

data "archive_file" "forms_api_lambda" {
  type        = "zip"
  source_dir  = "${path.module}/lambdas/forms-api"
  output_path = "${path.module}/lambdas/forms-api.zip"
  # Match deploy-forms-api.sh: runtime files only, never local tests/coverage.
  excludes = setsubtract(
    fileset("${path.module}/lambdas/forms-api", "**"),
    setunion(
      toset(["index.mjs", "package.json"]),
      fileset("${path.module}/lambdas/forms-api", "native-domexception/**"),
      fileset("${path.module}/lambdas/forms-api", "node_modules/**")
    )
  )
}

resource "aws_s3_bucket" "terraform_state" {
  bucket        = local.state_bucket_name
  force_destroy = var.state_bucket_force_destroy
}

resource "aws_s3_bucket_public_access_block" "terraform_state" {
  bucket = aws_s3_bucket.terraform_state.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "terraform_state" {
  bucket = aws_s3_bucket.terraform_state.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_versioning" "terraform_state" {
  bucket = aws_s3_bucket.terraform_state.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "terraform_state" {
  bucket = aws_s3_bucket.terraform_state.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

data "aws_iam_policy_document" "state_bucket_tls_only" {
  statement {
    sid    = "DenyInsecureTransport"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.terraform_state.arn,
      "${aws_s3_bucket.terraform_state.arn}/*",
    ]

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "terraform_state_tls_only" {
  bucket = aws_s3_bucket.terraform_state.id
  policy = data.aws_iam_policy_document.state_bucket_tls_only.json
}

resource "aws_s3_bucket" "preview" {
  bucket        = local.preview_bucket_name
  force_destroy = var.preview_bucket_force_destroy

  tags = {
    Environment = "preview"
  }
}

resource "aws_s3_bucket_public_access_block" "preview" {
  bucket = aws_s3_bucket.preview.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "preview" {
  bucket = aws_s3_bucket.preview.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_versioning" "preview" {
  bucket = aws_s3_bucket.preview.id

  versioning_configuration {
    status = "Enabled"
  }
}

# Versioning above means `aws s3 rm` -- what cleanup-preview.yml runs when a PR
# closes -- only writes a delete marker. The object becomes noncurrent and keeps
# billing, so tearing down a preview reclaimed nothing and the object count only
# ever grew. Measured on 2026-11-01, before this rule existed: 5,589,610 objects
# and 95.7 GB billed, against 17.7 GB of current versions (INS-106).
#
# 7 days, per the board's decision on INS-106. A preview is disposable build
# output reproducible from its commit, so a week is ample room to notice a
# mistaken delete. Current versions are untouched, so live previews for open
# PRs keep serving normally.
resource "aws_s3_bucket_lifecycle_configuration" "preview" {
  bucket = aws_s3_bucket.preview.id

  rule {
    id     = "expire-noncurrent-preview-versions"
    status = "Enabled"

    # Applies to named previews, PR builds, and root diagnostic pages.
    filter {}

    noncurrent_version_expiration {
      noncurrent_days = 7
    }

    # Sweep the delete marker once every version beneath it has expired;
    # otherwise the markers accumulate as billable objects forever.
    expiration {
      expired_object_delete_marker = true
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }

  depends_on = [aws_s3_bucket_versioning.preview]
}

resource "aws_s3_bucket_server_side_encryption_configuration" "preview" {
  bucket = aws_s3_bucket.preview.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket" "forms_drafts" {
  bucket        = local.forms_drafts_bucket_name
  force_destroy = var.forms_drafts_bucket_force_destroy

  tags = {
    Environment = "production"
  }
}

resource "aws_kms_key" "forms_drafts" {
  description         = "KMS key for ${var.project_name} form drafts bucket."
  enable_key_rotation = true

  tags = {
    Environment = "production"
  }
}

resource "aws_kms_alias" "forms_drafts" {
  name          = "alias/${var.project_name}-forms-drafts"
  target_key_id = aws_kms_key.forms_drafts.key_id
}

resource "aws_s3_bucket_public_access_block" "forms_drafts" {
  bucket = aws_s3_bucket.forms_drafts.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "forms_drafts" {
  bucket = aws_s3_bucket.forms_drafts.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_versioning" "forms_drafts" {
  bucket = aws_s3_bucket.forms_drafts.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "forms_drafts" {
  bucket = aws_s3_bucket.forms_drafts.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.forms_drafts.arn
    }
  }
}

resource "aws_s3_bucket" "forms_submissions" {
  bucket        = local.forms_submissions_bucket_name
  force_destroy = var.forms_submissions_bucket_force_destroy

  tags = {
    Environment = "production"
  }
}

resource "aws_kms_key" "forms_submissions" {
  description         = "KMS key for ${var.project_name} form submissions bucket."
  enable_key_rotation = true

  tags = {
    Environment = "production"
  }
}

resource "aws_kms_alias" "forms_submissions" {
  name          = "alias/${var.project_name}-forms-submissions"
  target_key_id = aws_kms_key.forms_submissions.key_id
}

resource "aws_s3_bucket_public_access_block" "forms_submissions" {
  bucket = aws_s3_bucket.forms_submissions.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "forms_submissions" {
  bucket = aws_s3_bucket.forms_submissions.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_versioning" "forms_submissions" {
  bucket = aws_s3_bucket.forms_submissions.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "forms_submissions" {
  bucket = aws_s3_bucket.forms_submissions.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.forms_submissions.arn
    }
  }
}

resource "aws_s3_bucket" "forms_drafts_preview" {
  bucket        = local.forms_drafts_preview_bucket_name
  force_destroy = var.forms_drafts_preview_bucket_force_destroy

  tags = {
    Environment = "preview"
  }
}

resource "aws_kms_key" "forms_drafts_preview" {
  description         = "KMS key for ${var.project_name} preview form drafts bucket."
  enable_key_rotation = true

  tags = {
    Environment = "preview"
  }
}

resource "aws_kms_alias" "forms_drafts_preview" {
  name          = "alias/${var.project_name}-preview-forms-drafts"
  target_key_id = aws_kms_key.forms_drafts_preview.key_id
}

resource "aws_s3_bucket_public_access_block" "forms_drafts_preview" {
  bucket = aws_s3_bucket.forms_drafts_preview.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "forms_drafts_preview" {
  bucket = aws_s3_bucket.forms_drafts_preview.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_versioning" "forms_drafts_preview" {
  bucket = aws_s3_bucket.forms_drafts_preview.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "forms_drafts_preview" {
  bucket = aws_s3_bucket.forms_drafts_preview.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.forms_drafts_preview.arn
    }
  }
}

resource "aws_s3_bucket" "forms_submissions_preview" {
  bucket        = local.forms_submissions_preview_bucket_name
  force_destroy = var.forms_submissions_preview_bucket_force_destroy

  tags = {
    Environment = "preview"
  }
}

resource "aws_kms_key" "forms_submissions_preview" {
  description         = "KMS key for ${var.project_name} preview form submissions bucket."
  enable_key_rotation = true

  tags = {
    Environment = "preview"
  }
}

resource "aws_kms_alias" "forms_submissions_preview" {
  name          = "alias/${var.project_name}-preview-forms-submissions"
  target_key_id = aws_kms_key.forms_submissions_preview.key_id
}

resource "aws_s3_bucket_public_access_block" "forms_submissions_preview" {
  bucket = aws_s3_bucket.forms_submissions_preview.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "forms_submissions_preview" {
  bucket = aws_s3_bucket.forms_submissions_preview.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_versioning" "forms_submissions_preview" {
  bucket = aws_s3_bucket.forms_submissions_preview.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "forms_submissions_preview" {
  bucket = aws_s3_bucket.forms_submissions_preview.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.forms_submissions_preview.arn
    }
  }
}

data "aws_iam_policy_document" "forms_drafts_bucket_policy" {
  statement {
    sid    = "DenyInsecureTransport"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.forms_drafts.arn,
      "${aws_s3_bucket.forms_drafts.arn}/*",
    ]

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  statement {
    sid    = "DenyUnencryptedObjectUploads"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.forms_drafts.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption"
      values   = ["aws:kms"]
    }
  }

  statement {
    sid    = "DenyWrongKmsKey"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.forms_drafts.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption-aws-kms-key-id"
      values   = [aws_kms_key.forms_drafts.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "forms_drafts" {
  bucket = aws_s3_bucket.forms_drafts.id
  policy = data.aws_iam_policy_document.forms_drafts_bucket_policy.json
}

data "aws_iam_policy_document" "forms_submissions_bucket_policy" {
  statement {
    sid    = "DenyInsecureTransport"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.forms_submissions.arn,
      "${aws_s3_bucket.forms_submissions.arn}/*",
    ]

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  statement {
    sid    = "DenyUnencryptedObjectUploads"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.forms_submissions.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption"
      values   = ["aws:kms"]
    }
  }

  statement {
    sid    = "DenyWrongKmsKey"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.forms_submissions.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption-aws-kms-key-id"
      values   = [aws_kms_key.forms_submissions.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "forms_submissions" {
  bucket = aws_s3_bucket.forms_submissions.id
  policy = data.aws_iam_policy_document.forms_submissions_bucket_policy.json
}

data "aws_iam_policy_document" "forms_drafts_preview_bucket_policy" {
  statement {
    sid    = "DenyInsecureTransport"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.forms_drafts_preview.arn,
      "${aws_s3_bucket.forms_drafts_preview.arn}/*",
    ]

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  statement {
    sid    = "DenyUnencryptedObjectUploads"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.forms_drafts_preview.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption"
      values   = ["aws:kms"]
    }
  }

  statement {
    sid    = "DenyWrongKmsKey"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.forms_drafts_preview.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption-aws-kms-key-id"
      values   = [aws_kms_key.forms_drafts_preview.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "forms_drafts_preview" {
  bucket = aws_s3_bucket.forms_drafts_preview.id
  policy = data.aws_iam_policy_document.forms_drafts_preview_bucket_policy.json
}

data "aws_iam_policy_document" "forms_submissions_preview_bucket_policy" {
  statement {
    sid    = "DenyInsecureTransport"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.forms_submissions_preview.arn,
      "${aws_s3_bucket.forms_submissions_preview.arn}/*",
    ]

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  statement {
    sid    = "DenyUnencryptedObjectUploads"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.forms_submissions_preview.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption"
      values   = ["aws:kms"]
    }
  }

  statement {
    sid    = "DenyWrongKmsKey"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.forms_submissions_preview.arn}/*"]

    condition {
      test     = "StringNotEquals"
      variable = "s3:x-amz-server-side-encryption-aws-kms-key-id"
      values   = [aws_kms_key.forms_submissions_preview.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "forms_submissions_preview" {
  bucket = aws_s3_bucket.forms_submissions_preview.id
  policy = data.aws_iam_policy_document.forms_submissions_preview_bucket_policy.json
}

data "aws_iam_policy_document" "forms_lambda_assume_role" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# The production and preview forms Lambdas each have their own role, so neither
# can reach the other environment's buckets, keys or logs.
resource "aws_iam_role" "forms_lambda" {
  name               = "${var.project_name}-forms-lambda"
  assume_role_policy = data.aws_iam_policy_document.forms_lambda_assume_role.json
}

resource "aws_iam_role" "forms_lambda_preview" {
  name               = "${var.project_name}-forms-lambda-preview"
  assume_role_policy = data.aws_iam_policy_document.forms_lambda_assume_role.json
}

resource "random_password" "forms_email_verification_hmac_secret" {
  length  = 64
  special = false
}

data "aws_iam_policy_document" "forms_lambda_permissions" {
  statement {
    sid       = "IdentifyKnownFormReleases"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.release_data["prod"].arn}/builds/*/data/dynamic.json"]
  }
  statement {
    sid       = "DistinguishMissingFormReleases"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.release_data["prod"].arn]
  }

  statement {
    sid    = "CloudWatchLogsWrite"
    effect = "Allow"
    actions = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = [
      "arn:aws:logs:*:${data.aws_caller_identity.current.account_id}:log-group:/aws/lambda/${var.project_name}-forms-api-prod",
      "arn:aws:logs:*:${data.aws_caller_identity.current.account_id}:log-group:/aws/lambda/${var.project_name}-forms-api-prod:*",
    ]
  }

  statement {
    sid    = "DraftBucketWrite"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:PutObjectTagging",
    ]
    resources = ["${aws_s3_bucket.forms_drafts.arn}/*"]
  }

  statement {
    sid    = "DraftBucketRead"
    effect = "Allow"
    actions = [
      "s3:GetObject",
    ]
    resources = ["${aws_s3_bucket.forms_drafts.arn}/*"]
  }

  statement {
    sid    = "SubmissionBucketWrite"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:PutObjectTagging",
    ]
    resources = ["${aws_s3_bucket.forms_submissions.arn}/*"]
  }

  statement {
    sid    = "SubmissionBucketRead"
    effect = "Allow"
    actions = [
      "s3:GetObject",
    ]
    resources = ["${aws_s3_bucket.forms_submissions.arn}/*"]
  }

  statement {
    sid    = "DraftBucketKmsEncrypt"
    effect = "Allow"
    actions = [
      "kms:Encrypt",
      "kms:GenerateDataKey",
      "kms:DescribeKey",
    ]
    resources = [aws_kms_key.forms_drafts.arn]
  }

  statement {
    sid    = "DraftBucketKmsDecrypt"
    effect = "Allow"
    actions = [
      "kms:Decrypt",
      "kms:DescribeKey",
    ]
    resources = [aws_kms_key.forms_drafts.arn]
  }

  statement {
    sid    = "SubmissionBucketKmsEncrypt"
    effect = "Allow"
    actions = [
      "kms:Encrypt",
      "kms:GenerateDataKey",
      "kms:DescribeKey",
    ]
    resources = [aws_kms_key.forms_submissions.arn]
  }

  statement {
    sid    = "SubmissionBucketKmsDecrypt"
    effect = "Allow"
    actions = [
      "kms:Decrypt",
      "kms:DescribeKey",
    ]
    resources = [aws_kms_key.forms_submissions.arn]
  }

  statement {
    sid       = "SesSendVerificationEmail"
    effect    = "Allow"
    actions   = ["ses:SendEmail"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "ses:FromAddress"
      values   = [var.forms_email_verification_from_address]
    }
  }

  dynamic "statement" {
    for_each = local.enable_submission_notifications ? [1] : []

    content {
      sid       = "PublishSubmissionNotifications"
      effect    = "Allow"
      actions   = ["sns:Publish"]
      resources = [trimspace(var.submission_notifications_topic_arn)]
    }
  }
}

resource "aws_iam_role_policy" "forms_lambda_permissions" {
  name   = "${var.project_name}-forms-lambda"
  role   = aws_iam_role.forms_lambda.id
  policy = data.aws_iam_policy_document.forms_lambda_permissions.json
}

data "aws_iam_policy_document" "forms_lambda_preview_permissions" {
  statement {
    sid       = "IdentifyKnownFormReleases"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.release_data["preview"].arn}/builds/*/data/dynamic.json"]
  }
  statement {
    sid       = "DistinguishMissingFormReleases"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.release_data["preview"].arn]
  }

  statement {
    sid    = "CloudWatchLogsWrite"
    effect = "Allow"
    actions = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = [
      "arn:aws:logs:*:${data.aws_caller_identity.current.account_id}:log-group:/aws/lambda/${var.project_name}-forms-api-preview",
      "arn:aws:logs:*:${data.aws_caller_identity.current.account_id}:log-group:/aws/lambda/${var.project_name}-forms-api-preview:*",
    ]
  }

  statement {
    sid    = "PreviewDraftBucketWriteRead"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:PutObjectTagging",
      "s3:GetObject",
    ]
    resources = ["${aws_s3_bucket.forms_drafts_preview.arn}/*"]
  }

  statement {
    sid    = "PreviewSubmissionBucketWrite"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:PutObjectTagging",
    ]
    resources = ["${aws_s3_bucket.forms_submissions_preview.arn}/*"]
  }

  statement {
    sid    = "PreviewSubmissionBucketRead"
    effect = "Allow"
    actions = [
      "s3:GetObject",
    ]
    resources = ["${aws_s3_bucket.forms_submissions_preview.arn}/*"]
  }

  statement {
    sid    = "PreviewDraftBucketKmsEncryptDecrypt"
    effect = "Allow"
    actions = [
      "kms:Encrypt",
      "kms:GenerateDataKey",
      "kms:Decrypt",
      "kms:DescribeKey",
    ]
    resources = [aws_kms_key.forms_drafts_preview.arn]
  }

  statement {
    sid    = "PreviewSubmissionBucketKmsEncrypt"
    effect = "Allow"
    actions = [
      "kms:Encrypt",
      "kms:GenerateDataKey",
      "kms:DescribeKey",
    ]
    resources = [aws_kms_key.forms_submissions_preview.arn]
  }

  statement {
    sid    = "PreviewSubmissionBucketKmsDecrypt"
    effect = "Allow"
    actions = [
      "kms:Decrypt",
      "kms:DescribeKey",
    ]
    resources = [aws_kms_key.forms_submissions_preview.arn]
  }

  statement {
    sid       = "SesSendVerificationEmail"
    effect    = "Allow"
    actions   = ["ses:SendEmail"]
    resources = ["*"]

    condition {
      test     = "StringEquals"
      variable = "ses:FromAddress"
      values   = [var.forms_email_verification_from_address]
    }
  }

  # Preview shares the notification topic so the pipe can be exercised end to end.
  dynamic "statement" {
    for_each = local.enable_submission_notifications ? [1] : []

    content {
      sid       = "PublishSubmissionNotifications"
      effect    = "Allow"
      actions   = ["sns:Publish"]
      resources = [trimspace(var.submission_notifications_topic_arn)]
    }
  }
}

resource "aws_iam_role_policy" "forms_lambda_preview_permissions" {
  name   = "${var.project_name}-forms-lambda-preview"
  role   = aws_iam_role.forms_lambda_preview.id
  policy = data.aws_iam_policy_document.forms_lambda_preview_permissions.json
}

data "aws_iam_policy_document" "forms_readonly_assume_role" {
  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "AWS"
      identifiers = local.forms_readonly_role_assume_principals
    }
  }
}

resource "aws_iam_role" "forms_readonly" {
  name               = local.forms_readonly_role_name
  assume_role_policy = data.aws_iam_policy_document.forms_readonly_assume_role.json
}

data "aws_iam_policy_document" "forms_readonly_permissions" {
  statement {
    sid    = "ReadSubmissionsBuckets"
    effect = "Allow"
    actions = [
      "s3:ListBucket",
    ]
    resources = [
      aws_s3_bucket.forms_submissions.arn,
      aws_s3_bucket.forms_submissions_preview.arn,
    ]
  }

  statement {
    sid    = "ReadSubmissionObjects"
    effect = "Allow"
    actions = [
      "s3:GetObject",
    ]
    resources = [
      "${aws_s3_bucket.forms_submissions.arn}/*",
      "${aws_s3_bucket.forms_submissions_preview.arn}/*",
    ]
  }

  statement {
    sid    = "DecryptSubmissionObjects"
    effect = "Allow"
    actions = [
      "kms:Decrypt",
      "kms:DescribeKey",
    ]
    resources = [
      aws_kms_key.forms_submissions.arn,
      aws_kms_key.forms_submissions_preview.arn,
    ]
  }
}

resource "aws_iam_role_policy" "forms_readonly_permissions" {
  name   = "${var.project_name}-forms-readonly"
  role   = aws_iam_role.forms_readonly.id
  policy = data.aws_iam_policy_document.forms_readonly_permissions.json
}

resource "aws_lambda_function" "forms_api_prod" {
  function_name = "${var.project_name}-forms-api-prod"
  role          = aws_iam_role.forms_lambda.arn
  handler       = "index.handler"
  runtime       = var.lambda_nodejs_runtime
  timeout       = 10
  # CPU scales with memory. At the 128 MB default a form submit took about 7
  # seconds, most of it in the reCAPTCHA client, and used 123 MB.
  memory_size = 1024

  filename         = data.archive_file.forms_api_lambda.output_path
  source_code_hash = data.archive_file.forms_api_lambda.output_base64sha256

  environment {
    variables = {
      RELEASE_DATA_BUCKET                  = aws_s3_bucket.release_data["prod"].id
      DRAFTS_BUCKET                        = aws_s3_bucket.forms_drafts.id
      DRAFTS_KMS_KEY_ID                    = aws_kms_key.forms_drafts.arn
      DRAFTS_PREFIX                        = "drafts/"
      SUBMISSIONS_BUCKET                   = aws_s3_bucket.forms_submissions.id
      SUBMISSIONS_KMS_KEY_ID               = aws_kms_key.forms_submissions.arn
      SUBMISSIONS_PREFIX                   = "submissions/"
      RECAPTCHA_PROJECT_ID                 = local.recaptcha_project_id == null ? "" : local.recaptcha_project_id
      RECAPTCHA_SITE_KEY                   = local.recaptcha_site_key == null ? "" : local.recaptcha_site_key
      RECAPTCHA_SERVICE_ACCOUNT_EMAIL      = var.recaptcha_service_account_email
      RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME = var.recaptcha_wif_provider_resource_name
      RECAPTCHA_WIF_AUDIENCE               = var.recaptcha_wif_audience
      RECAPTCHA_MIN_SCORE                  = tostring(var.recaptcha_min_score)
      DRAFT_ACTIVE_WINDOW_MS               = tostring(var.forms_draft_active_window_seconds * 1000)
      MAX_DRAFT_BYTES                      = tostring(var.forms_draft_max_bytes)
      EMAIL_VERIFICATION_FROM_ADDRESS      = var.forms_email_verification_from_address
      RESEND_API_KEY                       = var.forms_email_resend_api_key_production == null ? "" : var.forms_email_resend_api_key_production
      EMAIL_VERIFICATION_HMAC_SECRET       = random_password.forms_email_verification_hmac_secret.result
      EMAIL_VERIFICATION_TTL_SECONDS       = tostring(var.forms_email_verification_ttl_seconds)
      SUBMISSIONS_VERIFY_PREFIX            = "submissions/verify/"
      SENTRY_DSN                           = local.sentry_dsn_production == null ? "" : local.sentry_dsn_production
      SENTRY_ENVIRONMENT                   = "production"
      FORMS_ORIGIN_ENVIRONMENT             = "production"
      SUBMISSION_NOTIFICATIONS_TOPIC_ARN   = trimspace(var.submission_notifications_topic_arn)
      SUBMISSION_NOTIFICATION_RECIPIENTS   = join(",", local.normalized_submission_notification_emails)
    }
  }

  tags = {
    Environment = "production"
  }
}

resource "aws_lambda_function" "forms_api_preview" {
  function_name = "${var.project_name}-forms-api-preview"
  role          = aws_iam_role.forms_lambda_preview.arn
  handler       = "index.handler"
  runtime       = var.lambda_nodejs_runtime
  timeout       = 10
  # CPU scales with memory. At the 128 MB default a form submit took about 7
  # seconds, most of it in the reCAPTCHA client, and used 123 MB.
  memory_size = 1024

  filename         = data.archive_file.forms_api_lambda.output_path
  source_code_hash = data.archive_file.forms_api_lambda.output_base64sha256

  environment {
    variables = {
      RELEASE_DATA_BUCKET                  = aws_s3_bucket.release_data["preview"].id
      DRAFTS_BUCKET                        = aws_s3_bucket.forms_drafts_preview.id
      DRAFTS_KMS_KEY_ID                    = aws_kms_key.forms_drafts_preview.arn
      DRAFTS_PREFIX                        = "drafts/"
      SUBMISSIONS_BUCKET                   = aws_s3_bucket.forms_submissions_preview.id
      SUBMISSIONS_KMS_KEY_ID               = aws_kms_key.forms_submissions_preview.arn
      SUBMISSIONS_PREFIX                   = "submissions/"
      RECAPTCHA_PROJECT_ID                 = local.recaptcha_project_id == null ? "" : local.recaptcha_project_id
      RECAPTCHA_SITE_KEY                   = local.recaptcha_site_key == null ? "" : local.recaptcha_site_key
      RECAPTCHA_SERVICE_ACCOUNT_EMAIL      = var.recaptcha_service_account_email
      RECAPTCHA_WIF_PROVIDER_RESOURCE_NAME = var.recaptcha_wif_provider_resource_name
      RECAPTCHA_WIF_AUDIENCE               = var.recaptcha_wif_audience
      RECAPTCHA_MIN_SCORE                  = tostring(var.recaptcha_min_score)
      DRAFT_ACTIVE_WINDOW_MS               = tostring(var.forms_draft_active_window_seconds * 1000)
      MAX_DRAFT_BYTES                      = tostring(var.forms_draft_max_bytes)
      EMAIL_VERIFICATION_FROM_ADDRESS      = var.forms_email_verification_from_address
      RESEND_API_KEY                       = var.forms_email_resend_api_key_preview == null ? "" : var.forms_email_resend_api_key_preview
      EMAIL_VERIFICATION_HMAC_SECRET       = random_password.forms_email_verification_hmac_secret.result
      EMAIL_VERIFICATION_TTL_SECONDS       = tostring(var.forms_email_verification_ttl_seconds)
      SUBMISSIONS_VERIFY_PREFIX            = "submissions/verify/"
      SENTRY_DSN                           = local.sentry_dsn_preview == null ? "" : local.sentry_dsn_preview
      SENTRY_ENVIRONMENT                   = "preview"
      FORMS_ORIGIN_ENVIRONMENT             = "preview"
      SUBMISSION_NOTIFICATIONS_TOPIC_ARN   = trimspace(var.submission_notifications_topic_arn)
      # Preview shares the topic so the pipe can be exercised end to end
      # without writing a synthetic DSAR into the production submissions store.
      # The label prefixes the subject with [PREVIEW] so a drill is never
      # mistaken for a real request with a real clock on it.
      NOTIFICATION_ENV_LABEL             = "preview"
      SUBMISSION_NOTIFICATION_RECIPIENTS = join(",", local.normalized_submission_notification_emails)
    }
  }

  tags = {
    Environment = "preview"
  }
}

resource "aws_lambda_function_url" "forms_api_prod" {
  function_name      = aws_lambda_function.forms_api_prod.function_name
  authorization_type = "NONE"
}

resource "aws_lambda_function_url" "forms_api_preview" {
  function_name      = aws_lambda_function.forms_api_preview.function_name
  authorization_type = "NONE"
}

resource "aws_lambda_permission" "forms_api_function_url_prod" {
  statement_id           = "AllowPublicInvokeViaFunctionUrlProd"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.forms_api_prod.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_lambda_permission" "forms_api_function_url_preview" {
  statement_id           = "AllowPublicInvokeViaFunctionUrlPreview"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.forms_api_preview.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_wafv2_web_acl" "forms_api_cloudfront" {
  provider    = aws.us_east_1
  name        = "${var.project_name}-forms-api"
  description = "Global and API rate limiting for CloudFront traffic."
  scope       = "CLOUDFRONT"

  default_action {
    allow {}
  }

  # A rate-limited client must be told "slow down", not "this page does not exist".
  # This distribution maps 403 -> /404.html with ResponseCode 404, and /404.html
  # carries <meta name="robots" content="noindex,follow">. So a plain `block {}`
  # (HTTP 403) can mislabel a throttled request as a missing page. Returning 429
  # keeps the response out of that mapping, because custom_error_response only
  # rewrites the status codes it explicitly names (403 and 404 here).
  custom_response_body {
    key          = "site_rate_limited"
    content_type = "TEXT_HTML"
    content      = <<-EOT
      <!doctype html>
      <html lang="en"><head><meta charset="utf-8"><title>Rate limited</title></head>
      <body>
      <h1>Too many requests</h1>
      <p>Too many requests have been sent in a short time.
      Please slow down and retry after the interval given in the <code>Retry-After</code> header.</p>
      <p>If you are crawling or bulk-downloading the corpus, that is welcome &mdash; see
      <a href="https://www.policeconduct.org/data-and-methods/">Data and Methods</a>.</p>
      </body></html>
    EOT
  }

  custom_response_body {
    key          = "api_rate_limited"
    content_type = "APPLICATION_JSON"
    content      = "{\"error\":\"rate_limited\",\"message\":\"Too many requests. Retry after the interval given in the Retry-After header.\"}"
  }

  rule {
    name     = "RateLimitSitePerIp"
    priority = 1

    statement {
      rate_based_statement {
        limit              = var.site_rate_limit_per_5m
        aggregate_key_type = "IP"
      }
    }

    action {
      block {
        custom_response {
          response_code            = 429
          custom_response_body_key = "site_rate_limited"

          response_header {
            name  = "Retry-After"
            value = tostring(var.rate_limit_retry_after_seconds)
          }
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.project_name}-site-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "RateLimitApiPerIp"
    priority = 2

    statement {
      rate_based_statement {
        limit              = var.forms_api_rate_limit_per_5m
        aggregate_key_type = "IP"

        scope_down_statement {
          byte_match_statement {
            field_to_match {
              uri_path {}
            }

            positional_constraint = "STARTS_WITH"
            search_string         = "/api/"

            text_transformation {
              priority = 0
              type     = "NONE"
            }
          }
        }
      }
    }

    action {
      block {
        custom_response {
          response_code            = 429
          custom_response_body_key = "api_rate_limited"

          response_header {
            name  = "Retry-After"
            value = tostring(var.rate_limit_retry_after_seconds)
          }
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.project_name}-forms-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.project_name}-forms-api-acl"
    sampled_requests_enabled   = true
  }
}

resource "aws_sns_topic" "infrastructure_alerts" {
  count = length(local.normalized_alert_email_endpoints) > 0 ? 1 : 0
  name  = local.alert_topic_name
}

resource "aws_sns_topic_subscription" "infrastructure_alert_emails" {
  for_each = length(local.normalized_alert_email_endpoints) > 0 ? toset(local.normalized_alert_email_endpoints) : []

  topic_arn = aws_sns_topic.infrastructure_alerts[0].arn
  protocol  = "email"
  endpoint  = each.value
}

resource "aws_cloudwatch_metric_alarm" "forms_api_prod_errors" {
  alarm_name          = "${var.project_name}-forms-api-prod-errors"
  alarm_description   = "Forms API prod Lambda is returning errors."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.forms_api_alarm_5xx_threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  dimensions = {
    FunctionName = aws_lambda_function.forms_api_prod.function_name
  }

  tags = {
    Environment = "production"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_prod_duration_p95" {
  alarm_name          = "${var.project_name}-forms-api-prod-duration-p95"
  alarm_description   = "Forms API prod Lambda p95 duration is above threshold."
  namespace           = "AWS/Lambda"
  metric_name         = "Duration"
  extended_statistic  = "p95"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.forms_api_alarm_latency_p95_ms_threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  dimensions = {
    FunctionName = aws_lambda_function.forms_api_prod.function_name
  }

  tags = {
    Environment = "production"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_prod_throttles" {
  alarm_name          = "${var.project_name}-forms-api-prod-throttles"
  alarm_description   = "Forms API prod Lambda is throttling."
  namespace           = "AWS/Lambda"
  metric_name         = "Throttles"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.forms_lambda_alarm_throttles_threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  dimensions = {
    FunctionName = aws_lambda_function.forms_api_prod.function_name
  }

  tags = {
    Environment = "production"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_preview_errors" {
  alarm_name          = "${var.project_name}-forms-api-preview-errors"
  alarm_description   = "Forms API preview Lambda is returning errors."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.forms_api_alarm_5xx_threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  dimensions = {
    FunctionName = aws_lambda_function.forms_api_preview.function_name
  }

  tags = {
    Environment = "preview"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_preview_duration_p95" {
  alarm_name          = "${var.project_name}-forms-api-preview-duration-p95"
  alarm_description   = "Forms API preview Lambda p95 duration is above threshold."
  namespace           = "AWS/Lambda"
  metric_name         = "Duration"
  extended_statistic  = "p95"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.forms_api_alarm_latency_p95_ms_threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  dimensions = {
    FunctionName = aws_lambda_function.forms_api_preview.function_name
  }

  tags = {
    Environment = "preview"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_preview_throttles" {
  alarm_name          = "${var.project_name}-forms-api-preview-throttles"
  alarm_description   = "Forms API preview Lambda is throttling."
  namespace           = "AWS/Lambda"
  metric_name         = "Throttles"
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = var.forms_lambda_alarm_throttles_threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  dimensions = {
    FunctionName = aws_lambda_function.forms_api_preview.function_name
  }

  tags = {
    Environment = "preview"
  }
}

resource "aws_cloudwatch_log_metric_filter" "forms_api_prod_verification_email_failed" {
  name           = "${var.project_name}-forms-api-prod-verification-email-failed"
  log_group_name = "/aws/lambda/${aws_lambda_function.forms_api_prod.function_name}"
  pattern        = "{ $.msg = \"forms.submit.verification_email_failed\" }"

  metric_transformation {
    name      = "${var.project_name}-forms-api-prod-verification-email-failed"
    namespace = "${var.project_name}/FormsApi"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_prod_verification_email_failed" {
  alarm_name          = "${var.project_name}-forms-api-prod-verification-email-failed"
  alarm_description   = "Forms API prod Lambda failed to send verification email."
  namespace           = "${var.project_name}/FormsApi"
  metric_name         = aws_cloudwatch_log_metric_filter.forms_api_prod_verification_email_failed.metric_transformation[0].name
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  tags = {
    Environment = "production"
  }
}

resource "aws_cloudwatch_log_metric_filter" "forms_api_prod_verification_email_not_sent" {
  name           = "${var.project_name}-forms-api-prod-verification-email-not-sent"
  log_group_name = "/aws/lambda/${aws_lambda_function.forms_api_prod.function_name}"
  pattern        = "{ $.msg = \"forms.submit.verification_email_not_sent\" }"

  metric_transformation {
    name      = "${var.project_name}-forms-api-prod-verification-email-not-sent"
    namespace = "${var.project_name}/FormsApi"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_prod_verification_email_not_sent" {
  alarm_name          = "${var.project_name}-forms-api-prod-verification-email-not-sent"
  alarm_description   = "Forms API prod Lambda could not prepare a verification email."
  namespace           = "${var.project_name}/FormsApi"
  metric_name         = aws_cloudwatch_log_metric_filter.forms_api_prod_verification_email_not_sent.metric_transformation[0].name
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  tags = {
    Environment = "production"
  }
}

resource "aws_cloudwatch_log_metric_filter" "forms_api_preview_verification_email_failed" {
  name           = "${var.project_name}-forms-api-preview-verification-email-failed"
  log_group_name = "/aws/lambda/${aws_lambda_function.forms_api_preview.function_name}"
  pattern        = "{ $.msg = \"forms.submit.verification_email_failed\" }"

  metric_transformation {
    name      = "${var.project_name}-forms-api-preview-verification-email-failed"
    namespace = "${var.project_name}/FormsApi"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_preview_verification_email_failed" {
  alarm_name          = "${var.project_name}-forms-api-preview-verification-email-failed"
  alarm_description   = "Forms API preview Lambda failed to send verification email."
  namespace           = "${var.project_name}/FormsApi"
  metric_name         = aws_cloudwatch_log_metric_filter.forms_api_preview_verification_email_failed.metric_transformation[0].name
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  tags = {
    Environment = "preview"
  }
}

resource "aws_cloudwatch_log_metric_filter" "forms_api_preview_verification_email_not_sent" {
  name           = "${var.project_name}-forms-api-preview-verification-email-not-sent"
  log_group_name = "/aws/lambda/${aws_lambda_function.forms_api_preview.function_name}"
  pattern        = "{ $.msg = \"forms.submit.verification_email_not_sent\" }"

  metric_transformation {
    name      = "${var.project_name}-forms-api-preview-verification-email-not-sent"
    namespace = "${var.project_name}/FormsApi"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_preview_verification_email_not_sent" {
  alarm_name          = "${var.project_name}-forms-api-preview-verification-email-not-sent"
  alarm_description   = "Forms API preview Lambda could not prepare a verification email."
  namespace           = "${var.project_name}/FormsApi"
  metric_name         = aws_cloudwatch_log_metric_filter.forms_api_preview_verification_email_not_sent.metric_transformation[0].name
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  tags = {
    Environment = "preview"
  }
}

# The forms API logs these staff-notification failures at error level. Each one
# gets a metric filter and alarm per environment, like the verification email
# alarms above. The warn-level configuration lines (topic_not_configured,
# recipients_not_configured) get no alarm of their own: when they leave nobody
# told, nobody_told is logged and alarms.
locals {
  forms_notify_failure_alarms = {
    nobody_told         = "did not tell anyone about a confirmed submission"
    publish_failed      = "failed to publish a submission notification to SNS"
    email_failed        = "failed to send the staff notification email"
    email_misconfigured = "is missing staff notification email settings"
    receipt_failed      = "failed to write a notification receipt"
  }
}

resource "aws_cloudwatch_log_metric_filter" "forms_api_prod_notify_failed" {
  for_each = local.forms_notify_failure_alarms

  name           = "${var.project_name}-forms-api-prod-notify-${replace(each.key, "_", "-")}"
  log_group_name = "/aws/lambda/${aws_lambda_function.forms_api_prod.function_name}"
  pattern        = "{ $.msg = \"forms.notify.${each.key}\" }"

  metric_transformation {
    name      = "${var.project_name}-forms-api-prod-notify-${replace(each.key, "_", "-")}"
    namespace = "${var.project_name}/FormsApi"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_prod_notify_failed" {
  for_each = local.forms_notify_failure_alarms

  alarm_name          = "${var.project_name}-forms-api-prod-notify-${replace(each.key, "_", "-")}"
  alarm_description   = "Forms API prod Lambda ${each.value}."
  namespace           = "${var.project_name}/FormsApi"
  metric_name         = aws_cloudwatch_log_metric_filter.forms_api_prod_notify_failed[each.key].metric_transformation[0].name
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  tags = {
    Environment = "production"
  }
}

resource "aws_cloudwatch_log_metric_filter" "forms_api_preview_notify_failed" {
  for_each = local.forms_notify_failure_alarms

  name           = "${var.project_name}-forms-api-preview-notify-${replace(each.key, "_", "-")}"
  log_group_name = "/aws/lambda/${aws_lambda_function.forms_api_preview.function_name}"
  pattern        = "{ $.msg = \"forms.notify.${each.key}\" }"

  metric_transformation {
    name      = "${var.project_name}-forms-api-preview-notify-${replace(each.key, "_", "-")}"
    namespace = "${var.project_name}/FormsApi"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "forms_api_preview_notify_failed" {
  for_each = local.forms_notify_failure_alarms

  alarm_name          = "${var.project_name}-forms-api-preview-notify-${replace(each.key, "_", "-")}"
  alarm_description   = "Forms API preview Lambda ${each.value}."
  namespace           = "${var.project_name}/FormsApi"
  metric_name         = aws_cloudwatch_log_metric_filter.forms_api_preview_notify_failed[each.key].metric_transformation[0].name
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = local.effective_alarm_actions
  ok_actions          = local.effective_alarm_actions

  tags = {
    Environment = "preview"
  }
}

resource "aws_iam_openid_connect_provider" "github" {
  count = local.create_oidc_provider ? 1 : 0

  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = var.github_oidc_thumbprints
}

data "aws_iam_policy_document" "github_actions_assume_role" {
  statement {
    sid    = "GitHubActionsOidcAssumeRole"
    effect = "Allow"

    principals {
      type        = "Federated"
      identifiers = [local.oidc_provider_arn]
    }

    actions = ["sts:AssumeRoleWithWebIdentity"]

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = [local.github_repo_sub]
    }
  }
}

resource "aws_iam_role" "github_actions" {
  name               = var.role_name
  assume_role_policy = data.aws_iam_policy_document.github_actions_assume_role.json
  description        = "GitHub Actions OIDC role for ${var.github_org}/${var.github_repo}"
}

data "aws_iam_policy_document" "github_actions_permissions" {
  statement {
    sid    = "S3CreateBucket"
    effect = "Allow"

    actions = [
      "s3:CreateBucket",
      "s3:ListAllMyBuckets",
      "s3:GetAccountPublicAccessBlock",
      "s3:PutAccountPublicAccessBlock",
    ]
    resources = ["*"]
  }

  statement {
    sid    = "StateBucketAccess"
    effect = "Allow"

    actions = [
      "s3:GetBucketLocation",
      "s3:ListBucket",
      "s3:GetBucketVersioning",
      "s3:PutBucketVersioning",
      "s3:GetBucketPublicAccessBlock",
      "s3:PutBucketPublicAccessBlock",
      "s3:GetBucketPolicy",
      "s3:PutBucketPolicy",
      "s3:DeleteBucketPolicy",
      "s3:GetBucketTagging",
      "s3:PutBucketTagging",
      "s3:DeleteBucketTagging",
      "s3:GetBucketOwnershipControls",
      "s3:PutBucketOwnershipControls",
      "s3:GetEncryptionConfiguration",
      "s3:PutEncryptionConfiguration",
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
      "s3:GetObjectVersion",
    ]
    resources = [
      aws_s3_bucket.terraform_state.arn,
      "${aws_s3_bucket.terraform_state.arn}/*",
    ]
  }

  statement {
    sid    = "DeploymentBucketsAccess"
    effect = "Allow"

    actions = [
      "s3:GetBucketLocation",
      "s3:HeadBucket",
      "s3:ListBucket",
      "s3:GetBucketVersioning",
      "s3:PutBucketVersioning",
      "s3:GetBucketPublicAccessBlock",
      "s3:PutBucketPublicAccessBlock",
      "s3:GetBucketPolicy",
      "s3:PutBucketPolicy",
      "s3:DeleteBucketPolicy",
      "s3:GetBucketOwnershipControls",
      "s3:PutBucketOwnershipControls",
      "s3:GetEncryptionConfiguration",
      "s3:PutEncryptionConfiguration",
      "s3:GetObject",
      "s3:PutObject",
      "s3:DeleteObject",
      "s3:GetObjectVersion",
      "s3:PutObjectAcl",
    ]
    resources = flatten([
      for bucket_name in local.effective_site_bucket_names : [
        "arn:aws:s3:::${bucket_name}",
        "arn:aws:s3:::${bucket_name}/*",
      ]
    ])
  }

  statement {
    sid    = "CloudFrontAccess"
    effect = "Allow"

    actions = [
      "cloudfront:CreateDistribution",
      "cloudfront:UpdateDistribution",
      "cloudfront:GetDistribution",
      "cloudfront:GetDistributionConfig",
      "cloudfront:ListDistributions",
      "cloudfront:CreateInvalidation",
      "cloudfront:CreateOriginAccessControl",
      "cloudfront:UpdateOriginAccessControl",
      "cloudfront:GetOriginAccessControl",
      "cloudfront:ListOriginAccessControls",
      "cloudfront:CreateFunction",
      "cloudfront:UpdateFunction",
      "cloudfront:DescribeFunction",
      "cloudfront:PublishFunction",
      "cloudfront:DeleteFunction",
      "cloudfront:ListFunctions",
      "cloudfront:TagResource",
      "cloudfront:UntagResource",
      "cloudfront:ListTagsForResource",
    ]
    resources = ["*"]
  }

  # The KeyValueStore data plane is a separate service prefix from cloudfront:*,
  # so CloudFrontAccess above does not reach it. Without this statement the
  # preview cleanup workflow's redirect-pruning step fails with AccessDenied
  # (INS-106). These three actions are exactly what scripts/cleanup-preview.mjs
  # invokes: list-keys, describe-key-value-store (for the ETag), and update-keys.
  #
  # Preview store only. No CI workflow deploys production, and the site store
  # controls live-site routing, so CI has no reason to hold write access to it.
  statement {
    sid    = "CloudFrontKeyValueStorePreviewAccess"
    effect = "Allow"

    actions = [
      "cloudfront-keyvaluestore:ListKeys",
      "cloudfront-keyvaluestore:DescribeKeyValueStore",
      "cloudfront-keyvaluestore:UpdateKeys",
    ]
    resources = [aws_cloudfront_key_value_store.preview_redirects.arn]
  }

  statement {
    sid    = "AcmAccess"
    effect = "Allow"

    actions = [
      "acm:RequestCertificate",
      "acm:DescribeCertificate",
      "acm:ListCertificates",
      "acm:AddTagsToCertificate",
      "acm:RemoveTagsFromCertificate",
      "acm:DeleteCertificate",
    ]
    resources = ["*"]
  }

  statement {
    sid    = "Route53Access"
    effect = "Allow"

    actions = [
      "route53:CreateHostedZone",
      "route53:DeleteHostedZone",
      "route53:GetHostedZone",
      "route53:ListHostedZones",
      "route53:ListHostedZonesByName",
      "route53:ChangeResourceRecordSets",
      "route53:ListResourceRecordSets",
      "route53:GetChange",
      "route53:ChangeTagsForResource",
    ]
    resources = ["*"]
  }

  statement {
    sid    = "WafReadAccess"
    effect = "Allow"

    actions = [
      "wafv2:GetWebACL",
      "wafv2:ListWebACLs",
    ]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "github_actions_permissions" {
  name   = "${var.project_name}-github-actions"
  role   = aws_iam_role.github_actions.id
  policy = data.aws_iam_policy_document.github_actions_permissions.json
}

data "aws_cloudfront_cache_policy" "managed_caching_optimized" {
  name = "Managed-CachingOptimized"
}

data "aws_cloudfront_cache_policy" "managed_caching_disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "managed_all_viewer_except_host_header" {
  name = "Managed-AllViewerExceptHostHeader"
}

data "external" "cloudfront_existing" {
  program = ["bash", "${path.module}/scripts/cloudfront_lookup.sh"]

  query = {
    oac_name              = local.site_oac_name
    index_function_name   = local.index_rewrite_function_name
    preview_function_name = local.preview_router_function_name
    site_alias            = var.domain_name
    preview_alias         = local.preview_wildcard_domain
  }
}

import {
  for_each = local.existing_site_oac_id == "" ? {} : { site = local.existing_site_oac_id }
  to       = aws_cloudfront_origin_access_control.site
  id       = each.value
}

import {
  for_each = local.existing_index_rewrite_arn == "" ? {} : { index = local.index_rewrite_function_name }
  to       = aws_cloudfront_function.index_rewrite
  id       = each.value
}

import {
  for_each = local.existing_preview_router_arn == "" ? {} : { preview = local.preview_router_function_name }
  to       = aws_cloudfront_function.preview_router
  id       = each.value
}

import {
  for_each = local.existing_site_distribution_id == "" ? {} : { site = local.existing_site_distribution_id }
  to       = aws_cloudfront_distribution.site
  id       = each.value
}

import {
  for_each = local.existing_preview_distribution_id == "" ? {} : { preview = local.existing_preview_distribution_id }
  to       = aws_cloudfront_distribution.preview
  id       = each.value
}

resource "aws_route53_zone" "site" {
  count = local.manage_hosted_zone ? 1 : 0

  name = var.domain_name
}

resource "aws_ses_domain_identity" "site" {
  domain = var.forms_email_verification_domain
}

resource "aws_route53_record" "resend_domain_record" {
  for_each = local.resend_domain_records_map

  allow_overwrite = false
  zone_id         = local.route53_zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = each.value.ttl
  records         = each.value.values
}

resource "aws_route53_record" "ses_domain_identity_verification" {
  zone_id = local.route53_zone_id
  name    = "_amazonses.${var.forms_email_verification_domain}"
  type    = "TXT"
  ttl     = 600
  records = [aws_ses_domain_identity.site.verification_token]
}

resource "aws_ses_domain_identity_verification" "site" {
  domain = aws_ses_domain_identity.site.id

  depends_on = [aws_route53_record.ses_domain_identity_verification]
}

resource "aws_ses_domain_dkim" "site" {
  domain = aws_ses_domain_identity.site.domain
}

resource "aws_ses_domain_mail_from" "site" {
  domain                 = aws_ses_domain_identity.site.domain
  mail_from_domain       = local.forms_email_mail_from_domain
  behavior_on_mx_failure = "RejectMessage"
}

resource "aws_route53_record" "ses_domain_dkim" {
  count = 3

  zone_id = local.route53_zone_id
  name    = "${aws_ses_domain_dkim.site.dkim_tokens[count.index]}._domainkey.${var.forms_email_verification_domain}"
  type    = "CNAME"
  ttl     = 600
  records = ["${aws_ses_domain_dkim.site.dkim_tokens[count.index]}.dkim.amazonses.com"]
}

resource "aws_route53_record" "ses_mail_from_mx" {
  zone_id = local.route53_zone_id
  name    = local.forms_email_mail_from_domain
  type    = "MX"
  ttl     = 600
  records = ["10 feedback-smtp.${var.aws_region}.amazonses.com"]
}

resource "aws_route53_record" "ses_mail_from_spf" {
  zone_id = local.route53_zone_id
  name    = local.forms_email_mail_from_domain
  type    = "TXT"
  ttl     = 600
  records = ["v=spf1 include:amazonses.com ~all"]
}

resource "aws_route53_record" "ses_dmarc" {
  zone_id = local.route53_zone_id
  name    = "_dmarc.${var.forms_email_verification_domain}"
  type    = "TXT"
  ttl     = 600
  records = [local.forms_email_dmarc_value]
}

resource "aws_sesv2_account_vdm_attributes" "site" {
  vdm_enabled = "ENABLED"

  dashboard_attributes {
    engagement_metrics = "ENABLED"
  }

  guardian_attributes {
    optimized_shared_delivery = "ENABLED"
  }
}

resource "aws_sesv2_configuration_set" "verification_email" {
  configuration_set_name = "${var.project_name}-verification-email"

  delivery_options {
    tls_policy = "REQUIRE"
  }

  reputation_options {
    reputation_metrics_enabled = true
  }

  sending_options {
    sending_enabled = true
  }

  vdm_options {
    dashboard_options {
      engagement_metrics = "ENABLED"
    }

    guardian_options {
      optimized_shared_delivery = "ENABLED"
    }
  }
}

resource "aws_sesv2_configuration_set_event_destination" "verification_email_eventbridge" {
  configuration_set_name = aws_sesv2_configuration_set.verification_email.configuration_set_name
  event_destination_name = "${var.project_name}-verification-email-eventbridge"

  event_destination {
    event_bridge_destination {
      event_bus_arn = data.aws_cloudwatch_event_bus.default.arn
    }

    enabled = true
    matching_event_types = [
      "SEND",
      "REJECT",
      "BOUNCE",
      "COMPLAINT",
      "DELIVERY",
      "DELIVERY_DELAY",
      "RENDERING_FAILURE",
    ]
  }
}

resource "aws_s3_bucket" "site" {
  bucket        = local.site_bucket_name
  force_destroy = var.site_bucket_force_destroy

  tags = {
    Environment = "production"
  }
}

resource "aws_s3_bucket_public_access_block" "site" {
  bucket = aws_s3_bucket.site.id

  block_public_acls       = true
  ignore_public_acls      = true
  block_public_policy     = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "site" {
  bucket = aws_s3_bucket.site.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "site" {
  bucket = aws_s3_bucket.site.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_versioning" "site" {
  bucket = aws_s3_bucket.site.id

  versioning_configuration {
    status = var.enable_site_bucket_versioning ? "Enabled" : "Suspended"
  }
}

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = local.site_oac_name
  description                       = "OAC for ${var.domain_name}"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_acm_certificate" "site" {
  provider = aws.us_east_1

  domain_name               = var.domain_name
  subject_alternative_names = local.certificate_san_names
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }

  tags = {
    Environment = "production"
  }
}

resource "aws_route53_record" "acm_validation" {
  for_each = {
    for dvo in aws_acm_certificate.site.domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
    if contains(local.acm_validation_domains, dvo.domain_name)
  }

  allow_overwrite = false
  name            = each.value.name
  records         = [each.value.record]
  ttl             = 60
  type            = each.value.type
  zone_id         = local.route53_zone_id
}

resource "aws_acm_certificate_validation" "site" {
  provider = aws.us_east_1

  certificate_arn         = aws_acm_certificate.site.arn
  validation_record_fqdns = [for record in aws_route53_record.acm_validation : record.fqdn]
}

locals {
  shared_router_code = templatefile("${path.module}/functions/router.js", {
    domain_name    = var.domain_name
    canonical_host = local.include_www ? local.www_domain : var.domain_name
  })
}

resource "aws_cloudfront_key_value_store" "site_redirects" {
  name    = "${var.project_name}-site-redirects"
  comment = "Production site redirects managed by bootstrap-policeconduct Terraform"
}

resource "aws_cloudfront_function" "index_rewrite" {
  name    = local.index_rewrite_function_name
  runtime = "cloudfront-js-2.0"
  comment = "Apply build redirects and rewrite site file paths."
  publish = true
  key_value_store_associations = [
    aws_cloudfront_key_value_store.site_redirects.arn,
  ]
  code = local.shared_router_code

  tags = {
    Environment = "production"
  }
}

resource "aws_cloudfront_response_headers_policy" "site_security_headers" {
  name    = local.site_security_headers_policy_name
  comment = "Security headers for ${var.domain_name} production hosts."

  custom_headers_config {
    items {
      header   = "Cross-Origin-Opener-Policy"
      override = true
      value    = "same-origin"
    }

    items {
      header   = "Permissions-Policy"
      override = true
      value    = local.permissions_policy
    }

    items {
      header   = "X-Permitted-Cross-Domain-Policies"
      override = true
      value    = "none"
    }
  }

  security_headers_config {
    content_security_policy {
      content_security_policy = local.content_security_policy
      override                = true
    }

    content_type_options {
      override = true
    }

    frame_options {
      frame_option = "SAMEORIGIN"
      override     = true
    }

    referrer_policy {
      override        = true
      referrer_policy = "strict-origin-when-cross-origin"
    }

    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      override                   = true
    }
  }
}

resource "aws_cloudfront_response_headers_policy" "preview_security_headers" {
  name    = "${var.project_name}-preview-security-headers"
  comment = "Security headers for preview hosts, which must not be indexed."

  custom_headers_config {
    items {
      header   = "X-Robots-Tag"
      override = true
      value    = "noindex, nofollow"
    }

    items {
      header   = "Cross-Origin-Opener-Policy"
      override = true
      value    = "same-origin"
    }

    items {
      header   = "Permissions-Policy"
      override = true
      value    = local.permissions_policy
    }

    items {
      header   = "X-Permitted-Cross-Domain-Policies"
      override = true
      value    = "none"
    }
  }

  security_headers_config {
    content_security_policy {
      content_security_policy = local.content_security_policy
      override                = true
    }

    content_type_options {
      override = true
    }

    frame_options {
      frame_option = "SAMEORIGIN"
      override     = true
    }

    referrer_policy {
      override        = true
      referrer_policy = "strict-origin-when-cross-origin"
    }

    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      override                   = true
    }
  }
}

# Both distributions ask the site bucket for a page first. When it is missing,
# the origin group sends the same path to the redirect origin: the same bucket
# with a header that tells lambdas/redirect-origin to look in <folder>/redirect/.
# functions/viewer-response.js turns the file it finds into a 301.
data "archive_file" "redirect_origin" {
  type        = "zip"
  source_file = "${path.module}/lambdas/redirect-origin/index.mjs"
  output_path = "${path.module}/lambdas/redirect-origin.zip"
}

data "aws_iam_policy_document" "redirect_origin_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com", "edgelambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "redirect_origin" {
  name               = "${var.project_name}-redirect-origin"
  assume_role_policy = data.aws_iam_policy_document.redirect_origin_trust.json
}

resource "aws_iam_role_policy_attachment" "redirect_origin_logs" {
  role       = aws_iam_role.redirect_origin.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Lambda@Edge accepts only numbered versions in us-east-1.
resource "aws_lambda_function" "redirect_origin" {
  provider         = aws.us_east_1
  function_name    = "${var.project_name}-redirect-origin"
  role             = aws_iam_role.redirect_origin.arn
  handler          = "index.handler"
  runtime          = var.lambda_nodejs_runtime
  filename         = data.archive_file.redirect_origin.output_path
  source_code_hash = data.archive_file.redirect_origin.output_base64sha256
  publish          = true
  timeout          = 5
}

resource "aws_cloudfront_function" "viewer_response" {
  name    = "${var.project_name}-viewer-response"
  runtime = "cloudfront-js-2.0"
  comment = "Answer a redirect file with a 301 to the path it holds."
  publish = true

  code = file("${path.module}/functions/viewer-response.js")
}

resource "aws_cloudfront_distribution" "site" {
  enabled             = true
  is_ipv6_enabled     = true
  comment             = "${var.project_name} static site"
  aliases             = local.distribution_aliases
  default_root_object = "index.html"
  http_version        = "http2and3"
  price_class         = var.price_class
  web_acl_id          = var.waf_web_acl_arn == null || trimspace(var.waf_web_acl_arn) == "" ? aws_wafv2_web_acl.forms_api_cloudfront.arn : var.waf_web_acl_arn

  origin {
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_id                = local.origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  origin {
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_id                = local.redirect_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id

    custom_header {
      name  = "x-site-origin"
      value = "redirect"
    }
  }

  origin_group {
    origin_id = "page-or-redirect"

    failover_criteria {
      status_codes = [403, 404]
    }

    member {
      origin_id = local.origin_id
    }

    member {
      origin_id = local.redirect_origin_id
    }
  }

  origin {
    domain_name = local.forms_api_origin_domain_name
    origin_id   = local.forms_api_origin_id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id       = "page-or-redirect"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = data.aws_cloudfront_cache_policy.managed_caching_optimized.id

    response_headers_policy_id = aws_cloudfront_response_headers_policy.site_security_headers.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.index_rewrite.arn
    }

    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.viewer_response.arn
    }

    lambda_function_association {
      event_type = "origin-request"
      lambda_arn = aws_lambda_function.redirect_origin.qualified_arn
    }
  }

  ordered_cache_behavior {
    path_pattern             = "/api/*"
    target_origin_id         = local.forms_api_origin_id
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "PATCH", "POST", "DELETE"]
    cached_methods           = ["GET", "HEAD", "OPTIONS"]
    compress                 = true
    cache_policy_id          = data.aws_cloudfront_cache_policy.managed_caching_disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.managed_all_viewer_except_host_header.id
  }

  custom_error_response {
    error_code            = 403
    response_code         = 404
    response_page_path    = "/404.html"
    error_caching_min_ttl = 60
  }

  custom_error_response {
    error_code            = 404
    response_code         = 404
    response_page_path    = "/404.html"
    error_caching_min_ttl = 60
  }

  restrictions {
    geo_restriction {
      restriction_type = "whitelist"
      locations        = ["US"]
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.site.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }


  tags = {
    Environment = "production"
  }
}

# Preview uses the same router as production with a separate key value store.
resource "aws_cloudfront_key_value_store" "preview_redirects" {
  name    = "${var.project_name}-preview-redirects"
  comment = "Redirect maps for preview builds using the shared site router."
}

resource "aws_cloudfront_function" "preview_router" {
  name    = local.preview_router_function_name
  runtime = "cloudfront-js-2.0"
  comment = "Route preview subdomains to their S3 prefix; apply per-build redirects."
  publish = true

  key_value_store_associations = [
    aws_cloudfront_key_value_store.preview_redirects.arn,
  ]

  code = local.shared_router_code

  tags = {
    Environment = "preview"
  }
}

resource "aws_cloudfront_distribution" "preview" {
  enabled             = true
  is_ipv6_enabled     = true
  comment             = "${var.project_name} preview static site"
  aliases             = local.preview_distribution_aliases
  default_root_object = "index.html"
  http_version        = "http2and3"
  price_class         = var.price_class
  web_acl_id          = var.waf_web_acl_arn == null || trimspace(var.waf_web_acl_arn) == "" ? aws_wafv2_web_acl.forms_api_cloudfront.arn : var.waf_web_acl_arn

  origin {
    domain_name              = aws_s3_bucket.preview.bucket_regional_domain_name
    origin_id                = local.preview_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  origin {
    domain_name              = aws_s3_bucket.preview.bucket_regional_domain_name
    origin_id                = local.preview_redirect_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id

    custom_header {
      name  = "x-site-origin"
      value = "redirect"
    }
  }

  origin_group {
    origin_id = "page-or-redirect"

    failover_criteria {
      status_codes = [403, 404]
    }

    member {
      origin_id = local.preview_origin_id
    }

    member {
      origin_id = local.preview_redirect_origin_id
    }
  }

  origin {
    domain_name = local.forms_api_preview_origin_domain_name
    origin_id   = local.forms_api_preview_origin_id

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  default_cache_behavior {
    target_origin_id       = "page-or-redirect"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    cache_policy_id        = data.aws_cloudfront_cache_policy.managed_caching_optimized.id

    response_headers_policy_id = aws_cloudfront_response_headers_policy.preview_security_headers.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.preview_router.arn
    }

    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.viewer_response.arn
    }

    lambda_function_association {
      event_type = "origin-request"
      lambda_arn = aws_lambda_function.redirect_origin.qualified_arn
    }
  }

  ordered_cache_behavior {
    path_pattern             = "/api/*"
    target_origin_id         = local.forms_api_preview_origin_id
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "PATCH", "POST", "DELETE"]
    cached_methods           = ["GET", "HEAD", "OPTIONS"]
    compress                 = true
    cache_policy_id          = data.aws_cloudfront_cache_policy.managed_caching_disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.managed_all_viewer_except_host_header.id
  }

  custom_error_response {
    error_code            = 403
    response_code         = 404
    response_page_path    = "/404.html"
    error_caching_min_ttl = 60
  }

  custom_error_response {
    error_code            = 404
    response_code         = 404
    response_page_path    = "/404.html"
    error_caching_min_ttl = 60
  }

  restrictions {
    geo_restriction {
      restriction_type = "whitelist"
      locations        = ["US"]
    }
  }

  viewer_certificate {
    acm_certificate_arn      = aws_acm_certificate_validation.preview.certificate_arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }


  tags = {
    Environment = "preview"
  }
}

data "aws_iam_policy_document" "site_bucket_policy" {
  statement {
    sid = "AllowCloudFrontServicePrincipalReadOnly"

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.site.arn}/*/build/*", "${aws_s3_bucket.site.arn}/*/override/*", "${aws_s3_bucket.site.arn}/*/redirect/*", "${aws_s3_bucket.site.arn}/404.html"]

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.site.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_s3_bucket_policy" "site" {
  bucket = aws_s3_bucket.site.id
  policy = data.aws_iam_policy_document.site_bucket_policy.json
}

data "aws_iam_policy_document" "preview_bucket_policy" {
  statement {
    sid = "AllowPreviewCloudFrontServicePrincipalReadOnly"

    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }

    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.preview.arn}/*/build/*", "${aws_s3_bucket.preview.arn}/*/override/*", "${aws_s3_bucket.preview.arn}/*/redirect/*", "${aws_s3_bucket.preview.arn}/404.html"]

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.preview.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "AWS:SourceAccount"
      values   = [data.aws_caller_identity.current.account_id]
    }
  }
}

resource "aws_s3_bucket_policy" "preview" {
  bucket = aws_s3_bucket.preview.id
  policy = data.aws_iam_policy_document.preview_bucket_policy.json
}

resource "aws_route53_record" "apex_a" {
  zone_id = local.route53_zone_id
  name    = var.domain_name
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = local.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "apex_aaaa" {
  zone_id = local.route53_zone_id
  name    = var.domain_name
  type    = "AAAA"

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = local.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "www_alias_a" {
  count = local.create_www_alias_records ? 1 : 0

  zone_id = local.route53_zone_id
  name    = local.www_domain
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = local.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "www_alias_aaaa" {
  count = local.create_www_alias_records ? 1 : 0

  zone_id = local.route53_zone_id
  name    = local.www_domain
  type    = "AAAA"

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = local.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "www_cname" {
  count = local.create_www_cname_record ? 1 : 0

  zone_id = local.route53_zone_id
  name    = local.www_domain
  type    = "CNAME"
  ttl     = 300
  records = [aws_cloudfront_distribution.site.domain_name]
}


resource "aws_route53_record" "release_wildcard" {
  for_each = toset(["A", "AAAA"])

  allow_overwrite = false
  zone_id         = local.route53_zone_id
  name            = local.release_wildcard_domain
  type            = each.value

  alias {
    name                   = aws_cloudfront_distribution.site.domain_name
    zone_id                = local.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "preview_wildcard_a" {
  allow_overwrite = false
  zone_id         = local.route53_zone_id
  name            = local.preview_wildcard_domain
  type            = "A"

  alias {
    name                   = aws_cloudfront_distribution.preview.domain_name
    zone_id                = local.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "preview_wildcard_aaaa" {
  allow_overwrite = false
  zone_id         = local.route53_zone_id
  name            = local.preview_wildcard_domain
  type            = "AAAA"

  alias {
    name                   = aws_cloudfront_distribution.preview.domain_name
    zone_id                = local.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "extra_standard" {
  for_each = {
    for key, record in local.extra_dns_records_map : key => record
    if try(record.alias, null) == null
  }

  allow_overwrite = false
  zone_id         = local.route53_zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = each.value.ttl
  records         = each.value.records

  lifecycle {
    precondition {
      condition = !contains(local.adopted_dns_record_keys, join(" ", [
        lower(endswith(trimsuffix(each.value.name, "."), var.domain_name) ? trimsuffix(each.value.name, ".") : "${each.value.name}.${var.domain_name}"),
        each.value.type,
      ]))
      error_message = "extra_dns_records repeats ${each.value.name} ${each.value.type}, which existing-dns.tf already manages. Remove it from extra_dns_records."
    }
  }
}

resource "aws_route53_record" "extra_alias" {
  for_each = {
    for key, record in local.extra_dns_records_map : key => record
    if try(record.alias, null) != null
  }

  allow_overwrite = false
  zone_id         = local.route53_zone_id
  name            = each.value.name
  type            = each.value.type

  alias {
    name                   = each.value.alias.name
    zone_id                = each.value.alias.zone_id
    evaluate_target_health = try(each.value.alias.evaluate_target_health, false)
  }
}

resource "github_repository_environment" "environments" {
  for_each = local.github_environment_names

  repository  = var.github_repo
  environment = each.value
}

resource "github_actions_environment_variable" "environment_variables" {
  for_each = local.github_environment_variable_bindings

  repository    = var.github_repo
  environment   = each.value.environment
  variable_name = each.value.name
  value         = each.value.value

  depends_on = [github_repository_environment.environments]
}

# Keep cleanup configuration independent of distribution and Lambda releases.
# The variable is usable only after the preview store permissions exist.
moved {
  from = github_actions_environment_variable.environment_variables["preview:KVS_ARN_PREVIEW"]
  to   = github_actions_environment_variable.preview_kvs_arn
}

resource "github_actions_environment_variable" "preview_kvs_arn" {
  repository    = var.github_repo
  environment   = github_repository_environment.environments["preview"].environment
  variable_name = "KVS_ARN_PREVIEW"
  value         = aws_cloudfront_key_value_store.preview_redirects.arn

  depends_on = [aws_iam_role_policy.github_actions_permissions]
}

resource "github_actions_environment_secret" "sentry_auth_token" {
  # Sourcemaps are uploaded for production only; preview builds do not need the token.
  for_each = local.has_sentry_auth_token ? toset(["production"]) : toset([])

  repository  = var.github_repo
  environment = each.value
  secret_name = "SENTRY_AUTH_TOKEN"
  value       = local.sentry_auth_token

  depends_on = [github_repository_environment.environments]
}

# ---------------------------------------------------------------------------
# INS-35 — submission notifications
#
# Those resources are NOT here. They live in
# infrastructure/submission-notifications, which has its own Terraform state.
#
# What stays here is only the part that modifies resources THIS stack owns: the
# forms API Lambda environment and its sns:Publish grant, both driven by
# var.submission_notifications_topic_arn.
# ---------------------------------------------------------------------------
