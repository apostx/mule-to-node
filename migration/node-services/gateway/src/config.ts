import { z } from 'zod';

const DEV_JWT_SECRET = 'dev-secret-do-not-use-in-prod';

const Schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    CUSTOMERS_URL: z.string().url().default('http://localhost:8091'),
    ORDERS_URL: z.string().url().default('http://localhost:3002'),
    MULE_LEARNING_URL: z.string().url().default('http://localhost:8081'),
    TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
    JWT_SECRET: z.string().min(16).default(DEV_JWT_SECRET),
    JWT_TTL: z.string().default('15m'),
    LOG_LEVEL: z.string().default('info'),
    DEMO_USER: z.string().default('admin'),
    DEMO_PASS: z.string().default('admin'),
  })
  .refine((c) => !(c.NODE_ENV === 'production' && c.JWT_SECRET === DEV_JWT_SECRET), {
    message: 'JWT_SECRET must be set to a non-default value in production',
    path: ['JWT_SECRET'],
  });

export type Config = z.infer<typeof Schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = Schema.safeParse(env);
  if (!result.success) {
    const issues = result.error.errors
      .map((e) => `  - ${e.path.join('.')}: ${e.message}`)
      .join('\n');
    console.error(`Invalid environment configuration:\n${issues}`);
    process.exit(1);
  }
  return result.data;
}

// Lazy default export so importing the module doesn't crash at test time
// when env isn't pre-populated. Real callers do `loadConfig()` once at
// startup; tests can call `loadConfig({ ... })` with a custom env.
export const config = loadConfig();
