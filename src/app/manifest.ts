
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
        src: '/icon.png?v=d11e85d6',
        type: 'image/png',
        purpose: 'any',
      }
    ],
  }
}
