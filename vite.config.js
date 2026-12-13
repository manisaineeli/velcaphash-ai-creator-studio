import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

// Vite root is ./client. `base` is configurable for GitHub Pages or other
// sub-path deployments (for example "/velcaphash-ai-creator-studio/").
export default defineConfig(({ mode }) => {
  // Load VITE_* values from the repository root `.env` as well as the process
  // environment. `.env.example` documents the root-level setup.
  const env = loadEnv(mode, projectRoot, '');
  return {
    root: path.join(projectRoot, 'client'),
    envDir: projectRoot,
    base: env.VITE_BASE_PATH || '/',
    plugins: [react()],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      sourcemap: false,
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: env.VITE_DEV_API_URL || 'http://localhost:8787',
          changeOrigin: true,
        },
      },
    },
    preview: { port: 4173 },
  };
});
