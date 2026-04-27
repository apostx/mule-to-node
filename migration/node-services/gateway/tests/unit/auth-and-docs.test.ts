import request from 'supertest';

import { createApp } from '../../src/index';

describe('Auth (JWT)', () => {
  const app = createApp({});

  it('POST /auth/login with valid creds returns a token', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ username: 'admin', password: 'admin' });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.token.split('.')).toHaveLength(3);
  });

  it('POST /auth/login with bad creds returns 401', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ username: 'admin', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  it('GET /admin/whoami without token returns 401', async () => {
    const res = await request(app).get('/admin/whoami');
    expect(res.status).toBe(401);
  });

  it('GET /admin/whoami with malformed token returns 401', async () => {
    const res = await request(app)
      .get('/admin/whoami')
      .set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });

  it('GET /admin/whoami with valid token returns the principal', async () => {
    const login = await request(app)
      .post('/auth/login')
      .send({ username: 'admin', password: 'admin' });
    const token = login.body.token as string;

    const res = await request(app)
      .get('/admin/whoami')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.sub).toBe('admin');
    expect(res.body.user.scope).toBe('admin');
  });
});

describe('Login rate-limiter', () => {
  // Fresh app so the limiter's per-IP counter starts at zero.
  const app = createApp({});

  it('returns 429 after 5 attempts in the same minute', async () => {
    const send = () =>
      request(app).post('/auth/login').send({ username: 'admin', password: 'wrong' });

    // First 5 hit the credential check → 401.
    for (let i = 0; i < 5; i++) {
      const res = await send();
      expect(res.status).toBe(401);
    }
    // 6th hits the limiter.
    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toMatch(/too many/i);
  });
});

describe('OpenAPI docs', () => {
  const app = createApp({});

  it('GET /openapi.yaml returns the spec as YAML', async () => {
    const res = await request(app).get('/openapi.yaml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/yaml/);
    expect(res.text).toContain('openapi:');
    expect(res.text).toContain('Integration Gateway API');
  });

  it('GET /openapi.json returns the spec as JSON', async () => {
    const res = await request(app).get('/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths).toHaveProperty('/customers/{id}/full');
    expect(res.body.paths).toHaveProperty('/admin/whoami');
  });

  it('GET /docs/ serves the Swagger UI HTML', async () => {
    const res = await request(app).get('/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('Swagger UI');
  });
});
