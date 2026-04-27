import { loadConfig } from '../../src/config';

describe('Gateway config schema', () => {
  let exitSpy: jest.SpyInstance;
  let errSpy: jest.SpyInstance;

  beforeEach(() => {
    exitSpy = jest.spyOn(process, 'exit').mockImplementation(((_code?: number) => {
      throw new Error('process.exit called');
    }) as never);
    errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    exitSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('returns sane defaults when env is empty', () => {
    const cfg = loadConfig({});
    expect(cfg.NODE_ENV).toBe('development');
    expect(cfg.PORT).toBe(3000);
    expect(cfg.JWT_TTL).toBe('15m');
  });

  it('coerces PORT and TIMEOUT_MS to numbers', () => {
    const cfg = loadConfig({ PORT: '4000', TIMEOUT_MS: '7500' });
    expect(cfg.PORT).toBe(4000);
    expect(cfg.TIMEOUT_MS).toBe(7500);
  });

  it('rejects an invalid CUSTOMERS_URL', () => {
    expect(() => loadConfig({ CUSTOMERS_URL: 'not-a-url' })).toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('rejects the dev JWT_SECRET in production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('accepts a long enough JWT_SECRET in production', () => {
    const cfg = loadConfig({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-real-secret-of-decent-length-okay',
    });
    expect(cfg.NODE_ENV).toBe('production');
  });
});
