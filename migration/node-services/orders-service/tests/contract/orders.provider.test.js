const path = require('path');
const { Verifier } = require('@pact-foundation/pact');

const { createApp } = require('../../src/index');
const db = require('../../src/db/mysql');

jest.setTimeout(120000);

describe('orders-service Pact provider verification', () => {
  let server;
  let providerBaseUrl;
  const mockState = { ordersByCustomer: {}, nextInsertId: 999 };

  beforeAll((done) => {
    // Stub the DB pool — Pact verifies that the provider SATISFIES the
    // contract. The DB is an implementation detail; stateHandlers below
    // shape the in-memory data that drives the assertions.
    const execute = jest.fn(async (sql, params) => {
      if (/FROM orders/i.test(sql)) {
        const rows = mockState.ordersByCustomer[params[0]] || [];
        return [rows, []];
      }
      if (/INSERT INTO orders/i.test(sql)) {
        return [{ insertId: mockState.nextInsertId++ }, []];
      }
      return [[], []];
    });
    db.setPool({ execute, end: async () => {} });

    const app = createApp();
    server = app.listen(0, () => {
      providerBaseUrl = `http://127.0.0.1:${server.address().port}`;
      done();
    });
  });

  afterAll((done) => {
    db.resetPool();
    server.close(done);
  });

  it('verifies the gateway → orders-service pact', async () => {
    const pactFile = path.resolve(
      __dirname,
      '../../../../..',
      'tests/pacts/gateway-orders-service.json',
    );

    await new Verifier({
      provider: 'orders-service',
      providerBaseUrl,
      pactUrls: [pactFile],
      stateHandlers: {
        'customer 1 has two orders': async () => {
          mockState.ordersByCustomer = {
            1: [
              {
                id: 101,
                customer_id: 1,
                product: 'Laptop',
                amount: '1299.99',
                created_at: new Date('2025-01-10T00:00:00Z'),
              },
              {
                id: 102,
                customer_id: 1,
                product: 'Mouse',
                amount: '25.50',
                created_at: new Date('2025-01-11T00:00:00Z'),
              },
            ],
          };
        },
        'customer 999 has no orders': async () => {
          mockState.ordersByCustomer = { 999: [] };
        },
      },
    }).verifyProvider();
  });
});
