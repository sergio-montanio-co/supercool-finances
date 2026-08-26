# ADR-004: ECS Fargate, with the tasks cut off from the internet

## Status
Accepted — 26 Aug 2026

## Context
The service has to run somewhere on AWS. It is one deployable unit holding a
book of record: a stateful PostgreSQL dependency, no background consumers other
than its own outbox worker, and a security posture where the worst outcome is
not downtime but a movement nobody can account for.

The obvious options were Fargate behind an ALB, EC2 with an ASG, EKS, and
Lambda. EKS buys a control plane, a node group and a lot of YAML for one
service. Lambda is wrong twice over: the outbox worker is a long-lived poller,
and a connection-per-invocation model against Postgres either needs RDS Proxy or
exhausts the pool — and the ledger's correctness rests on row locks held inside
a transaction, which is not a shape that survives being spread across cold
starts.

Terraform state is a secret store. Anything Terraform generates or reads is in
it, and this project's whole premise is that credentials do not sit where
someone can pick them up.

## Decision
Fargate behind an ALB, in a VPC with three subnet tiers and **no NAT gateway**.

- Tasks run in private subnets whose route table has no default route. ECR,
  CloudWatch Logs, Secrets Manager and SSM Messages arrive over VPC endpoints.
- RDS sits in a third tier with no route off the VPC at all.
- Security groups reference each other rather than CIDR blocks.
- RDS generates and rotates its own master password into Secrets Manager
  (`manage_master_user_password`). Terraform never holds it.
- Terraform creates the other three secrets as **containers with no version**.
  The values go in out of band.
- Migrations are a separate task definition, run once to completion before the
  service is updated.

## Reasoning
**No NAT.** The service calls no third-party API. Removing the default route
means `endpoints.tf` is the exhaustive list of what a compromised container can
reach — a property that can be read off one file rather than argued about. It is
also cheaper than two NAT gateways, though that is not why.

**Secrets by hand.** Generating the JWT keypair in Terraform would put the
signing key in state, and the signing key is the one thing that can mint a token
for any subject. A deliberate manual step is not a gap in the automation; it is
the automation refusing to hold something it should not.

**Migrations as their own task.** The runner records each file with a checksum
but takes no lock. One task run to completion cannot race; N tasks booting into
the same deployment can. This is a convention enforced by the deploy order
rather than a property of the runner, which is the weaker of the two — see
Consequences.

**Health check on `/v1/reconciliation` expecting 401.** Every route needs a
token. A 401 proves the process is up, routing, and refusing anonymous callers.
Adding an unauthenticated `/health` to satisfy a load balancer would be adding
an unauthenticated route to a ledger.

**`deployment_minimum_healthy_percent = 100`** with the circuit breaker on. A
ledger that is briefly unreachable is a ledger refusing writes, and a bad
revision rolls itself back rather than waiting for someone to notice.

## Consequences
- **The migration lock is a convention, not a guarantee.** Anyone running the
  migrate task twice concurrently, or wiring migrations into container startup,
  loses the protection. A `pg_advisory_lock` inside `runMigrations` would make
  it a property of the code. Not done here; named so it is not discovered.
- **The connection string is assembled by a human.** The app takes a single
  `DATABASE_URL`, and RDS publishes discrete fields. If this went further the
  app would read host/port/user/password separately, and ECS would inject them
  straight from the RDS-managed secret with nobody in the loop.
- **The task filesystem is writable.** The container runs as an unprivileged
  user, but the entrypoint has to write the signing keys somewhere, and a
  read-only root needs those on a mount whose ownership behaviour on Fargate is
  worth verifying against the platform rather than assuming. Left writable
  deliberately, with the reason recorded.
- **Single region, single writer.** Multi-AZ is a variable and off by default to
  keep a review deployment cheap. A ledger that must survive a region is a
  different design and a different ADR.
- **No CI/CD pipeline here.** The image build and push are documented commands.
  Wiring them to a pipeline is mechanical; deciding what the pipeline deploys
  into is what this document is for.
