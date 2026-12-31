import { headers } from 'next/headers';
import { Phone } from '@/components/Phone';
import { Tv } from '@/components/Tv';

/** Mesmo endereço para todos: o PC da festa vê a TV; quem chega pelo túnel vê o celular. */
export default async function Page() {
  const h = await headers();
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h.get('host') ?? '') && !h.has('cf-connecting-ip');
  return local ? <Tv /> : <Phone />;
}
