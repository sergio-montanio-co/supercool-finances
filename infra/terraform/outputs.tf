output "api_url" {
  value       = var.certificate_arn == "" ? "http://${aws_lb.main.dns_name}" : "https://${aws_lb.main.dns_name}"
  description = "Base URL of the ledger API."
}

output "ecr_repository_url" {
  value       = aws_ecr_repository.app.repository_url
  description = "Where to push the image this service runs."
}

output "database_endpoint" {
  value       = aws_db_instance.main.address
  description = "RDS hostname. Reachable only from inside the VPC."
}

output "rds_master_secret_arn" {
  value       = aws_db_instance.main.master_user_secret[0].secret_arn
  description = "The RDS-managed master credentials. Terraform never held this value."
}

output "database_url_secret_arn" {
  value       = aws_secretsmanager_secret.database_url.arn
  description = "Put the composed connection string here; the task reads it as DATABASE_URL."
}

output "migrate_task_definition" {
  value       = aws_ecs_task_definition.migrate.arn
  description = "Run this once, before updating the service."
}

output "private_subnet_ids" {
  value       = [for subnet in aws_subnet.private : subnet.id]
  description = "Where a one-off task must run to reach the database."
}

output "app_security_group_id" {
  value = aws_security_group.app.id
}
