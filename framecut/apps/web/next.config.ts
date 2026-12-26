import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Lo justo para grabar, y solo desde esta página: nada que se incruste en ella lo hereda.
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(self), display-capture=(self), geolocation=()',
  },
  // La política completa, con nonce para scripts, corresponde a la Fase 10.
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  transpilePackages: ['@framecut/core', '@framecut/cloud'],
  // Comprueba los archivos subidos. Empaquetado, cada ruta llevaría su propia copia.
  serverExternalPackages: ['mediabunny'],
  turbopack: {
    resolveAlias: {
      // El codificador de sonido solo se usa en el navegador, y al servidor le sumaría 1,5 MB: el plan
      // gratuito de Cloudflare admite 3 MB comprimidos en total.
      '@mediabunny/aac-encoder': {
        browser: '@mediabunny/aac-encoder',
        default: './src/server/browser-only.ts',
      },
      // Los subtítulos automáticos solo usan el procesador. El motor con WebGPU pesa el doble.
      'onnxruntime-web/webgpu': 'onnxruntime-web/wasm',
    },
  },
  experimental: {
    // Al fundir módulos, Turbopack repite los de mediabunny en varios trozos. Sus clases quedan
    // duplicadas, sus `instanceof` fallan y ningún vídeo se puede leer.
    turbopackScopeHoisting: false,
  },
  headers: () => Promise.resolve([{ source: '/:path*', headers: securityHeaders }]),
};

export default nextConfig;
