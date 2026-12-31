import { NextResponse } from 'next/server';
import { isHost, party, tokenOf } from '@/lib/server';
import { PartyError } from '@/lib/party';
import type { Action } from '@/lib/types';

export async function POST(request: Request) {
  // Exigir JSON impede que outro site aberto no PC mande comandos (o navegador barra no preflight).
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 415 });
  }
  const action = (await request.json().catch(() => null)) as Action | null;
  if (!action || typeof action.type !== 'string') {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 });
  }
  const token = tokenOf(request);
  party.touch(token);
  try {
    return NextResponse.json(party.act(action, token, isHost(request)));
  } catch (cause) {
    if (cause instanceof PartyError) return NextResponse.json({ error: cause.message }, { status: 422 });
    throw cause;
  }
}
