import { loadConfig } from '../../src/config';

describe('Orders-service config schema', () => {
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
    expect(cfg.PORT).toBe(3002);
    expect(cfg.MYSQL_DB).toBe('orders_db');
  });

  it('coerces MYSQL_PORT to a number', () => {
    const cfg = loadConfig({ MYSQL_PORT: '3307' });
    expect(cfg.MYSQL_PORT).toBe(3307);
  });

  it('rejects a non-numeric MYSQL_PORT', () => {
    expect(() => loadConfig({ MYSQL_PORT: 'banana' })).toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
