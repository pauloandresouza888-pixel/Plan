/**
 * Confere se todo texto referenciado no código (`ptBR.a.b`) existe de fato em
 * src/i18n/pt-BR.ts. Pega o erro clássico de digitar a chave errada, que em
 * tempo de execução viraria "undefined" na tela do jogador.
 *
 * Roda com: npm run check:i18n
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ptBR } from '../src/i18n/pt-BR';

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

const root = ptBR as unknown as Record<string, unknown>;
let refs = 0;
let missing = 0;
for (const file of walk('src')) {
  if (file.endsWith('pt-BR.ts')) continue;
  const code = readFileSync(file, 'utf8');
  for (const m of code.matchAll(/ptBR\.([a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+)/g)) {
    refs++;
    const parts = m[1].split('.');
    let cursor: unknown = root;
    for (const part of parts) {
      cursor = cursor && typeof cursor === 'object' ? (cursor as Record<string, unknown>)[part] : undefined;
    }
    if (typeof cursor !== 'string') {
      console.log(`FALTA ${m[1]} (${file})`);
      missing++;
    }
  }
}
console.log(`referências: ${refs}; faltando: ${missing}; chaves de topo: ${Object.keys(root).join(', ')}`);
if (missing) process.exitCode = 1;
