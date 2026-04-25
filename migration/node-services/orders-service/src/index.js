const express = require('express');
const pino = require('pino');
const pinoHttp = require('pino-http');
const ordersRouter = require('./routes/orders');

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

function createApp() {
  const app = express();
  app.use(express.json());
  app.use(pinoHttp({ logger }));

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.use(ordersRouter);

  app.use((err, req, res, next) => {
    if (req.log) req.log.error({ err }, 'request failed');
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ error: err.message || 'Internal error' });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3002);
  createApp().listen(port, () => logger.info({ port }, 'orders-service listening'));
}

module.exports = { createApp };
