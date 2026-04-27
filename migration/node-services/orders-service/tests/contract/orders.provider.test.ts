import path from 'path';
import { AddressInfo } from 'net';
import { Server } from 'http';
import { Verifier } from '@pact-foundation/pact';

import { createApp } from '../../src/index';
import * as db from '../../src/db/mysql';

jest.setTimeout(120000);

interface OrderRow {
  id: number;
  customer_id: number;
  product: string;
  amount: string;
  created_at: Date;
}

describe('orders-service Pact provider verification', () => {
  let server: Server;
  let providerBaseUrl: string;
  const mockState: {
    ordersByCustomer: Record<number, OrderRow[]>;
    nextInsertId: number;
  } = { ordersByCustomer: {}, nextInsertId: 999 };

  beforeAll((done) => {
    const execute = jest.fn(async (sql: string, params: unknown[]) => {
      if (/FROM orders/i.test(sql)) {
        const key = params[0] as number;
        const rows = mockState.ordersByCustomer[key] || [];
        return [rows, []];
      }
      if (/INSERT INTO orders/i.test(sql)) {
        return [{ insertId: mockState.nextInsertId++ }, []];
      }
      return [[], []];
    });
    db.setPool({ execute, end: async () => {} } as unknown as ReturnType<typeof db.getPool>);

    const app = createApp();
    server = app.listen(0, () => {
      const addr = server.address() as AddressInfo;
      providerBaseUrl = `http://127.0.0.1:${addr.port}`;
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
