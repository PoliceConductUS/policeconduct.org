terraform {
  # The state bucket is named at init from the signed-in AWS account:
  # bash scripts/terraform-init.sh infrastructure/bootstrap-policeconduct
  backend "s3" {
    key          = "bootstrap-policeconduct/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}
