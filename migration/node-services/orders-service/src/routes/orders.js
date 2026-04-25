const express = require('express');
const { getPool } = require('../db/mysql');

const router = express.Router();

function toDto(row) {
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
      return res
        .status(400)
        .json({ error: 'customerId query parameter is required and must be numeric' });
    }
    const [rows] = await getPool().execute(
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
    const { customerId, product, amount } = req.body || {};
    if (customerId == null || !product || amount == null) {
      return res
        .status(400)
        .json({ error: 'customerId, product and amount are required' });
    }
    const [result] = await getPool().execute(
      'INSERT INTO orders (customer_id, product, amount) VALUES (?, ?, ?)',
      [Number(customerId), product, Number(amount)],
    );
    res.status(201).json({ id: result.insertId, status: 'created' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
