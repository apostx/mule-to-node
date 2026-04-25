const request = require('supertest');

jest.mock('../../src/db/mysql', () => {
  const execute = jest.fn();
  return {
    __execute: execute,
    getPool: () => ({ execute }),
    setPool: jest.fn(),
    resetPool: jest.fn(),
    createPool: jest.fn(),
  };
});

const mysql = require('../../src/db/mysql');
const { createApp } = require('../../src/index');

const app = createApp();

describe('GET /orders', () => {
  afterEach(() => jest.clearAllMocks());

  it('returns 400 when customerId is missing', async () => {
    const res = await request(app).get('/orders');
    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('maps snake_case rows to camelCase DTOs', async () => {
    mysql.__execute.mockResolvedValue([
      [
        {
          id: 101,
          customer_id: 1,
          product: 'Laptop',
          amount: '1299.99',
          created_at: new Date('2025-01-10T00:00:00Z'),
        },
      ],
      [],
    ]);

    const res = await request(app).get('/orders?customerId=1');

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      {
        id: 101,
        customerId: 1,
        product: 'Laptop',
        amount: 1299.99,
        createdAt: '2025-01-10T00:00:00.000Z',
      },
    ]);
    expect(mysql.__execute).toHaveBeenCalledWith(
      expect.stringContaining('FROM orders'),
      [1],
    );
  });

  it('returns 500 with JSON error body when the pool throws', async () => {
    mysql.__execute.mockRejectedValue(new Error('connection lost'));
    const res = await request(app).get('/orders?customerId=1');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'connection lost' });
  });
});

describe('POST /orders', () => {
  afterEach(() => jest.clearAllMocks());

  it('returns 201 with new id on success', async () => {
    mysql.__execute.mockResolvedValue([{ insertId: 501 }, []]);
    const res = await request(app)
      .post('/orders')
      .send({ customerId: 1, product: 'Keyboard', amount: 89 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 501, status: 'created' });
  });

  it('returns 400 when fields are missing', async () => {
    const res = await request(app).post('/orders').send({ product: 'Lonely' });
    expect(res.status).toBe(400);
  });
});
