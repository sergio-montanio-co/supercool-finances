/**
 * End-to-end suite: the real HTTP surface, driven over supertest against the
 * assembled application and a real PostgreSQL database.
 *
 * Kept out of `yarn test` by its filename convention (`.e2e-spec.ts` does not
 * match the unit suite's `.spec.ts` regex), so the unit suite stays runnable
 * without a database. Runs single-threaded because every spec truncates the
 * shared ledger tables between tests.
 */
module.exports = {
    moduleFileExtensions: ['js', 'json', 'ts'],
    rootDir: 'src',
    moduleNameMapper: {
        '^@/(.*)$': '<rootDir>/$1',
    },
    testRegex: '.*\\.e2e-spec\\.ts$',
    transform: {
        '^.+\\.(t|j)s$': 'ts-jest',
    },
    testEnvironment: 'node',
    // Shared with the integration suite on purpose: both need the same test
    // database recreated from migrations/, and one bootstrap is one place to
    // keep correct.
    globalSetup: '<rootDir>/test/integration/helpers/global-setup.ts',
    maxWorkers: 1,
    testTimeout: 30_000,
};
