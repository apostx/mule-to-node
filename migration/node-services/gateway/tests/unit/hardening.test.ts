import { Writable } from 'stream';
import request from 'supertest';
import pino from 'pino';

import { createApp } from '../../src/index';

describe('Helmet security headers', () => {
  const app = createApp({});

  it('GET /health includes typical hardening headers', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toMatch(/DENY|SAMEORIGIN/);
    expect(res.headers['strict-transport-security']).toBeDefined();
    // Helmet removes the default Express fingerprint header.
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('Pino redaction', () => {
  function captureLogger() {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(chunk.toString());
        cb();
      },
    });
    const logger = pino(
      {
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'password',
            'token',
            '*.password',
            '*.token',
          ],
          censor: '[redacted]',
        },
      },
      stream,
    );
    return { logger, lines };
  }

  it('redacts Authorization header in log output', () => {
    const { logger, lines } = captureLogger();
    logger.info({ req: { headers: { authorization: 'Bearer s3cret-jwt-token' } } }, 'incoming');
    const dump = lines.join('');
    expect(dump).not.toContain('s3cret-jwt-token');
    expect(dump).toContain('[redacted]');
  });

  it('redacts a top-level token field', () => {
    const { logger, lines } = captureLogger();
    logger.info({ token: 'super-secret' }, 'minted');
    const dump = lines.join('');
    expect(dump).not.toContain('super-secret');
    expect(dump).toContain('[redacted]');
  });

  it('redacts a nested password field', () => {
    const { logger, lines } = captureLogger();
    logger.info({ user: { name: 'alice', password: 'hunter2' } }, 'login attempt');
    const dump = lines.join('');
    expect(dump).not.toContain('hunter2');
    expect(dump).toContain('[redacted]');
  });
});
