import { NextResponse } from 'next/server';
import { isHost, saveYoutubeKey, youtubeKey } from '@/lib/server';
import { karaokeFirst, thumbUrl, type VideoResult } from '@/lib/youtube';

// Cada busca custa caro na cota diária do YouTube (cerca de 100 buscas/dia no plano gratuito),
// então o mesmo termo só vai à API uma vez por dia.
const TTL = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { at: number; results: VideoResult[] }>();

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get('id');
  try {
    return id ? await lookup(id) : await search(params.get('q') ?? '');
  } catch (cause) {
    console.error('youtube', cause);
    return fail(502, 'Não consegui falar com o YouTube. Confira a internet.');
  }
}

/** Salva a chave digitada na TV, só depois de confirmar que ela funciona. */
export async function POST(request: Request) {
  if (!isHost(request) || !request.headers.get('content-type')?.startsWith('application/json')) {
    return fail(403, 'Só a TV pode fazer isso.');
  }
  const key = String((await request.json().catch(() => null))?.key ?? '').trim();
  if (!/^[\w-]{20,80}$/.test(key)) return fail(400, 'Isso não parece uma chave do Google.');
  try {
    // videos.list custa 1 unidade de cota; search.list custaria 100.
    const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1&key=${key}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return fail(422, 'O Google recusou essa chave. Confira se a YouTube Data API v3 está ativada.');
  } catch {
    return fail(502, 'Não consegui falar com o Google. Confira a internet.');
  }
  saveYoutubeKey(key);
  return NextResponse.json({ ok: true });
}

/** Título de um vídeo colado. O oEmbed não usa chave nem cota e recusa vídeo com incorporação bloqueada. */
async function lookup(id: string) {
  if (!/^[\w-]{11}$/.test(id)) return fail(400, 'Link do YouTube inválido.');
  const target = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${target}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 401 || res.status === 403) {
    return fail(422, 'O dono deste vídeo não deixa tocar fora do YouTube. Tente outra versão.');
  }
  if (!res.ok) return fail(404, 'Vídeo não encontrado.');
  const data = await res.json();
  const result: VideoResult = { videoId: id, title: data.title, channel: data.author_name, thumb: thumbUrl(id) };
  return NextResponse.json({ results: [result] });
}

async function search(raw: string) {
  const q = raw.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 100);
  if (q.length < 2) return fail(400, 'Digite pelo menos 2 letras.');
  const key = youtubeKey();
  if (!key) return fail(503, 'no-key');

  const cached = cache.get(q);
  if (cached && Date.now() - cached.at < TTL) return NextResponse.json({ results: cached.results });

  const query = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: '12',
    regionCode: 'BR',
    relevanceLanguage: 'pt',
    fields: 'items(id/videoId,snippet(title,channelTitle))',
    q: /karaok/.test(q) ? q : `${q} karaokê`,
    key,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${query}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    const reason = (await res.json().catch(() => null))?.error?.errors?.[0]?.reason;
    console.error('youtube search', res.status, reason);
    return /quota|rateLimit/i.test(reason ?? '')
      ? fail(429, 'A cota de buscas de hoje acabou. Cole o link do vídeo que funciona igual.')
      : fail(502, 'O YouTube recusou a busca. Confira a chave nas configurações da TV.');
  }
  const data: { items?: { id: { videoId: string }; snippet: { title: string; channelTitle: string } }[] } =
    await res.json();
  const results = karaokeFirst((data.items ?? []).map(({ id, snippet }) => ({
    videoId: id.videoId,
    title: unescapeHtml(snippet.title),
    channel: unescapeHtml(snippet.channelTitle),
    thumb: thumbUrl(id.videoId),
  })));

  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(q, { at: Date.now(), results });
  return NextResponse.json({ results });
}

// A Data API devolve títulos com entidades HTML (&amp;, &#39;).
const ENTITIES: Record<string, string> = { '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const unescapeHtml = (s: string) => s.replace(/&(quot|#39|lt|gt|amp);/g, (m) => ENTITIES[m]!);
