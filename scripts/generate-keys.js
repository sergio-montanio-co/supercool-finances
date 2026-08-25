#!/usr/bin/env node
const { generateKeyPairSync } = require('node:crypto');
const { mkdirSync, writeFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');

const dir = join(__dirname, '..', 'keys');
const priv = join(dir, 'jwt.private.pem');
const pub = join(dir, 'jwt.public.pem');

if (existsSync(priv) && !process.argv.includes('--force')) {
  console.log('Keys already exist. Pass --force to replace them.');
  process.exit(0);
}

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

mkdirSync(dir, { recursive: true });
writeFileSync(priv, privateKey, { mode: 0o600 });
writeFileSync(pub, publicKey, { mode: 0o644 });

console.log(`Wrote ${priv} and ${pub}`);
