import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, '')

  return {
    plugins: [react()],

   
    base: '/gnspider2.com/',

    server: {
      host: env.VITE_DEV_HOST ?? '0.0.0.0',

      proxy: {
        '/api': {
          target:
            env.VITE_API_PROXY_TARGET ??
            'http://127.0.0.1:8080',
          changeOrigin: true,
        },
      },
    },

    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
    },
  }
})