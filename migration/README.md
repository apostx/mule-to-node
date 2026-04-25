# `migration/` — Project 2: Hybrid mid-migration

Realistic "we're halfway through" snapshot. The same `customers + orders` domain, but the services live in **two different runtimes**:

```
                             ┌──────────────────────────────────────────┐
                             │            gateway  (Node/Express)       │
                             │  :3000  GET /customers/:id/full          │
                             │  Promise.all([...])                      │
                             └─────────────┬───────────────┬────────────┘
                                           │               │
                        ┌──────────────────┘               └──────────────────┐
                        ▼                                                     ▼
            ┌────────────────────────┐                        ┌──────────────────────────┐
            │  mule-app (LEGACY)     │                        │  orders-service (MIGRATED)│
            │  Mule 4 + DB connector │                        │  Express + mysql2         │
            │  :8091                 │                        │  :3002                    │
            │  GET /customers/:id    │                        │  GET /orders, POST /orders│
            └────────────┬───────────┘                        └─────────────┬─────────────┘
                         ▼                                                   ▼
                    Oracle (SP)                                           MySQL
```

## The migration narrative

| Era | What ran where |
| --- | --- |
| **Before** | A single Mule app owned both flows **and** orchestration. |
| **Now (this project)** | Orders + gateway moved to Node; customers still in Mule. Downstream consumers still see the same contract. |
| **Next** | Customers migrates to Node. The key safety net is the Pact contract — the new Node provider must satisfy it just like the Mule one does today. |

**Why customers is migrated last** — it's stored-procedure-heavy. Porting `REF_CURSOR` + `BIND_OUT` to `oracledb` correctly takes more care than a plain `SELECT`, so teams usually defer it.

## Run

```bash
# From repo root — bring up everything
docker compose -f docker-compose.yml -f migration/docker-compose.override.yml \
  --profile migration up -d

# Hit each service directly
curl http://localhost:8091/customers/1              # legacy Mule + Oracle stored proc
curl "http://localhost:3002/orders?customerId=1"    # migrated Node + MySQL

# Hit the aggregator
curl http://localhost:3000/customers/1/full         # { customer: {...}, orders: [...] }
```

## Project layout

```
migration/
├── docker-compose.override.yml         # mule-app + orders-service + gateway
├── mule-app/                           # LEGACY — customers still in Mule
│   ├── pom.xml, mule-artifact.json, Dockerfile
│   └── src/main/mule/customers-flow.xml
│   └── src/test/munit/customers-flow-test.xml
└── node-services/                      # npm workspaces (orders-service, gateway)
    ├── package.json                    # workspace root with shared devDeps
    ├── jest.config.js                  # multi-project config (unit/integration/contract)
    ├── orders-service/                 # MIGRATED — Express + mysql2
    │   ├── src/{index,routes,db}.js
    │   └── tests/{unit,integration,contract}/
    └── gateway/                        # NEW — Express orchestrator
        ├── src/index.js
        └── tests/{unit,contract}/
```

## Testing — the migration safety net

From `migration/node-services/`:

```bash
npm install                       # once, hydrates workspaces

# Unit — per service, mocks only, fast
npm test

# Integration — testcontainers spins up MySQL, hits real SQL
npm run test:integration

# Contract (Pact) — two steps:
#  1. Consumer (gateway) generates tests/pacts/gateway-orders-service.json
npm run test:pact:consumer
#  2. Provider (orders-service) verifies it satisfies that contract
npm run test:pact:provider
```

MUnit for the Mule side:

```bash
mvn -f migration/mule-app test
```

### Why each layer exists

| Layer | Question it answers | Who signs off on it |
| --- | --- | --- |
| Unit | Does the code logic work? | Dev |
| Integration | Does it work against real MySQL? | Dev / QA |
| Contract (Pact) | Do consumers and providers agree on the API? | **All teams** — this is the migration spec |
| Parity (repo root) | Is the Node rewrite identical in behaviour to the Mule original? | Migration lead / product |
| MUnit | Are the Mule flows themselves correctly wired? | Dev (Mule side) |

## Architectural notes

- **"Mid-migration is the hardest state to run in"** — you need the legacy and the new stack to coexist without customer-visible drift. This project shows exactly that.
- **The gateway inverts Mule's orchestration model**: Mule's scatter-gather → `Promise.all` in Express. Timeouts, retries, circuit breakers (`opossum`) are all explicit pieces you own, not connector properties.
- **Pact is the linchpin**: the gateway's consumer test freezes the contract for `/orders`. Today orders-service satisfies it. Tomorrow, when customers moves to Node, we write consumer expectations against customers too — and the new Node provider must pass them before we flip traffic.
- **Stored procs don't have to move with the service**: when customers eventually migrates, we'll keep `SP_GET_CUSTOMER` as-is in Oracle and just call it from `oracledb` in Node. The DB is the stable contract; the runtime is what changes.
- **Behaviour-preserving migration**: `orders-service`'s response shape (camelCase, ISO timestamps, numeric amount) deliberately matches what the old Mule flow produced — this is verified by the parity suite at the repo root.
