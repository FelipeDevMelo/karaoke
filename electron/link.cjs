const { Resolver } = require('node:dns').promises;

const ZONE = 'trycloudflare.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Pergunta direto aos servidores da Cloudflare. Consultar o DNS do PC cedo demais faria o
 * roteador guardar o "não existe" e bloquear o link para todos os celulares do Wi-Fi.
 */
async function existsAtSource(host) {
  const finder = new Resolver({ timeout: 3000, tries: 1 });
  const names = await finder.resolveNs(ZONE);
  const source = new Resolver({ timeout: 3000, tries: 1 });
  source.setServers((await Promise.all(names.slice(0, 2).map((n) => finder.resolve4(n)))).flat());
  return (await source.resolve4(host)).length > 0;
}

const responds = async (url) => (await fetch(`${url}/api/live`, { signal: AbortSignal.timeout(5000) })).ok;

/**
 * Espera o link funcionar de verdade. Devolve false se passar do limite: o DNS desta rede
 * pode bloquear o endereço e, mesmo assim, ele abrir no 4G.
 * @param {string} url
 * @param {{ cancelled?: () => boolean, exists?: (host: string) => Promise<boolean>, open?: (url: string) => Promise<boolean>, pause?: number, limit?: number }} [options]
 */
async function waitForLink(url, { cancelled = () => false, exists = existsAtSource, open = responds, pause = 2000, limit = 60_000 } = {}) {
  const host = new URL(url).hostname;
  const deadline = Date.now() + limit;
  let published = false;
  while (!cancelled() && Date.now() < deadline) {
    published ||= await exists(host).catch(() => false);
    if (published && (await open(url).catch(() => false))) return true;
    await sleep(pause);
  }
  return false;
}

module.exports = { waitForLink };
