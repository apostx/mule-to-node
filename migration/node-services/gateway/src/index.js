const express = require('express');
const path = require('path');
const axios = require('axios');
const pino = require('pino');
const pinoHttp = require('pino-http');

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

function createApp(opts = {}) {
  const customersUrl =
    opts.customersUrl || process.env.CUSTOMERS_URL || 'http://localhost:8091';
  const ordersUrl =
    opts.ordersUrl || process.env.ORDERS_URL || 'http://localhost:3002';
  const muleLearningUrl =
    opts.muleLearningUrl || process.env.MULE_LEARNING_URL || 'http://localhost:8081';
  const timeoutMs = Number(opts.timeoutMs || process.env.TIMEOUT_MS || 5000);

  const http = axios.create({ timeout: timeoutMs });

  const app = express();
  app.use(express.json());
  app.use(pinoHttp({ logger }));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  async function fetchFull(id) {
    const [customer, orders] = await Promise.all([
      http
        .get(`${customersUrl}/customers/${encodeURIComponent(id)}`)
        .then((r) => r.data)
        .catch((err) => {
          if (err.response && err.response.status === 404) return null;
          throw err;
        }),
      http
        .get(`${ordersUrl}/orders`, { params: { customerId: id } })
        .then((r) => r.data),
    ]);
    return { customer, orders };
  }

  app.get('/customers/:id/full', async (req, res, next) => {
    try {
      const { customer, orders } = await fetchFull(req.params.id);
      if (customer == null) {
        return res.status(404).json({ error: 'Customer not found', id: req.params.id });
      }
      res.json({ customer, orders });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/full/:id', async (req, res, next) => {
    try {
      const { customer, orders } = await fetchFull(req.params.id);
      if (customer == null) {
        return res.status(404).json({ error: 'Customer not found', id: req.params.id });
      }
      res.json({ customer, orders });
    } catch (err) {
      next(err);
    }
  });

  const proxyTargets = {
    'mule-learning': muleLearningUrl,
    'migration-mule': customersUrl,
    'orders-svc': ordersUrl,
  };

  async function proxy(target, req, res, next) {
    try {
      const base = proxyTargets[target];
      if (!base) return res.status(404).json({ error: 'unknown proxy target', target });
      const suffix = req.originalUrl.replace(new RegExp(`^/api/${target}`), '') || '/';
      const upstream = await http({
        method: req.method,
        url: `${base}${suffix}`,
        data: req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body,
        validateStatus: () => true,
      });
      res
        .status(upstream.status)
        .set('content-type', upstream.headers['content-type'] || 'application/json')
        .send(upstream.data);
    } catch (err) {
      next(err);
    }
  }

  app.all('/api/mule-learning/*', (req, res, next) => proxy('mule-learning', req, res, next));
  app.all('/api/migration-mule/*', (req, res, next) => proxy('migration-mule', req, res, next));
  app.all('/api/orders-svc/*', (req, res, next) => proxy('orders-svc', req, res, next));

  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use((err, req, res, _next) => {
    if (req.log) req.log.error({ err: { message: err.message } }, 'gateway request failed');
    res.status(502).json({
      error: 'upstream failure',
      detail: err.message,
    });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, () => logger.info({ port }, 'gateway listening'));
}

module.exports = { createApp };
