terraform {
  # The state bucket is named at init from the signed-in AWS account:
  # bash scripts/terraform-init.sh infrastructure/bootstrap-recaptcha
  backend "s3" {
    key          = "bootstrap-recaptcha/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}
