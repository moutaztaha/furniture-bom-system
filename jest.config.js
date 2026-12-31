module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  verbose: true,
  // Keep things deterministic and avoid parallel DB access
  maxWorkers: 1,
  // Start server once for all tests to avoid EADDRINUSE
  globalSetup: '<rootDir>/tests/globalSetup.js',
};