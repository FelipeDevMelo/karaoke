import type { NextConfig } from 'next';
import { version } from './package.json';

const config: NextConfig = {
  output: 'standalone', // servidor autocontido, embarcado no executável
  outputFileTracingRoot: import.meta.dirname,
  env: { VERSAO: version },
  images: { unoptimized: true },
  devIndicators: false,
  allowedDevOrigins: ['127.0.0.1'],
};
export default config;
