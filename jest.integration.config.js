/**
 * Integration suite: real PostgreSQL, real repositories, real unit of work.
 *
 * Kept out of `yarn test` (see `testPathIgnorePatterns` in package.json) so the
 * unit suite stays runnable without a database. Runs single-threaded because
 * every spec truncates the shared ledger tables between tests.
 */
module.exports = {
    moduleFileExtensions: ['js', 'json', 'ts'],
    rootDir: 'src',
    moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/$1',
    },
    testRegex: '.*\\.integration\\.spec\\.ts$',
    transform: {
        '^.+\\.(t|j)s$': 'ts-jest',
    },
    testEnvironment: 'node',
    globalSetup: '<rootDir>/test/integration/helpers/global-setup.ts',
    maxWorkers: 1,
    testTimeout: 30_000,
};
