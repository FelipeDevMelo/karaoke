import { NextResponse } from 'next/server';
import { party } from '@/lib/server';

export const dynamic = 'force-dynamic';

/** Nota parcial, consultada só pela TV: fora do estado para não acordar todos os celulares. */
export const GET = () => NextResponse.json(party.live(), { headers: { 'cache-control': 'no-store' } });
