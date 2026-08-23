const fs = require('node:fs');
const path = require('node:path');

const name = process.argv.slice(2).join(' ').trim();

if (!name) {
  console.error('Usage: yarn createAdr <name>');
  console.error('Example: yarn createAdr "use-hexagonal-architecture"');
  process.exit(1);
}

const now = new Date();

const timestamp = [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, '0'),
  String(now.getDate()).padStart(2, '0'),
  '-',
  String(now.getHours()).padStart(2, '0'),
  String(now.getMinutes()).padStart(2, '0'),
  String(now.getSeconds()).padStart(2, '0'),
].join('');

const slug = name
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const adrDirectory = path.join(process.cwd(), 'docs', 'adr');

fs.mkdirSync(adrDirectory, { recursive: true });

const filePath = path.join(
  adrDirectory,
  `${timestamp}-${slug}.md`,
);

const title = name
  .replace(/[-_]+/g, ' ')
  .replace(/\b\w/g, (char) => char.toUpperCase());

const content = `# ${title}

## Status

Proposed

## Context

Describe the context and problem that led to this decision.

## Decision

Describe the architectural decision.

## Rationale

Describe why this decision was made and the reasoning behind it.

## Consequences

### Positive

- List the positive consequences of this decision.

### Negative

- List the negative consequences of this decision.
`;

fs.writeFileSync(filePath, content);

console.log(`Created ADR: ${path.relative(process.cwd(), filePath)}`);