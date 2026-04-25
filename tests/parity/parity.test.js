const axios = require('axios');

// Mule = the pre-migration implementation (mule-learning, port 8081).
// Node = the post-migration implementation (orders-service, port 3002).
// For the migration to be "safe", both must return the same logical response
// for the same input — ignoring fields we've explicitly agreed can drift.
const MULE_URL = process.env.MULE_URL || 'http://localhost:8081';
const NODE_URL = process.env.NODE_URL || 'http://localhost:3002';

// Acceptable drift — documented, not silent.
// createdAt: Mule emits Oracle's TIMESTAMP format, Node emits ISO-8601.
//            We agreed with the consuming teams to accept this difference.
const IGNORED_FIELDS = new Set(['createdAt']);

function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (IGNORED_FIELDS.has(key)) continue;
      out[key] = normalize(value[key]);
    }
    return out;
  }
  if (typeof value === 'number') {
    // Mule may send "1299.99" as number; both should normalise to the same number
    return Number(value.toFixed(2));
  }
  return value;
}

describe('Parity — Mule /orders vs Node /orders', () => {
  const customerIds = [1, 2, 3, 999];

  test.each(customerIds)(
    'customerId=%s — Mule and Node responses are equivalent (ignoring %s)',
    async (id) => {
      const [mule, node] = await Promise.all([
        axios.get(`${MULE_URL}/orders`, {
          params: { customerId: id },
          validateStatus: () => true,
        }),
        axios.get(`${NODE_URL}/orders`, {
          params: { customerId: id },
          validateStatus: () => true,
        }),
      ]);

      expect(node.status).toBe(mule.status);
      expect(normalize(node.data)).toEqual(normalize(mule.data));
    },
  );
});
