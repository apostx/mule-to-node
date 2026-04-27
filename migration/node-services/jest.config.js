/** @type {import('jest').Config} */
module.exports = {
  projects: [
    {
      displayName: 'unit',
      preset: 'ts-jest',
      testMatch: ['<rootDir>/*/tests/unit/**/*.test.ts'],
      testEnvironment: 'node',
    },
    {
      displayName: 'integration',
      preset: 'ts-jest',
      testMatch: ['<rootDir>/*/tests/integration/**/*.test.ts'],
      testEnvironment: 'node',
      testTimeout: 60000,
    },
    {
      displayName: 'contract-consumer',
      preset: 'ts-jest',
      testMatch: ['<rootDir>/gateway/tests/contract/**/*.test.ts'],
      testEnvironment: 'node',
      testTimeout: 30000,
    },
    {
      displayName: 'contract-provider',
      preset: 'ts-jest',
      testMatch: ['<rootDir>/orders-service/tests/contract/**/*.test.ts'],
      testEnvironment: 'node',
      testTimeout: 60000,
    },
  ],
};
