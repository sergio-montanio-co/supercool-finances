variable "project" {
  type        = string
  default     = "supercool-ledger"
  description = "Name prefix for every resource."
}

variable "environment" {
  type        = string
  default     = "staging"
  description = "Deployment environment. Part of every resource name."
}

variable "region" {
  type    = string
  default = "us-east-1"
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

# Two on purpose: an ALB needs subnets in at least two zones, and a single-AZ
# database is a single-AZ service however many tasks are running.
variable "availability_zone_count" {
  type    = number
  default = 2

  validation {
    condition     = var.availability_zone_count >= 2
    error_message = "An ALB requires subnets in at least two availability zones."
  }
}

# No default. The repository rejects a re-pushed tag, so the tag has to be
# something new per build — a commit SHA — and a floating `latest` would make
# the second deploy impossible rather than merely ambiguous.
variable "image_tag" {
  type        = string
  description = "Immutable tag in ECR, normally the commit SHA."

  validation {
    condition     = var.image_tag != "latest"
    error_message = "The repository stores immutable tags; use a commit SHA."
  }
}

variable "desired_count" {
  type    = number
  default = 2
}

variable "task_cpu" {
  type    = number
  default = 512
}

variable "task_memory" {
  type    = number
  default = 1024
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_allocated_storage" {
  type    = number
  default = 20
}

variable "db_multi_az" {
  type        = bool
  default     = false
  description = "Off by default to keep a review deployment cheap. On for anything real."
}

variable "db_backup_retention_days" {
  type    = number
  default = 7
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "certificate_arn" {
  type        = string
  default     = ""
  description = "ACM certificate for the HTTPS listener. Empty serves HTTP only, which is for a review and nothing else."
}
