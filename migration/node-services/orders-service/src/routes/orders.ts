import { Router } from 'express';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { getPool } from '../db/mysql';

interface OrderRow extends RowDataPacket {
  id: number;
  customer_id: number;
  product: string;
  amount: string | number;
  created_at: Date | string;
}

interface OrderDto {
  id: number;
  customerId: number;
  product: string;
  amount: number;
  createdAt: string;
}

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

const router = Router();

router.get('/orders', async (req, res, next) => {
  try {
    const customerId = Number(req.query.customerId);
    if (!Number.isFinite(customerId)) {
      return res
        .status(400)
        .json({ error: 'customerId query parameter is required and must be numeric' });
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

router.post('/orders', async (req, res, next) => {
  try {
    const { customerId, product, amount } = (req.body || {}) as {
      customerId?: unknown;
      product?: unknown;
      amount?: unknown;
    };
    if (customerId == null || !product || amount == null) {
      return res
        .status(400)
        .json({ error: 'customerId, product and amount are required' });
    }
    const [result] = await getPool().execute<ResultSetHeader>(
      'INSERT INTO orders (customer_id, product, amount) VALUES (?, ?, ?)',
      [Number(customerId), String(product), Number(amount)],
    );
    res.status(201).json({ id: result.insertId, status: 'created' });
  } catch (err) {
    next(err);
  }
});

export default router;
