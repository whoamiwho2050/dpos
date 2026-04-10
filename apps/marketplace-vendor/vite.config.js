import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { ports, services } = require('@tkawa/config');

export default defineConfig({
  plugins: [react()],
  server: { port: ports.MARKETPLACE_VENDOR, strictPort: true },
  define: {
    'import.meta.env.VITE_API_URL': JSON.stringify(services.marketplaceApi.baseUrl),
  },
});
