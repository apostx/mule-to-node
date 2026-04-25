const path = require('path');
const request = require('supertest');
const { MySqlContainer } = require('@testcontainers/mysql');

const { createApp } = require('../../src/index');
const db = require('../../src/db/mysql');

jest.setTimeout(120000);

describe('orders-service integration (real MySQL via testcontainers)', () => {
  let container;
  let app;

  beforeAll(async () => {
    const schemaPath = path.resolve(
      __dirname,
      '../../../../..',
      'db/mysql/init/01-schema.sql',
    );

    container = await new MySqlContainer('mysql:8.0')
      .withDatabase('orders_db')
      .withUsername('appuser')
      .withUserPassword('apppass')
      .withRootPassword('rootpass')
      .withCopyFilesToContainer([
        { source: schemaPath, target: '/docker-entrypoint-initdb.d/01-schema.sql' },
      ])
      .start();

    const pool = db.createPool({
      host: container.getHost(),
      port: container.getPort(),
      user: 'appuser',
      password: 'apppass',
      database: 'orders_db',
    });
    db.setPool(pool);

    app = createApp();
  });

  afterAll(async () => {
    const pool = db.getPool();
    if (pool && typeof pool.end === 'function') await pool.end();
    db.resetPool();
    if (container) await container.stop();
  });

  it('GET /orders returns seeded rows for customer 1', async () => {
    const res = await request(app).get('/orders?customerId=1');
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(2);
    for (const o of res.body) {
      expect(o.customerId).toBe(1);
      expect(typeof o.product).toBe('string');
      expect(typeof o.amount).toBe('number');
      expect(typeof o.createdAt).toBe('string');
    }
  });

  it('GET /orders returns empty array for unknown customer', async () => {
    const res = await request(app).get('/orders?customerId=999');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('POST /orders inserts a row and GET reflects it', async () => {
    const create = await request(app)
      .post('/orders')
      .send({ customerId: 2, product: 'Headset', amount: 59.99 });
    expect(create.status).toBe(201);
    expect(create.body.id).toBeGreaterThan(0);

    const list = await request(app).get('/orders?customerId=2');
    expect(list.body.some((o) => o.product === 'Headset')).toBe(true);
  });
});
