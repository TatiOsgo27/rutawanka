// Verifica que la app compilada (dist/) pese menos de 1.5 MB.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const LIMITE = 1.5 * 1024 * 1024;
const dist = new URL('../dist/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function listar(dir) {
  return readdirSync(dir).flatMap((f) => {
    const ruta = join(dir, f);
    return statSync(ruta).isDirectory() ? listar(ruta) : [[ruta, statSync(ruta).size]];
  });
}

const archivos = listar(dist).sort((a, b) => b[1] - a[1]);
const total = archivos.reduce((s, [, t]) => s + t, 0);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

for (const [ruta, t] of archivos) console.log(`${kb(t).padStart(10)}  ${ruta.slice(dist.length)}`);
console.log(`\nTotal dist/: ${kb(total)} (límite ${kb(LIMITE)})`);

if (total > LIMITE) {
  console.error('✗ La app supera 1.5 MB');
  process.exit(1);
}
console.log('✓ La app pesa menos de 1.5 MB');
