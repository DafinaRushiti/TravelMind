module.exports = {
  ...require('./jest.config.cjs'),
  testMatch: ['**/src/db-tests/*.test.ts'],
  testPathIgnorePatterns: [],
  testTimeout: 30000,
}
