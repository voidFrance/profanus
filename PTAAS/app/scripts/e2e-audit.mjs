import { register } from 'node:module';
register(new URL('../tests/esm-alias-loader.mjs', import.meta.url));
const { verifyChain } = await import('../lib/audit.ts');
const out = await verifyChain(process.argv[2]);
console.log(JSON.stringify(out));
