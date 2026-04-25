const axios = require('axios');

const MULE_LEARNING = process.env.MULE_LEARNING_URL || 'http://localhost:8081';
const MIGRATION_MULE = process.env.MIGRATION_MULE_URL || 'http://localhost:8091';
const ORDERS = process.env.ORDERS_URL || 'http://localhost:3002';
const GATEWAY = process.env.GATEWAY_URL || 'http://localhost:3000';

const get = (url, opts) =>
  axios.get(url, { validateStatus: () => true, ...opts });

describe('E2E smoke — full stack', () => {
  describe('Project 1 — mule-learning', () => {
    it('GET /customers/1 returns a customer DTO', async () => {
      const res = await get(`${MULE_LEARNING}/customers/1`);
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({
        id: expect.any(Number),
        firstName: expect.any(String),
        lastName: expect.any(String),
        email: expect.any(String),
      });
    });

    it('GET /customers/999 returns 404', async () => {
      const res = await get(`${MULE_LEARNING}/customers/999`);
      expect(res.status).toBe(404);
    });

    it('GET /orders?customerId=1 returns a non-empty array', async () => {
      const res = await get(`${MULE_LEARNING}/orders`, {
        params: { customerId: 1 },
      });
      expect(res.status).toBe(200);
      expect(Array.isArray(res.data)).toBe(true);
      expect(res.data.length).toBeGreaterThan(0);
      expect(res.data[0]).toHaveProperty('customerId', 1);
    });
  });

  describe('Project 2 — migration (hybrid)', () => {
    it('legacy mule-app GET /customers/1 returns a customer DTO', async () => {
      const res = await get(`${MIGRATION_MULE}/customers/1`);
      expect(res.status).toBe(200);
      expect(res.data.firstName).toBeDefined();
    });

    it('migrated orders-service GET /orders returns array', async () => {
      const res = await get(`${ORDERS}/orders`, {
        params: { customerId: 1 },
      });
      expect(res.status).toBe(200);
      expect(Array.isArray(res.data)).toBe(true);
    });

    it('gateway GET /customers/1/full aggregates customer + orders', async () => {
      const res = await get(`${GATEWAY}/customers/1/full`);
      expect(res.status).toBe(200);
      expect(res.data).toHaveProperty('customer');
      expect(res.data).toHaveProperty('orders');
      expect(res.data.customer).toHaveProperty('firstName');
      expect(Array.isArray(res.data.orders)).toBe(true);
    });

    it('gateway GET /customers/999/full returns 404', async () => {
      const res = await get(`${GATEWAY}/customers/999/full`);
      expect(res.status).toBe(404);
    });
  });

  describe('Health checks', () => {
    it.each([
      ['orders-service', `${ORDERS}/health`],
      ['gateway', `${GATEWAY}/health`],
    ])('%s /health returns 200 ok', async (_name, url) => {
      const res = await get(url);
      expect(res.status).toBe(200);
      expect(res.data).toEqual({ status: 'ok' });
    });
  });
});
