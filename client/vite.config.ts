import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const API_TARGET = process.env.API_TARGET ?? 'http://localhost:3000';

/** In sviluppo `/play/<chiave>` deve servire play.html, come fa il server in produzione. */
function playerRoute(): Plugin {
  return {
    name: 'lookatme-player-route',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url && /^\/play(\/|$|\?)/.test(req.url)) req.url = '/play.html';
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), playerRoute()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: API_TARGET, ws: true },
      '/media': API_TARGET,
      '/thumbs': API_TARGET,
    },
  },
  build: {
    rollupOptions: {
      input: {
        index: path.resolve(import.meta.dirname, 'index.html'),
        play: path.resolve(import.meta.dirname, 'play.html'),
      },
    },
  },
});
