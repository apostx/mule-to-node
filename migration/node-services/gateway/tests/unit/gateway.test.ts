import nock from 'nock';
import request from 'supertest';

import { createApp } from '../../src/index';

const CUSTOMERS_URL = 'http://customers.local';
const ORDERS_URL = 'http://orders.local';

describe('GET /customers/:id/full', () => {
  const app = createApp({ customersUrl: CUSTOMERS_URL, ordersUrl: ORDERS_URL });

  afterEach(() => nock.cleanAll());

  it('aggregates customer + orders and returns 200', async () => {
    nock(CUSTOMERS_URL)
      .get('/customers/1')
      .reply(200, {
        id: 1,
        firstName: 'Alice',
        lastName: 'Anderson',
        email: 'alice@example.com',
        createdAt: '2025-01-01T00:00:00Z',
      });

    nock(ORDERS_URL)
      .get('/orders')
      .query({ customerId: '1' })
      .reply(200, [
        {
          id: 101,
          customerId: 1,
          product: 'Laptop',
          amount: 1299.99,
          createdAt: '2025-01-10T00:00:00.000Z',
        },
      ]);

    const res = await request(app).get('/customers/1/full');

    expect(res.status).toBe(200);
    expect(res.body.customer.firstName).toBe('Alice');
    expect(res.body.orders).toHaveLength(1);
    expect(res.body.orders[0].product).toBe('Laptop');
  });

  it('returns 404 when customer upstream returns 404 (orders still fetched)', async () => {
    nock(CUSTOMERS_URL).get('/customers/999').reply(404, { error: 'Customer not found' });
    nock(ORDERS_URL).get('/orders').query({ customerId: '999' }).reply(200, []);

    const res = await request(app).get('/customers/999/full');

    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 502 when customer upstream 500s', async () => {
    nock(CUSTOMERS_URL).get('/customers/1').reply(500, { error: 'boom' });
    nock(ORDERS_URL).get('/orders').query({ customerId: '1' }).reply(200, []);

    const res = await request(app).get('/customers/1/full');

    expect(res.status).toBe(502);
  });

  it('returns 502 when orders upstream 500s', async () => {
    nock(CUSTOMERS_URL).get('/customers/1').reply(200, {
      id: 1,
      firstName: 'A',
      lastName: 'B',
      email: 'x@y',
      createdAt: '2025-01-01T00:00:00Z',
    });
    nock(ORDERS_URL).get('/orders').query({ customerId: '1' }).reply(500);

    const res = await request(app).get('/customers/1/full');

    expect(res.status).toBe(502);
  });

  it('propagates incoming x-request-id to the response and upstream calls', async () => {
    const reqId = 'test-req-id-abc';
    let customersSawId: string | undefined;
    let ordersSawId: string | undefined;

    nock(CUSTOMERS_URL)
      .get('/customers/1')
      .reply(function () {
        customersSawId = (this.req.headers['x-request-id'] as string | undefined);
        return [200, { id: 1, firstName: 'A', lastName: 'B', email: 'x@y', createdAt: '2025-01-01T00:00:00Z' }];
      });

    nock(ORDERS_URL)
      .get('/orders')
      .query({ customerId: '1' })
      .reply(function () {
        ordersSawId = (this.req.headers['x-request-id'] as string | undefined);
        return [200, []];
      });

    const res = await request(app).get('/customers/1/full').set('x-request-id', reqId);

    expect(res.headers['x-request-id']).toBe(reqId);
    expect(customersSawId).toBe(reqId);
    expect(ordersSawId).toBe(reqId);
  });
});
