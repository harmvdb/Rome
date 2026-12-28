#!/usr/bin/env node
// Versleutel of open het trainingsplan. De repository is openbaar, dus het plan staat er alleen versleuteld in.
//
//   node scripts/training.mjs sleutel                       maak een nieuwe sleutel
//   node scripts/training.mjs dicht plan.json <sleutel>     schrijf data/training.enc
//   node scripts/training.mjs open <sleutel> > plan.json    lees data/training.enc
//
// Zet plan.json en de sleutel nooit in de repository.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { subtle } = globalThis.crypto;
const FILE = fileURLToPath(new URL('../data/training.enc', import.meta.url));
const b64 = (b) => Buffer.from(b).toString('base64url');
const load = (k, use) => {
  const raw = Buffer.from(k || '', 'base64url');
  if (raw.length !== 16) throw new Error('De sleutel klopt niet: verwacht 22 tekens.');
  return subtle.importKey('raw', raw, 'AES-GCM', false, [use]);
};

const [cmd, a, b] = process.argv.slice(2);
if (cmd === 'sleutel') {
  console.log(b64(crypto.getRandomValues(new Uint8Array(16))));
} else if (cmd === 'dicht') {
  const plan = JSON.stringify(JSON.parse(readFileSync(a, 'utf8')));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await subtle.encrypt({ name: 'AES-GCM', iv }, await load(b, 'encrypt'), new TextEncoder().encode(plan));
  writeFileSync(FILE, `${b64(iv)}.${b64(data)}`);
} else if (cmd === 'open') {
  const [iv, data] = readFileSync(FILE, 'utf8').trim().split('.').map((x) => Buffer.from(x, 'base64url'));
  const out = await subtle.decrypt({ name: 'AES-GCM', iv }, await load(a, 'decrypt'), data);
  process.stdout.write(new TextDecoder().decode(out));
} else {
  console.error('Gebruik: training.mjs sleutel | dicht <plan.json> <sleutel> | open <sleutel>');
  process.exit(1);
}
