import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone', // servidor autocontido, embarcado no executável
  outputFileTracingRoot: import.meta.dirname,
  images: { unoptimized: true },
  devIndicators: false,
  allowedDevOrigins: ['127.0.0.1'],
};
export default config;
