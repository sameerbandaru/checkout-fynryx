import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  devIndicators: false,
  // Include the synthetic sample artifacts in the serverless bundle for the demo endpoint.
  outputFileTracingIncludes: {
    '/api/demo/sample': ['./fixtures/sample/**/*', './fixtures/cached-results/**/*'],
    '/api/operator/**': ['./fixtures/sample/**/*'],
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
