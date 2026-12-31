terraform {
  required_version = ">= 1.11.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Existing state for the notification resources. The state bucket is named at
  # init from the signed-in AWS account:
  # bash scripts/terraform-init.sh infrastructure/submission-notifications
  backend "s3" {
    key          = "submission-notifications/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "policeconduct.org"
      Environment = "shared"
      Stack       = "submission-notifications"
      Repository  = "PoliceConductUS/policeconduct.org"
      ManagedBy   = "Terraform"
    }
  }
}
