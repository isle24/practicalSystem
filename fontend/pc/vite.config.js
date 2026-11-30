import { defineConfig, loadEnv } from 'vite';
import vue from '@vitejs/plugin-vue';
import { pdfAssetsPlugin } from '../shared/pdfAssetsPlugin';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    base: './',
    plugins: [vue(), pdfAssetsPlugin(process.cwd())],
    resolve: { dedupe: ['qrcode', 'vue', 'markdown-it', 'dompurify', '@lucide/vue', 'pdfjs-dist', 'docx-preview', 'exceljs', 'fflate', 'papaparse'] },
    server: {
      fs: { allow: ['.', '../shared'] },
      proxy: {
        '/api': {
          target: env.VITE_API_PROXY || 'http://127.0.0.1:8787',
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: '../../server/public/pc',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          index: fileURLToPath(new URL('./index.html', import.meta.url)),
          'iam-result': fileURLToPath(new URL('./src/iam-result.js', import.meta.url)),
        },
        output: {
          entryFileNames: chunk => chunk.name === 'iam-result' ? 'iam/result.js' : 'assets/[name]-[hash].js',
          assetFileNames: asset => asset.names?.some(name => name.endsWith('.mjs')) ? 'assets/[name]-[hash].js' : 'assets/[name]-[hash][extname]',
          manualChunks: {
            vue: ['vue'],
            element: ['element-plus'],
            icons: ['@lucide/vue'],
          },
        },
      },
    },
  };
});
