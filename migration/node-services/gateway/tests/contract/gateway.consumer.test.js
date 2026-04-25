const path = require('path');
const { PactV3, MatchersV3 } = require('@pact-foundation/pact');
const axios = require('axios');

const { eachLike, integer, string, decimal } = MatchersV3;

describe('Gateway → orders-service (consumer contract)', () => {
  const provider = new PactV3({
    consumer: 'gateway',
    provider: 'orders-service',
    dir: path.resolve(__dirname, '../../../../..', 'tests/pacts'),
    logLevel: 'warn',
  });

  it('GET /orders?customerId=1 returns a list of orders (customer with orders)', () => {
    provider
      .given('customer 1 has two orders')
      .uponReceiving('a request for orders of customer 1')
      .withRequest({
        method: 'GET',
        path: '/orders',
        query: { customerId: '1' },
      })
      .willRespondWith({
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: eachLike({
          id: integer(101),
          customerId: integer(1),
          product: string('Laptop'),
          amount: decimal(1299.99),
          createdAt: string('2025-01-10T00:00:00.000Z'),
        }),
      });

    return provider.executeTest(async (mockServer) => {
      const res = await axios.get(`${mockServer.url}/orders`, {
        params: { customerId: 1 },
      });
      expect(res.status).toBe(200);
      expect(Array.isArray(res.data)).toBe(true);
      expect(res.data[0]).toHaveProperty('customerId');
      expect(res.data[0]).toHaveProperty('product');
    });
  });

  it('GET /orders?customerId=999 returns an empty array (customer with no orders)', () => {
    provider
      .given('customer 999 has no orders')
      .uponReceiving('a request for orders of customer 999')
      .withRequest({
        method: 'GET',
        path: '/orders',
        query: { customerId: '999' },
      })
      .willRespondWith({
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: [],
      });

    return provider.executeTest(async (mockServer) => {
      const res = await axios.get(`${mockServer.url}/orders`, {
        params: { customerId: 999 },
      });
      expect(res.status).toBe(200);
      expect(res.data).toEqual([]);
    });
  });
});
