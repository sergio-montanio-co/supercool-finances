# Deploying the ledger

One ECS Fargate service behind an ALB, one RDS PostgreSQL instance, and no way
in from anywhere else.

```
        internet
            │  :443
      ┌─────▼──────┐  public subnets, 2 AZs
      │    ALB     │
      └─────┬──────┘
            │  :3000, security group to security group
      ┌─────▼──────┐  private subnets, no NAT, no default route
      │  Fargate   │────► VPC endpoints: ECR, Logs, Secrets Manager, SSM
      │  ledger    │
      └─────┬──────┘
            │  :5432
      ┌─────▼──────┐  data subnets, no route off the VPC
      │ RDS Postgres│
      └────────────┘
```

The tasks have no route to the internet. Everything they need from AWS arrives
over the endpoints in `endpoints.tf`, so that file is the complete list of what
a compromised container could reach.

## What is here

| File | What it holds |
|---|---|
| `network.tf` | VPC, three subnet tiers, route tables |
| `endpoints.tf` | The only way out of the private subnets |
| `security.tf` | Security groups, referenced to each other rather than by CIDR |
| `database.tf` | RDS PostgreSQL 16, encrypted, private, backed up |
| `secrets.tf` | Secret containers — never their values |
| `ecr.tf` | Image repository, immutable tags, scan on push |
| `iam.tf` | Execution role (pull and read secrets) and task role (almost nothing) |
| `alb.tf` | Load balancer, target group, listeners |
| `ecs.tf` | Cluster, both task definitions, service, autoscaling |
| `logs.tf`, `outputs.tf`, `variables.tf`, `versions.tf` | The rest |

## Running it

```bash
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars   # git-ignored
terraform init
terraform fmt -check
terraform validate
terraform plan
```

`plan` needs credentials to read the AWS account, but changes nothing.

## Secrets are put in by hand, on purpose

Terraform creates the secret **containers** and never a version of them. No key
material and no connection string is ever written to state, and state is a
secret store whether or not anyone treats it as one.

After the first `apply`, three values go in out of band:

```bash
# 1. RDS generated and holds its own master password. Read it, compose the URL.
aws secretsmanager get-secret-value \
  --secret-id "$(terraform output -raw rds_master_secret_arn)" \
  --query SecretString --output text

aws secretsmanager put-secret-value \
  --secret-id "$(terraform output -raw database_url_secret_arn)" \
  --secret-string "postgresql://supercool:<password>@<endpoint>:5432/ledger"

# 2. The signing keypair, generated where it will live and nowhere else.
yarn keys
aws secretsmanager put-secret-value \
  --secret-id supercool-ledger-staging/jwt-private-key \
  --secret-string "file://keys/jwt.private.pem"
aws secretsmanager put-secret-value \
  --secret-id supercool-ledger-staging/jwt-public-key \
  --secret-string "file://keys/jwt.public.pem"
```

Until those exist the service will not boot, which is the intended failure: a
ledger that starts without knowing which keys are real is worse than one that
refuses to start.

## Deploying a build

```bash
docker build -t "$(terraform output -raw ecr_repository_url):$(git rev-parse HEAD)" .
docker push "$(terraform output -raw ecr_repository_url):$(git rev-parse HEAD)"

# Migrations run once, as their own task, before the service is updated.
aws ecs run-task \
  --cluster supercool-ledger-staging \
  --task-definition "$(terraform output -raw migrate_task_definition)" \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[$(terraform output -json private_subnet_ids | jq -r 'join(",")')],securityGroups=[$(terraform output -raw app_security_group_id)],assignPublicIp=DISABLED}"

terraform apply -var "image_tag=$(git rev-parse HEAD)"
```

The order matters. The migration is one task, run to completion, and only then
does the new revision roll out. Migrating from the app's own startup would put
every task in the deployment on the same file at the same time, and the runner
takes no lock — see the ADR.
