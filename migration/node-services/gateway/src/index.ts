import express, { Request, Response, NextFunction, RequestHandler, ErrorRequestHandler } from 'express';
import path from 'path';
import fs from 'fs';
import axios from 'axios';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { v4 as uuid } from 'uuid';
import client from 'prom-client';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { login, requireJwt, AuthedRequest } from './auth';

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

const upstreamRequests = new client.Counter({
  name: 'gateway_upstream_requests_total',
  help: 'Outbound calls from the gateway to upstream services',
  labelNames: ['target', 'status'],
  registers: [register],
});

interface CreateAppOptions {
  customersUrl?: string;
  ordersUrl?: string;
  muleLearningUrl?: string;
  timeoutMs?: number;
}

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

function withRequestId(req: Request) {
  const id = (req as { id?: string }).id;
  return id ? { 'x-request-id': id } : undefined;
}

export function createApp(opts: CreateAppOptions = {}) {
  const customersUrl =
    opts.customersUrl || process.env.CUSTOMERS_URL || 'http://localhost:8091';
  const ordersUrl =
    opts.ordersUrl || process.env.ORDERS_URL || 'http://localhost:3002';
  const muleLearningUrl =
    opts.muleLearningUrl || process.env.MULE_LEARNING_URL || 'http://localhost:8081';
  const timeoutMs = Number(opts.timeoutMs || process.env.TIMEOUT_MS || 5000);

  const http = axios.create({ timeout: timeoutMs });

  const app = express();

  app.use(requestIdMiddleware);
  // CSP disabled because Swagger UI at /docs uses inline styles/scripts.
  // Other helmet defaults (HSTS, XCTO, X-Frame-Options, etc.) stay on.
  app.use(helmet({ contentSecurityPolicy: false }));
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

  // --- API documentation ---
  const openapiPath = path.resolve(__dirname, '..', 'openapi.yaml');
  const openapiText = fs.readFileSync(openapiPath, 'utf8');
  const openapiSpec = YAML.parse(openapiText) as Record<string, unknown>;
  app.get('/openapi.yaml', (_req, res) => {
    res.type('application/yaml').send(openapiText);
  });
  app.get('/openapi.json', (_req, res) => {
    res.json(openapiSpec);
  });
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));

  // --- Auth (demo) ---
  // Brute-force protection on the credential check endpoint only — the rest
  // of the API stays open so the tester UI can fire requests freely.
  const loginLimiter = rateLimit({
    windowMs: 60_000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'too many login attempts; try again in a minute' },
  });

  app.post('/auth/login', loginLimiter, (req, res) => {
    const { username, password } = (req.body || {}) as { username?: string; password?: string };
    if (!username || !password) {
      return res.status(400).json({ error: 'username and password required' });
    }
    const token = login(username, password);
    if (!token) return res.status(401).json({ error: 'invalid credentials' });
    res.json({ token, expiresIn: process.env.JWT_TTL || '15m' });
  });

  app.get('/admin/whoami', requireJwt, (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  async function fetchFull(id: string, req: Request) {
    const headers = withRequestId(req);
    const [customer, orders] = await Promise.all([
      http
        .get(`${customersUrl}/customers/${encodeURIComponent(id)}`, { headers })
        .then((r) => {
          upstreamRequests.inc({ target: 'customers', status: String(r.status) });
          return r.data;
        })
        .catch((err) => {
          const status = err.response?.status;
          upstreamRequests.inc({ target: 'customers', status: String(status ?? 'error') });
          if (status === 404) return null;
          throw err;
        }),
      http
        .get(`${ordersUrl}/orders`, { params: { customerId: id }, headers })
        .then((r) => {
          upstreamRequests.inc({ target: 'orders', status: String(r.status) });
          return r.data;
        })
        .catch((err) => {
          upstreamRequests.inc({ target: 'orders', status: String(err.response?.status ?? 'error') });
          throw err;
        }),
    ]);
    return { customer, orders };
  }

  const fullHandler: RequestHandler = async (req, res, next) => {
    try {
      const { customer, orders } = await fetchFull(req.params.id, req);
      if (customer == null) {
        return res.status(404).json({ error: 'Customer not found', id: req.params.id });
      }
      res.json({ customer, orders });
    } catch (err) {
      next(err);
    }
  };

  app.get('/customers/:id/full', fullHandler);
  app.get('/api/full/:id', fullHandler);

  const proxyTargets: Record<string, string> = {
    'mule-learning': muleLearningUrl,
    'migration-mule': customersUrl,
    'orders-svc': ordersUrl,
  };

  async function proxy(target: string, req: Request, res: Response, next: NextFunction) {
    try {
      const base = proxyTargets[target];
      if (!base) return res.status(404).json({ error: 'unknown proxy target', target });
      const suffix = req.originalUrl.replace(new RegExp(`^/api/${target}`), '') || '/';
      const upstream = await http({
        method: req.method,
        url: `${base}${suffix}`,
        data: req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body,
        headers: withRequestId(req),
        validateStatus: () => true,
      });
      upstreamRequests.inc({ target, status: String(upstream.status) });
      const ct = upstream.headers['content-type'];
      const contentType = (Array.isArray(ct) ? ct[0] : ct) || 'application/json';
      res.status(upstream.status).set('content-type', String(contentType)).send(upstream.data);
    } catch (err) {
      upstreamRequests.inc({ target, status: 'error' });
      next(err);
    }
  }

  app.all('/api/mule-learning/*', (req, res, next) => proxy('mule-learning', req, res, next));
  app.all('/api/migration-mule/*', (req, res, next) => proxy('migration-mule', req, res, next));
  app.all('/api/orders-svc/*', (req, res, next) => proxy('orders-svc', req, res, next));

  app.use(express.static(path.join(__dirname, '..', 'public')));

  const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
    const log = (req as { log?: pino.Logger }).log;
    if (log) log.error({ err: { message: (err as Error).message } }, 'gateway request failed');
    res.status(502).json({
      error: 'upstream failure',
      detail: (err as Error).message,
    });
  };
  app.use(errorHandler);

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createApp().listen(port, () => logger.info({ port }, 'gateway listening'));

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'shutting down');
    server.close((err) => {
      if (err) {
        logger.error({ err }, 'shutdown error');
        process.exit(1);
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
