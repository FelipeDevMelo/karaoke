import type { Metadata, Viewport } from 'next';
import '@fontsource/lilita-one';
import '@fontsource-variable/lexend';
import './globals.css';

export const metadata: Metadata = {
  title: 'Karaokê',
  description: 'Karaokê de festa: a TV toca, o celular escolhe, escuta e vota.',
  robots: { index: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#1f35c7',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
