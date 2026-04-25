module.exports = {
  projects: [
    {
      displayName: 'unit',
      testMatch: ['<rootDir>/*/tests/unit/**/*.test.js'],
      testEnvironment: 'node',
    },
    {
      displayName: 'integration',
      testMatch: ['<rootDir>/*/tests/integration/**/*.test.js'],
      testEnvironment: 'node',
      testTimeout: 60000,
    },
    {
      displayName: 'contract-consumer',
      testMatch: ['<rootDir>/gateway/tests/contract/**/*.test.js'],
      testEnvironment: 'node',
      testTimeout: 30000,
    },
    {
      displayName: 'contract-provider',
      testMatch: ['<rootDir>/orders-service/tests/contract/**/*.test.js'],
      testEnvironment: 'node',
      testTimeout: 60000,
    },
  ],
};
