// Baixa o cloudflared oficial, em versão fixa e com hash conferido, para embarcar no executável.
import { createHash } from 'node:crypto';
import { chmod, readFile, writeFile } from 'node:fs/promises';

const VERSION = '2026.12.2';
const BUILDS = {
  win32: {
    file: 'build/cloudflared.exe',
    asset: 'cloudflared-windows-amd64.exe',
    sha256: '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264',
  },
  linux: {
    file: 'build/cloudflared',
    asset: 'cloudflared-linux-amd64',
    sha256: '758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2',
  },
};

const platform = process.argv[2] ?? process.platform;
const build = BUILDS[platform];
if (!build) throw new Error(`Sem cloudflared configurado para ${platform}.`);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const current = await readFile(build.file).catch(() => null);
if (current && sha256(current) === build.sha256) process.exit(0);

const url = `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}/${build.asset}`;
const res = await fetch(url);
if (!res.ok) throw new Error(`Falha ao baixar ${url}: ${res.status}`);
const data = Buffer.from(await res.arrayBuffer());
if (sha256(data) !== build.sha256) throw new Error('O hash do cloudflared não confere. Download descartado.');
await writeFile(build.file, data);
await chmod(build.file, 0o755);
console.log(`cloudflared ${VERSION} pronto em ${build.file}`);
