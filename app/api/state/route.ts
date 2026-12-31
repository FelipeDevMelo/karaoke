import { NextResponse } from 'next/server';
import { party, tokenOf } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Long polling: o túnel grátis da Cloudflare não repassa SSE. */
export async function GET(request: Request) {
  const token = tokenOf(request);
  party.touch(token);
  await party.wait(Number(new URL(request.url).searchParams.get('v')), 20_000);
  return NextResponse.json(party.snapshot(token), { headers: { 'cache-control': 'no-store' } });
}
