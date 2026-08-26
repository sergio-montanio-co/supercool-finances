# Containers only. Terraform creates the secret, never a version of it, so no
# key material or connection string is ever written to state or to this repo.
# Values are put in out of band — see infra/terraform/README.md.
resource "aws_secretsmanager_secret" "database_url" {
  name        = "${local.name}/database-url"
  description = "postgresql://... for the ledger. Composed from the RDS-managed master secret."

  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret" "jwt_private_key" {
  name        = "${local.name}/jwt-private-key"
  description = "PEM RS256 signing key. The only copy that can mint a token."

  recovery_window_in_days = 7
}

resource "aws_secretsmanager_secret" "jwt_public_key" {
  name        = "${local.name}/jwt-public-key"
  description = "PEM RS256 verification key."

  recovery_window_in_days = 7
}
