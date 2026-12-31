/**
 * Jest config for unit tests only
 * Does not require server startup (no globalSetup)
 * Run with: npm run test:unit
 */
module.exports = {
    testEnvironment: 'node',
    testMatch: ['**/tests/*.unit.test.js'],
    verbose: true,
    maxWorkers: 1,
    // No globalSetup - these are pure unit tests
    testTimeout: 10000
};
