import type { MetadataRoute } from 'next';

// Makes Lantak installable: "Tambahkan ke layar utama" opens it full screen, without the browser bar.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Lantak · Admin jasa titip logam mulia',
    short_name: 'Lantak',
    description: 'Pesanan, kas, margin, dan pajak jasa titip logam mulia.',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    lang: 'id',
    background_color: '#E7E7E4',
    theme_color: '#E7E7E4',
    icons: [
      { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Pesanan baru', url: '/pesanan/baru', icons: [{ src: '/pwa/icon-192.png', sizes: '192x192' }] },
      { name: 'Buku Kas', url: '/kas', icons: [{ src: '/pwa/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
