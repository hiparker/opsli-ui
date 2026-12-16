import { buildConfig, isolateEdition } from '../workspace.vite.mts'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), isolateEdition('arco')],
    base: './',
    publicDir: '../packages/business/src/public',
    define: { 'import.meta.env.VITE_EDITION': JSON.stringify('arco') },
    build: buildConfig('arco'),
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/opsli-boot': { target: env.OPSLI_BACKEND || 'http://127.0.0.1:7000', changeOrigin: true },
      },
    },
    resolve: { dedupe: ['react', 'react-dom'] },
  }
})
