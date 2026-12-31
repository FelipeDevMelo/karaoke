import { NextResponse } from 'next/server';
import { party } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Vozes e reações do momento, consultadas só pela TV. */
export function GET(request: Request) {
  const since = Number(new URL(request.url).searchParams.get('since')) || 0;
  return NextResponse.json(party.live(since), { headers: { 'cache-control': 'no-store' } });
}
