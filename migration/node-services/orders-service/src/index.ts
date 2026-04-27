import express, { ErrorRequestHandler, RequestHandler } from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { v4 as uuid } from 'uuid';
import client from 'prom-client';
import ordersRouter from './routes/orders';
import { getPool } from './db/mysql';

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'token',
      'jwt',
      '*.password',
      '*.token',
      '*.jwt',
    ],
    censor: '[redacted]',
  },
});

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total HTTP requests, labeled by method, route, status',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration, labeled by method, route, status',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  registers: [register],
});

const requestIdMiddleware: RequestHandler = (req, res, next) => {
  const incoming = req.headers['x-request-id'];
  const id = (Array.isArray(incoming) ? incoming[0] : incoming) || uuid();
  res.setHeader('x-request-id', id);
  (req as { id?: string }).id = id;
  next();
};

const metricsMiddleware: RequestHandler = (req, res, next) => {
  const end = httpRequestDuration.startTimer();
  res.on('finish', () => {
    const route = req.route?.path || req.path;
    const labels = {
      method: req.method,
      route,
      status: String(res.statusCode),
    };
    httpRequestsTotal.inc(labels);
    end(labels);
  });
  next();
};

export function createApp() {
  const app = express();

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(express.json());
  app.use(pinoHttp({ logger }));
  app.use(metricsMiddleware);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/metrics', async (_req, res, next) => {
    try {
      res.set('Content-Type', register.contentType);
      res.send(await register.metrics());
    } catch (err) {
      next(err);
    }
  });

  app.use(ordersRouter);

  const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
    const log = (req as { log?: pino.Logger }).log;
    if (log) log.error({ err }, 'request failed');
    if (res.headersSent) return next(err);
    const status = (err as { status?: number }).status ?? 500;
    res.status(status).json({ error: (err as Error).message || 'Internal error' });
  };
  app.use(errorHandler);

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3002);
  const server = createApp().listen(port, () => logger.info({ port }, 'orders-service listening'));

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'shutting down');
    server.close(async (err) => {
      if (err) {
        logger.error({ err }, 'shutdown error');
        process.exit(1);
      }
      try {
        await getPool().end();
      } catch (poolErr) {
        logger.error({ err: poolErr }, 'pool close error');
      }
      process.exit(0);
    });
    setTimeout(() => {
      logger.error('forced shutdown after 10s');
      process.exit(1);
    }, 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
