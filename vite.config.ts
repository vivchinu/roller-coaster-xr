import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(() => {
  const useHttps = process.env.VITE_HTTPS === '1';
  const base = process.env.VITE_BASE_PATH || '/';
  return {
    base,
    plugins: useHttps ? [basicSsl()] : [],
    build: {
      target: 'esnext',
      sourcemap: false,
    },
    server: {
      host: true,
      port: 5173,
    },
  };
});
