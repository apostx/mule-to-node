# `mule-learning` — Project 1: Pure Mule

Minimalistic Mule 4 app with two flows hitting two databases. Purpose: learn Mule fundamentals hands-on.

## Endpoints

| Method | URL | Backend |
| --- | --- | --- |
| `GET`  | `/customers/{id}`              | Oracle — `SP_GET_CUSTOMER(p_id, p_cursor OUT REF_CURSOR)` |
| `POST` | `/customers`                   | Oracle — `SP_CREATE_CUSTOMER(p_first, p_last, p_email, p_new_id OUT)` |
| `GET`  | `/orders?customerId={id}`      | MySQL — `SELECT ... FROM orders WHERE customer_id = ?` |

## Run

```bash
# From repo root
docker compose up -d oracle mysql
docker compose --profile mule-learning up -d mule-learning
curl http://localhost:8081/customers/1
curl "http://localhost:8081/orders?customerId=1"
```

## Project layout

```
mule-learning/
├── pom.xml                              # mule-maven-plugin, connectors, JDBC drivers, munit
├── mule-artifact.json                   # declares configs loaded at startup
├── Dockerfile                           # Maven build + Mule CE standalone runtime
└── src/
    ├── main/
    │   ├── mule/
    │   │   ├── global-configs.xml       # HTTP listener + both DB connection configs
    │   │   ├── customers-flow.xml       # GET /customers/{id}, POST /customers
    │   │   └── orders-flow.xml          # GET /orders
    │   └── resources/
    │       ├── config.yaml              # externalised properties (uses env vars)
    │       └── log4j2.xml
    └── test/
        └── munit/
            ├── customers-flow-test.xml  # mocks DB, asserts on mapped JSON + httpStatus
            └── orders-flow-test.xml
```

## MUnit tests

```bash
mvn test                                 # runs the MUnit suite, no DB required
```

The tests use `mock-when` against the DB connector operations (matched by `doc:name`) so they run fully in-memory.

---

## Key Mule concepts this project illustrates

### 1. Message + event model
Every flow starts with a **source** (here, `http:listener`) that creates a `Message` (payload + attributes). Each processor transforms the message and passes it on. `attributes` carries protocol metadata (URI params, query params, headers); `payload` is the body.

### 2. Flow structure
```
<flow>
  <source .../>               <!-- http listener -->
  <processor ...>             <!-- db operation -->
  <processor ...>             <!-- transform (DataWeave) -->
  <error-handler> ... </error-handler>
</flow>
```

### 3. DB connector — generic vs stored-procedure
- `db:select` takes plain SQL + `:namedParam` placeholders.
- `db:stored-procedure` uses JDBC callable syntax `{ CALL proc(:in, :out) }` with `<db:output-parameters>` — this is how `REF_CURSOR` / `OUT` params come back. The Oracle ref-cursor arrives as `payload.p_cursor` (array of rows).

### 4. DataWeave 2.0
Pure transform language. `%dw 2.0` header + `output application/json` + expression. Here we rename Oracle's `SNAKE_CASE` columns to `camelCase` — classic DB-to-JSON remap.

### 5. Property externalisation
`<configuration-properties file="config.yaml" />` loads YAML; `${oracle.host}` interpolates. YAML itself references `${ENV_VAR}` so runtime config flows from Docker env.

### 6. Error handling
`<on-error-propagate>` inside `<error-handler>` catches errors and maps them to a JSON body + HTTP status. Mule's error taxonomy (e.g. `DB:CONNECTIVITY`, `HTTP:CLIENT`) lets you match specific categories.

### 7. Setting HTTP response codes
Mule 4's `http:listener` uses `statusCode="#[vars.httpStatus default 200]"`. Set `vars.httpStatus` in the flow (e.g. `404`) and it flows back to the response.

### 8. MUnit
Mock connector operations by `doc:name`; drive the flow with a manufactured event (`munit:set-event`); assert with `munit-tools:assert-that` + `MunitTools::equalTo(...)`. No real DB needed for logic tests.

---

## Mule concepts demonstrated

- **"Mule flow = a pipeline of processors triggered by a source."** The message flowing through has `payload` + `attributes`, and DataWeave transforms between shapes at any step.
- **Stored procedures are first-class** in the Mule DB connector — `OUT` params (including `REF_CURSOR`) map to keys in the resulting payload. No custom JDBC plumbing needed.
- **DataWeave is the main lever** for shaping integration responses — it's what you'd replace with plain JS mappers in Node (`rows.map(toDto)`).
- **Config externalisation** uses `configuration-properties` + property placeholders; in Node this is `dotenv` or direct `process.env` reads.
- **Error propagation** via `on-error-propagate` is the Mule version of Express error middleware — you map specific error types to HTTP statuses.
- **MUnit mirrors Jest/Supertest**: mock connectors, drive flows, assert on payload/vars. Doubles as the contract specification for the flow's behaviour.
