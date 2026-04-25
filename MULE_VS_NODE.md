# Mule ↔ Node.js — layer-by-layer implementation map

For every layer of a typical integration service, this doc points to the
**exact Mule XML** and the **exact Node.js code** that implement it in this repo.
Use it as a quick reference when comparing the two stacks side by side.

Legend:
- **Mule (CE 4.4)** — [mule-learning/](mule-learning/) and [migration/mule-app/](migration/mule-app/)
- **Node 20 (Express)** — [migration/node-services/orders-service/](migration/node-services/orders-service/) and [migration/node-services/gateway/](migration/node-services/gateway/)

---

## 1. HTTP entry point (listener / server)

| Concept                 | Mule                                                                                         | Node / Express                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Server + port binding   | `<http:listener-config>` in [mule-learning/src/main/mule/global-configs.xml](mule-learning/src/main/mule/global-configs.xml) | `express()` + `app.listen(port)` in [orders-service/src/index.js](migration/node-services/orders-service/src/index.js) |
| Per-route attachment    | `<http:listener path="/customers/{id}">` in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) | `router.get('/orders', …)` in [orders-service/src/routes/orders.js](migration/node-services/orders-service/src/routes/orders.js) |
| Health check            | (none — add a flow with `path="/health"`)                                                    | `app.get('/health', …)` in [orders-service/src/index.js](migration/node-services/orders-service/src/index.js) |

---

## 2. Request input parsing

| Concept             | Mule                                                                                            | Node / Express                                                                |
| ------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| URI / path param    | `attributes.uriParams.id` in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) | `req.params.id` in [gateway/src/index.js](migration/node-services/gateway/src/index.js) |
| Query string param  | `attributes.queryParams.customerId` in [orders-flow.xml](mule-learning/src/main/mule/orders-flow.xml) | `req.query.customerId` in [orders-service/src/routes/orders.js](migration/node-services/orders-service/src/routes/orders.js) |
| JSON body           | `payload.firstName` (implicit — HTTP listener auto-parses JSON based on content-type) in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) create-customer flow | `req.body.customerId` (requires `app.use(express.json())`) in [orders-service/src/routes/orders.js](migration/node-services/orders-service/src/routes/orders.js) |

---

## 3. Input validation

| Concept               | Mule                                                                                   | Node / Express                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Required / type check | Implicit via `as Number` coercion (fails → `<on-error-propagate>`)                     | Explicit `if (!Number.isFinite(customerId)) return res.status(400)…` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |

---

## 4. Database connection / pool

| Concept            | Mule                                                                                            | Node / Express                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Connection config  | `<db:config>` + `<db:oracle-connection>` / `<db:my-sql-connection>` in [global-configs.xml](mule-learning/src/main/mule/global-configs.xml) | `mysql.createPool({ host, user, … })` in [orders-service/src/db/mysql.js](migration/node-services/orders-service/src/db/mysql.js) |
| Credentials        | `${oracle.user}` / `${oracle.password}` → [config.yaml](mule-learning/src/main/resources/config.yaml) | `process.env.MYSQL_USER` / `process.env.MYSQL_PASSWORD` in [mysql.js](migration/node-services/orders-service/src/db/mysql.js) |
| Pooling            | Implicit inside `<db:config>` (HikariCP under the hood)                                         | Explicit `waitForConnections: true, connectionLimit: 10` in [mysql.js](migration/node-services/orders-service/src/db/mysql.js) |

---

## 5. Query execution

| Concept                    | Mule                                                                                                        | Node / Express                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Parameterised SELECT       | `<db:select>` with `<db:sql>` + `<db:input-parameters>` in [orders-flow.xml](mule-learning/src/main/mule/orders-flow.xml) | `pool.execute('SELECT … WHERE customer_id = ?', [customerId])` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |
| Parameterised INSERT       | (example in the stored proc below)                                                                          | `pool.execute('INSERT INTO orders … VALUES (?, ?, ?)', [customerId, product, amount])` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |
| Stored procedure (IN/OUT)  | `<db:stored-procedure>` with `<db:input-parameters>` + `<db:output-parameters type="REF_CURSOR">` in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) | (not ported yet) — would be `connection.execute(sql, { p_id, p_cursor: { dir: BIND_OUT, type: CURSOR } })` with `oracledb` |
| Scalar OUT parameter       | `<db:output-parameter key="p_new_id" type="NUMERIC" />` in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) `create-customer` flow | (same as above — `oracledb` `BIND_OUT` with `NUMBER`)                                                 |

---

## 6. Response transformation

| Concept            | Mule (CE uses `<set-payload>` + DataWeave)                                                       | Node / Express                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Row → DTO mapping  | `<set-payload value="#[%dw 2.0 output application/json --- { id: …, firstName: … }]" />` in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) | `function toDto(row) { return { id: row.id, customerId: row.customer_id, … } }` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |
| Array map          | `payload map ((o) -> { id: o.id, … })` in [orders-flow.xml](mule-learning/src/main/mule/orders-flow.xml) | `rows.map(toDto)` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |
| Type coercion      | `as Number`, `as String`, `(val as LocalDateTime) as String` inside DW                           | `Number(row.amount)`, `row.created_at.toISOString()` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |

> **Note on CE vs EE:** Mule Enterprise has a dedicated `<ee:transform>` element.
> This repo uses the Community Edition runtime, so we do transforms via
> `<set-payload value="#[%dw 2.0 …]">` — same DataWeave, different wrapper.

---

## 7. Status code / response headers

| Concept                | Mule                                                                                   | Node / Express                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Status via variable    | `<set-variable variableName="httpStatus" value="404" />` + `<http:response statusCode="#[vars.httpStatus default 200]" />` in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) | `res.status(404).json({ … })` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |
| 201 for POST           | Default `statusCode="201"` on `<http:response>` of the `POST /customers` flow in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) | `res.status(201).json({ id: result.insertId })` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |

---

## 8. Error handling

| Concept           | Mule                                                                                   | Node / Express                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Catch + propagate | `<error-handler><on-error-propagate type="ANY"> … </on-error-propagate></error-handler>` in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) | `app.use((err, req, res, next) => { res.status(err.status || 500).json({ error: err.message }) })` in [orders-service/src/index.js](migration/node-services/orders-service/src/index.js) |
| Per-route try     | (N/A — flows catch via error-handler block)                                            | `try { … } catch (err) { next(err) }` in [orders.js](migration/node-services/orders-service/src/routes/orders.js) |

---

## 9. Conditional logic

| Concept    | Mule                                                                                                  | Node / Express                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| If / else  | `<choice><when expression="#[sizeOf(payload.p_cursor) == 0]">…</when><otherwise>…</otherwise></choice>` in [customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) | `if (customer == null) return res.status(404)…` in [gateway/src/index.js](migration/node-services/gateway/src/index.js) |

---

## 10. Configuration / externalised properties

| Concept         | Mule                                                                                              | Node / Express                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Source file     | `<configuration-properties file="config.yaml" />` in [global-configs.xml](mule-learning/src/main/mule/global-configs.xml), values in [config.yaml](mule-learning/src/main/resources/config.yaml) | `process.env.XYZ` (populated by docker-compose `environment:` blocks)                           |
| Placeholder     | `${oracle.host}` inside XML                                                                       | `process.env.MYSQL_HOST` in [mysql.js](migration/node-services/orders-service/src/db/mysql.js)  |

---

## 11. Logging

| Concept         | Mule                                                                                    | Node / Express                                                                               |
| --------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Framework       | Log4j2, configured in [log4j2.xml](mule-learning/src/main/resources/log4j2.xml)         | `pino` + `pino-http` middleware in [orders-service/src/index.js](migration/node-services/orders-service/src/index.js) |
| Per-request log | Implicit (each `<flow>` run is logged at INFO)                                          | `app.use(pinoHttp({ logger }))` auto-logs each request                                        |

---

## 12. Orchestration — the gateway

This one exists **only in Node** in this repo. It replaces what would be a Mule
Scatter-Gather flow.

| Concept                          | Mule (if it existed)                                   | Node (actual implementation)                                                                                             |
| -------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Parallel fan-out                 | `<scatter-gather>` with two `<route>` branches          | `Promise.all([ http.get(customersUrl), http.get(ordersUrl) ])` in [gateway/src/index.js](migration/node-services/gateway/src/index.js) |
| 404 short-circuit on one branch  | `<try>` + error-handler routing                         | `.catch(err => { if (err.response?.status === 404) return null; throw err })` in [gateway/src/index.js](migration/node-services/gateway/src/index.js) |
| Aggregation                      | Another DataWeave `%dw` that merges the two payloads    | `res.json({ customer, orders })` in [gateway/src/index.js](migration/node-services/gateway/src/index.js)                 |

---

## 13. Deployment artifact

| Concept            | Mule                                                                                 | Node / Express                                                                              |
| ------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Built artifact     | `mule-maven-plugin` packages `.jar` (via [pom.xml](mule-learning/pom.xml)) — built in [mule-learning/Dockerfile](mule-learning/Dockerfile) | Plain source — no build step (via [orders-service/Dockerfile](migration/node-services/orders-service/Dockerfile))         |
| Runtime            | Mule CE standalone (downloaded from mulesoft.org in the Dockerfile)                  | `node:20-alpine` running `node src/index.js`                                                |
| Artifact manifest  | [mule-artifact.json](mule-learning/mule-artifact.json)                               | [package.json](migration/node-services/orders-service/package.json)                         |

---

## 14. Testing

| Concept               | Mule                                                                                                  | Node / Express                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Unit / flow tests     | MUnit (`<munit:test>` + `<munit:mock-when>`) in [mule-learning/src/test/munit/](mule-learning/src/test/munit/) | Jest + Supertest in [orders-service/tests/unit/](migration/node-services/orders-service/tests/unit/) |
| Integration tests     | (flow-level MUnit with mocks)                                                                         | Testcontainers + real MySQL in [orders-service/tests/integration/](migration/node-services/orders-service/tests/integration/) |
| Contract tests        | Pact **provider** verification (Pact is protocol-level, so same tool verifies both Mule and Node)      | Pact **consumer** in [gateway/tests/contract/](migration/node-services/gateway/tests/contract/), **provider** verification in [orders-service/tests/contract/](migration/node-services/orders-service/tests/contract/) |
| Parity / shadow       | N/A                                                                                                   | [tests/parity/parity.test.js](tests/parity/parity.test.js) — diffs Mule vs Node for the same request |

---

## At-a-glance repo walk

Quick jumps — *"show me…"*:

- **…the Mule HTTP listener** → [mule-learning/src/main/mule/global-configs.xml](mule-learning/src/main/mule/global-configs.xml)
- **…a Mule stored-proc call** → [mule-learning/src/main/mule/customers-flow.xml](mule-learning/src/main/mule/customers-flow.xml) (`<db:stored-procedure>`)
- **…a Mule DataWeave transform** → same file (`<set-payload value="#[%dw 2.0 …]" />`)
- **…the Node equivalent of a stored-proc call** → (not yet migrated; file-level placeholder is [migration/mule-app/](migration/mule-app/) — the talking point is *"stored-proc-heavy services migrate last"*)
- **…the Node equivalent of a Mule SELECT + DataWeave** → [orders-service/src/routes/orders.js](migration/node-services/orders-service/src/routes/orders.js)
- **…the gateway that replaces a Mule Scatter-Gather** → [gateway/src/index.js](migration/node-services/gateway/src/index.js)
- **…a contract that the new Node provider must satisfy** → [gateway/tests/contract/gateway.consumer.test.js](migration/node-services/gateway/tests/contract/gateway.consumer.test.js) generates the Pact; both Mule and Node providers are verified against it.
