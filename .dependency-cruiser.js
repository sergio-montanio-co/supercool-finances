/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-must-stay-pure',
      severity: 'error',
      comment:
        'A module\'s domain layer must not depend on frameworks, persistence, validation ' +
        'libraries, or on the application/infrastructure layers. Keep it pure TypeScript.',
      from: {
        path: '^src/modules/[^/]+/domain/',
      },
      to: {
        path: [
          // Framework / persistence / validation packages, resolved into node_modules...
          '(^|/)node_modules/(@nestjs/|(typeorm|pg|class-validator)($|/))',
          // ...or referenced by bare specifier when they are not installed
          // (dependency-cruiser leaves those unresolved, so match the raw specifier too).
          '^(@nestjs/|(typeorm|pg|class-validator)$)',
          // Outer layers of any module.
          '/infrastructure/',
          '/application/',
        ],
      },
    },
    {
      name: 'controllers-only-call-application',
      severity: 'error',
      comment:
        'HTTP controllers are a delivery mechanism: they may only reach into the application ' +
        'layer (/application/commands/ and /application/queries/) plus their own dtos and ' +
        'presenters. Reaching straight into domain services/entities or into persistence ' +
        'bypasses the use cases and leaks the model into the transport layer.',
      from: {
        path: '^src/modules/[^/]+/infrastructure/http/',
      },
      to: {
        path: ['/domain/(services|entities)/', '/infrastructure/persistence/'],
      },
    },
    {
      name: 'no-persistence-shapes-in-domain',
      severity: 'error',
      comment:
        'Row types and mappers describe the database schema (snake_case columns, driver ' +
        'string types). They belong to the persistence adapter. A domain that imports them ' +
        'knows what the tables look like, which is exactly what the hexagonal boundary exists ' +
        'to prevent.',
      from: {
        path: '^src/modules/[^/]+/domain/',
      },
      to: {
        path: '/mappers/',
      },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Circular dependencies make modules impossible to reason about in isolation.',
      from: {},
      to: {
        circular: true,
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['main', 'types'],
      extensions: ['.js', '.jsx', '.ts', '.tsx', '.d.ts'],
    },
    reporterOptions: {
      text: {
        highlightFocused: true,
      },
    },
  },
};
