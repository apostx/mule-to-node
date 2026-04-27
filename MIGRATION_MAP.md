# Migration Map — what moved, what didn't, where it lives now

This is the file-level ledger of the Mule → Node.js migration in this repo.

For *concept* mapping (what `Flow` is in Express, what `<db:stored-procedure>`
maps to in `oracledb`), see [MULE_VS_NODE.md](MULE_VS_NODE.md).
This document tracks **specific code**: original Mule file → migration target →
status.

---

## Reference points

The repo has two parallel views of the same domain:

- **`mule-learning/`** — the complete original Mule app. It owns *every* flow
  (customers + orders, both DBs). Treat this as the **before** snapshot —
  the world before any migration.
- **`migration/`** — the **after / mid-migration** snapshot:
  - `migration/mule-app/` — the **subset of Mule flows that are still in Mule**.
  - `migration/node-services/orders-service/` — flows that **were migrated to Node**.
  - `migration/node-services/gateway/` — **new in Node**, no Mule predecessor.

So the diff between `mule-learning/` and `migration/mule-app/` directly shows
**what was peeled off and moved**.

---

## Status overview

| Capability                          | Original Mule file                                                                                          | Current state             | Node target                                                                                              | Status              |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------- |
| `GET /customers/{id}`               | [mule-learning/src/main/mule/customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) (`get-customer-by-id` flow, calls `SP_GET_CUSTOMER`) | **still in Mule**         | [migration/mule-app/src/main/mule/customers-flow.xml](migration/mule-app/src/main/mule/customers-flow.xml) (same flow, lifted into the legacy app) — Node target not yet built. | **NOT migrated**    |
| `POST /customers`                   | [mule-learning/src/main/mule/customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) (`create-customer` flow, calls `SP_CREATE_CUSTOMER`) | **only in `mule-learning`** | Not exposed by `migration/mule-app` and not migrated. To migrate: a Node `customers-service` calling Oracle via `oracledb` `BIND_OUT`. | **NOT migrated**    |
| `GET /orders?customerId=`           | [mule-learning/src/main/mule/orders-flow.xml](mule-learning/src/main/mule/orders-flow.xml) (`get-orders-by-customer` flow, MySQL `<db:select>`) | **migrated**              | [migration/node-services/orders-service/src/routes/orders.ts](migration/node-services/orders-service/src/routes/orders.ts) (`router.get('/orders', …)`) | **MIGRATED**        |
| `POST /orders`                      | *(none — no Mule predecessor)*                                                                              | **only in Node**          | [migration/node-services/orders-service/src/routes/orders.ts](migration/node-services/orders-service/src/routes/orders.ts) (`router.post('/orders', …)`) | **NEW IN NODE**     |
| Customer + orders aggregation       | *(would have been a Mule `<scatter-gather>` flow — never actually built)*                                  | **only in Node**          | [migration/node-services/gateway/src/index.ts](migration/node-services/gateway/src/index.ts) (`fetchFull` — `Promise.all`) | **NEW IN NODE**     |
| `GET /health`                       | *(none — Mule runtime doesn't expose one by default)*                                                       | **only in Node**          | [orders-service/src/index.ts](migration/node-services/orders-service/src/index.ts), [gateway/src/index.ts](migration/node-services/gateway/src/index.ts) | **NEW IN NODE**     |
| `GET /metrics` (Prometheus)         | *(none)*                                                                                                    | **only in Node**          | [orders-service/src/index.ts](migration/node-services/orders-service/src/index.ts), [gateway/src/index.ts](migration/node-services/gateway/src/index.ts) (`prom-client`) | **NEW IN NODE**     |
| `POST /auth/login` + `/admin/*`     | *(none)*                                                                                                    | **only in Node**          | [gateway/src/auth.ts](migration/node-services/gateway/src/auth.ts), [gateway/src/index.ts](migration/node-services/gateway/src/index.ts) | **NEW IN NODE**     |
| `GET /docs` (Swagger UI)            | *(none)*                                                                                                    | **only in Node**          | [gateway/openapi.yaml](migration/node-services/gateway/openapi.yaml) + [gateway/src/index.ts](migration/node-services/gateway/src/index.ts) (`/docs`, `/openapi.yaml`, `/openapi.json`) | **NEW IN NODE**     |

---

## The one fully-migrated flow, side by side

The orders flow was lifted out of Mule. Here's the complete before/after.

### Before (Mule) — [`mule-learning/src/main/mule/orders-flow.xml`](mule-learning/src/main/mule/orders-flow.xml)

```xml
<flow name="get-orders-by-customer" doc:name="GET /orders?customerId=...">
    <http:listener config-ref="HTTP_Listener_config" path="/orders" allowedMethods="GET">
        <http:response statusCode="#[vars.httpStatus default 200]" />
        <http:error-response statusCode="#[vars.httpStatus default 500]" />
    </http:listener>

    <db:select doc:name="SELECT orders" config-ref="MySQL_Config">
        <db:sql><![CDATA[SELECT id, customer_id, product, amount, created_at
                           FROM orders
                          WHERE customer_id = :customerId
                       ORDER BY id]]></db:sql>
        <db:input-parameters><![CDATA[#[{ 'customerId' : attributes.queryParams.customerId as Number }]]]></db:input-parameters>
    </db:select>

    <set-payload doc:name="Rows → JSON" mimeType="application/json" value="#[%dw 2.0
output application/json
---
payload map ((o) -> {
  id:         o.id,
  customerId: o.customer_id,
  product:    o.product,
  amount:     o.amount,
  createdAt:  o.created_at as String
})]" />

    <error-handler>
        <on-error-propagate type="ANY">
            <set-variable variableName="httpStatus" value="500" />
            <set-payload mimeType="application/json" value='#[output application/json --- { error: error.description default "Internal error" }]' />
        </on-error-propagate>
    </error-handler>
</flow>
```

### After (Node) — [`migration/node-services/orders-service/src/routes/orders.ts`](migration/node-services/orders-service/src/routes/orders.ts)

```ts
function toDto(row: OrderRow): OrderDto {
  return {
    id: row.id,
    customerId: row.customer_id,
    product: row.product,
    amount: Number(row.amount),
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

router.get('/orders', async (req, res, next) => {
  try {
    const customerId = Number(req.query.customerId);
    if (!Number.isFinite(customerId)) {
      return res.status(400).json({ error: 'customerId query parameter is required and must be numeric' });
    }
    const [rows] = await getPool().execute<OrderRow[]>(
      'SELECT id, customer_id, product, amount, created_at FROM orders WHERE customer_id = ? ORDER BY id',
      [customerId],
    );
    res.json(rows.map(toDto));
  } catch (err) {
    next(err);
  }
});
```

### Element-for-element trace

| Mule construct                                                | Node equivalent                                                                                  |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `<http:listener path="/orders" allowedMethods="GET">`         | `router.get('/orders', …)` mounted in [orders-service/src/index.ts](migration/node-services/orders-service/src/index.ts) |
| `attributes.queryParams.customerId as Number`                  | `Number(req.query.customerId)` + `Number.isFinite(...)` guard (Mule's `as Number` throws → caught by error-handler; Node makes the guard explicit and returns 400) |
| `<db:select>` + named `:customerId` parameter                  | `getPool().execute(sql, [customerId])` — positional `?` placeholder, [orders-service/src/db/mysql.ts](migration/node-services/orders-service/src/db/mysql.ts) creates the pool |
| `%dw 2.0 output application/json --- payload map ((o) -> {…})` | `rows.map(toDto)` — plain JS mapper inside the route file                                       |
| `as String` on `o.created_at`                                  | `row.created_at.toISOString()` — Node emits ISO-8601; Mule emits Oracle's `TIMESTAMP` literal. Documented as **acceptable drift** in [tests/parity/parity.test.js](tests/parity/parity.test.js) (`IGNORED_FIELDS`). |
| `<error-handler><on-error-propagate>` + `<set-variable httpStatus="500">` + DataWeave error body | `try/catch` in the route handler → `next(err)` → centralised error middleware in [orders-service/src/index.ts](migration/node-services/orders-service/src/index.ts) |

---

## What's still in Mule (and what porting it would take)

[`migration/mule-app/src/main/mule/customers-flow.xml`](migration/mule-app/src/main/mule/customers-flow.xml) is the only Mule app left in the migration project. It wraps two stored procedures:

- `SP_GET_CUSTOMER(p_id IN, p_cursor OUT SYS_REFCURSOR)`
- (the `POST /customers` flow / `SP_CREATE_CUSTOMER` exists in `mule-learning` only — not exposed by `migration/mule-app`)

To migrate it to Node, a future `customers-service` would:

1. Use [`oracledb`](https://www.npmjs.com/package/oracledb) with thick or thin client.
2. Replace `<db:stored-procedure>` + `<db:output-parameter type="REF_CURSOR">` with:
   ```ts
   const result = await connection.execute(
     'BEGIN sp_get_customer(:p_id, :p_cursor); END;',
     { p_id: id, p_cursor: { dir: oracledb.BIND_OUT, type: oracledb.CURSOR } },
   );
   const rows = await result.outBinds.p_cursor.getRows();
   ```
3. Replicate the DataWeave projection (`ID → id`, `FIRST_NAME → firstName`, …) as a `toDto` mapper in TS.
4. Reuse the request-ID middleware, `/health`, `/metrics`, helmet, log redaction, graceful shutdown, and Zod env validation from `orders-service` as the template.

The contract the new Node provider must satisfy is already partly in place: the gateway's consumer Pact at [tests/pacts/gateway-orders-service.json](tests/pacts/gateway-orders-service.json) freezes what `/orders` looks like; an analogous customers Pact would be added before the cutover.

---

## What was added in Node that never existed in Mule

These are the gateway-side capabilities. They could conceptually have been Mule, but the migration team built them in Node so the gateway becomes the single front door.

- **Aggregation** — [gateway/src/index.ts](migration/node-services/gateway/src/index.ts) `fetchFull()` does `Promise.all([customersUrl, ordersUrl])` and merges the JSON. Replaces what would have been a Mule `<scatter-gather>` with two routes.
- **Request-ID propagation** — [gateway/src/index.ts](migration/node-services/gateway/src/index.ts) `requestIdMiddleware` + `withRequestId` reuses or generates `x-request-id` and forwards it to every upstream call. Pino logs include it; Mule needed an explicit Correlation ID strategy.
- **Prometheus `/metrics`** + **`x-request-id` echoed** + **helmet headers** + **pino redaction** + **graceful SIGTERM**. All in [gateway/src/index.ts](migration/node-services/gateway/src/index.ts) and [orders-service/src/index.ts](migration/node-services/orders-service/src/index.ts). None of these had Mule equivalents in this project — they're the production-readiness layer added during the rewrite.
- **JWT auth + `/admin/*` routes** — [gateway/src/auth.ts](migration/node-services/gateway/src/auth.ts) + a rate-limited `POST /auth/login`. Splits the API into public vs. private. Mule has its own auth modules but nothing was inherited.
- **OpenAPI / Swagger UI** — [gateway/openapi.yaml](migration/node-services/gateway/openapi.yaml) served at `/docs`. Mule has its own discovery (Anypoint Exchange / RAML) — this is the Node-side equivalent.
- **CI workflow** — [.github/workflows/ci.yml](.github/workflows/ci.yml). Runs unit + pact + integration + parity + e2e on every push/PR.

---

## How the parity test guards the migration

[tests/parity/parity.test.js](tests/parity/parity.test.js) hits both implementations of `/orders` (Mule on 8081, Node on 3002) with identical inputs (customer IDs 1, 2, 3, 999) and deep-diffs the JSON, ignoring `createdAt`. If anyone changes the Node DTO shape and breaks parity with Mule, the suite fails — the migration safety net stays armed even after the cutover.

When customers eventually moves, the same pattern applies: parity test between the Mule customers endpoint and the new Node customers endpoint, with explicit `IGNORED_FIELDS` for any documented drift.
