# Mule ↔ Node.js Integration Sample

Two parallel sample projects showing how a typical integration is built in **MuleSoft**, how the same logic looks in **Node.js / Express (TypeScript)**, and how a realistic **hybrid mid-migration** system works (some flows still in Mule, others already moved to Node — with a Node gateway tying them together). Backed by **Oracle (with stored procedures)** and **MySQL**, instrumented with **Prometheus + Grafana**.

## Projects

| Project | What it is | Why |
| --- | --- | --- |
| [mule-learning/](mule-learning/) | **Pure Mule** app — two flows, two DBs | Learn the Mule basics hands-on |
| [migration/](migration/) | **Hybrid** mid-migration: legacy Mule customers + migrated Node orders + new Node gateway | Demonstrate a realistic "halfway through" migration |

## Domain (shared)

- **Customers** — Oracle, accessed via stored procedures (`SP_GET_CUSTOMER`, `SP_CREATE_CUSTOMER` with `OUT` params / `REF_CURSOR`).
- **Orders** — MySQL, plain CRUD with prepared statements.
- Both DBs live in [docker-compose.yml](docker-compose.yml) and are seeded from [db/oracle/init/](db/oracle/init/) and [db/mysql/init/](db/mysql/init/).

## Run it

```bash
# 1. Start databases (Oracle XE takes ~60–90s first boot)
docker compose up -d oracle mysql

# 2. Project 1 — pure Mule
docker compose --profile mule-learning up -d mule-learning
curl http://localhost:8081/customers/1
curl "http://localhost:8081/orders?customerId=1"

# 3. Project 2 — hybrid migration (legacy Mule + Node gateway + Node orders)
docker compose -f docker-compose.yml -f migration/docker-compose.override.yml \
  --profile migration up -d
curl http://localhost:8091/customers/1           # legacy Mule
curl "http://localhost:3002/orders?customerId=1" # migrated Node
curl http://localhost:3000/customers/1/full      # Node gateway — aggregates both

# 4. Optional — observability (Prometheus + Grafana)
docker compose --profile observability up -d
# http://localhost:9090  → Prometheus (targets: gateway:3000, orders-service:3002)
# http://localhost:3001  → Grafana (anonymous Viewer; dashboard: "Node Services Overview")
```

> `npm start` brings up everything (databases + both Mule apps + both Node services + observability) in one go.

## Migration documentation

- **[MIGRATION_MAP.md](MIGRATION_MAP.md)** — file-level ledger: what was migrated, what's still in Mule, what's new in Node. Includes a side-by-side of the one fully-migrated flow.
- **[MULE_VS_NODE.md](MULE_VS_NODE.md)** — concept-level reference (Mule construct → Node equivalent), 14 layers.

## Mule ↔ Node.js concept mapping

Quick reference for the equivalents:

| Mule concept          | Node.js / Express equivalent                      |
| --------------------- | ------------------------------------------------- |
| HTTP Listener         | `express()` + `app.get`/`app.post`                |
| Flow / Sub-flow       | Route handler + service function                  |
| DB Connector          | `oracledb` / `mysql2` connection pool             |
| Stored Procedure op   | `connection.execute(sql, binds)` with `BIND_OUT`  |
| DataWeave transform   | Plain JS mapper (`rows.map(toDto)`)               |
| `on-error-propagate`  | Express error middleware `(err, req, res, next)`  |
| Property placeholders | `dotenv` / environment variables                  |
| Scatter-Gather        | `Promise.all([...])` in the gateway               |
| Choice router         | `if`/`switch` or route-level branching            |
| MUnit tests           | Jest + Supertest                                  |
| Deployable `.jar`     | Docker image                                      |

## Testing layers

Mirrors an enterprise migration's safety net. All commands run from the repo root.

| Layer | Command | Tool | What it answers | Needs stack up? |
| --- | --- | --- | --- | --- |
| Unit | `npm run test:unit` | Jest + nock | Does the code logic work? | No |
| Integration | `npm run test:integration` | Jest + Testcontainers | Does it work against a real DB with the real schema? | Docker only |
| Contract — consumer | `npm run test:pact:consumer` | Pact JS | What does the gateway expect from each provider? (writes pact JSON) | No |
| Contract — provider | `npm run test:pact:provider` | Pact verifier | Does the orders-service satisfy the gateway's contract? | No |
| Parity / shadow | `npm run test:parity` | Custom Jest diff | Is the Node rewrite behaviour-identical to the Mule original? | **Yes** (`npm start`) |
| MUnit | `npm run test:munit` | MUnit (Maven in Docker) | Are the Mule flows wired correctly? | No |
| E2E smoke | `npm run test:e2e` | Jest + axios | Does the whole stack work end-to-end? | **Yes** (`npm start`) |
| Run all | `npm test` | (chained) | Everything (~13 min — MUnit dominates) | **Yes** |

**Verified — last run:** unit 10/10 ✓ · integration 3/3 ✓ · pact-consumer 2/2 ✓ · pact-provider 1/1 ✓ · parity 4/4 ✓ · e2e 9/9 ✓ · munit 6/6 ✓ (35 tests total).

The same suite runs in CI on every push / PR — see [.github/workflows/ci.yml](.github/workflows/ci.yml).

> **MUnit note:** the `test:munit` script wraps `mvn test` inside a Maven Docker container so you don't need Maven on the host. First run is ~11 min (downloads Mule runtime + plugin deps); subsequent runs are ~3 min thanks to the mounted `~/.m2` cache.

## Why contract tests matter here

The gateway is a consumer of both `customers` (still Mule) and `orders` (already Node). We publish a Pact contract from the gateway's perspective. Today, the **Mule** customers service satisfies that contract. When we eventually migrate customers to Node, the **new Node provider must satisfy the same Pact** — no more, no less. The contract *is* the migration specification. Downstream consumers never break.

## Observability

Both Node services expose:

- `/health` — liveness probe (`{ "status": "ok" }`)
- `/metrics` — Prometheus exposition format (default Node.js metrics + `http_requests_total`, `http_request_duration_seconds`, plus `gateway_upstream_requests_total` on the gateway)
- **`x-request-id` header** — generated if missing, echoed on the response, and propagated by the gateway to each upstream call (visible in pino logs as `req.id`)

Bring the observability stack up with `docker compose --profile observability up -d` (or just `npm start`):

- **Prometheus** at http://localhost:9090 — targets both Node services every 5s
- **Grafana** at http://localhost:3001 — anonymous Viewer access; pre-provisioned dashboard "Node Services Overview" (request rate, p50/p95 latency, status-code mix, gateway → upstream call breakdown)

## Layout

```
.
├── docker-compose.yml             # Oracle XE + MySQL + mule-learning + Prometheus + Grafana
├── .github/workflows/ci.yml       # GitHub Actions: unit + pact + integration + e2e + parity
├── db/                            # init SQL for both DBs
├── observability/                 # prometheus.yml + Grafana provisioning + dashboard JSON
├── mule-learning/                 # Project 1 — pure Mule
├── migration/                     # Project 2 — hybrid
│   ├── docker-compose.override.yml
│   ├── mule-app/                  # legacy Mule customers
│   └── node-services/             # migrated orders + gateway (TypeScript, npm workspaces)
└── tests/
    ├── parity/                    # Mule vs Node shadow diff
    ├── e2e/                       # full-stack smoke test
    └── pacts/                     # generated Pact JSON contracts
```

## Prerequisites

- Docker + Docker Compose
- Node.js 20+ (for local test runs)
- Maven (optional — for running MUnit tests locally; otherwise `docker exec` into the Mule container)
