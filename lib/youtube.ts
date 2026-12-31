const ID = /^[\w-]{11}$/;

/** Aceita watch, youtu.be, shorts, embed e live. */
export function parseVideoId(input: string): string | null {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const path = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (host === 'youtu.be') id = path[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = path[0] === 'watch' ? url.searchParams.get('v')
      : ['shorts', 'embed', 'live'].includes(path[0] ?? '') ? path[1] : null;
  }
  return id && ID.test(id) ? id : null;
}

export type VideoResult = { videoId: string; title: string; channel: string; thumb: string };

const KARAOKE = /karaok|v[ií]deok|instrumental|playback|sem voz|backing track/i;
const WITH_VOICE = /lyric|letra|legendad|tradu[cç]|official|oficial|clipe|ao vivo|\blive\b|cover|[aá]udio/i;

/** Pelo título dá para saber se o cantor original canta junto, o que atrapalha a nota. */
export function kindOf({ title, channel }: { title: string; channel: string }): 'karaoke' | 'voice' | 'unknown' {
  if (KARAOKE.test(title)) return 'karaoke';
  if (WITH_VOICE.test(title)) return 'voice';
  return KARAOKE.test(channel) ? 'karaoke' : 'unknown';
}

const ORDER = { karaoke: 0, unknown: 1, voice: 2 };

/** Karaokê primeiro; dentro de cada grupo, mantém a relevância do YouTube. */
export const karaokeFirst = (list: VideoResult[]) => [...list].sort((a, b) => ORDER[kindOf(a)] - ORDER[kindOf(b)]);

export const thumbUrl = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
