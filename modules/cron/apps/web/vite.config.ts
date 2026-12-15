import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import tsconfigPaths from 'vite-tsconfig-paths'

import { tanstackRouter } from '@tanstack/router-plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const config = defineConfig({
  plugins: [
    devtools(),
    tsconfigPaths({ projects: ['./tsconfig.json'] }),
    tailwindcss(),
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    viteReact(),
  ],
  server: {
    // Same host as RAWTOH_REDIRECT_URI, so the session cookie lands on the page's origin
    host: '127.0.0.1',
    port: 10801,
    proxy: {
      '/api': { target: 'http://localhost:10800' },
      '/callback': 'http://localhost:10800',
    },
  },
})

export default config
