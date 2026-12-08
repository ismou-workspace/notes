import { ismouFavicon } from '@ismou-workspace/ui/vite';
import { phosphorIcons } from '@ismou-workspace/ui/vite/phosphor-icons';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** The notes API in development; in production it serves this client itself. */
const NOTES_API_URL = 'http://localhost:4800';

export default defineConfig({
  // Relative asset addresses: the server names the app's base path in `<base>`.
  base: './',
  plugins: [react(), tailwindcss(), ismouFavicon('notes'), phosphorIcons()],
  server: {
    port: 5181,
    strictPort: true,
    proxy: {
      // Live editing is a WebSocket under `/api`.
      '/api': { target: NOTES_API_URL, ws: true },
      '/.well-known': NOTES_API_URL,
    },
  },
});
