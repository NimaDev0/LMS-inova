
import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'LMS Inova',
    short_name: '',
    description: 'Inova Artificial Intelligence Centers dedicated educational system — students access to courses, sessions, and educational booklets',

    lang: 'fa',
    dir: 'rtl',

    start_url: '/',
    scope: '/',

    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],

    orientation: 'any',

    background_color: '#FFFFFF',
    theme_color: "#f2f3fa",

    categories: ['social', 'utilities'],

    prefer_related_applications: false,

    icons: [
      {
        src: '/pwa-192.png?v=89da8474', sizes: '192x192', type: 'image/png', purpose: 'any',
      },
      {
        src: '/pwa-512.png?v=89da8474', sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      }
    ],
  }
}
