import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// /demo (no trailing slash) -> demo/index.html, matching what the FastAPI static mount serves
const pageRewrite = (): Plugin => ({
  name: 'page-rewrite',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && /^\/demo(\?.*)?(#.*)?$/.test(req.url)) req.url = '/demo/index.html' + req.url.slice(5);
      next();
    });
  },
});

export default defineConfig({
  plugins: [pageRewrite()],
  resolve: { alias: { '@': here('./src') } },
  server: { port: 5173, proxy: { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 8000}` } },
  build: {
    rollupOptions: { input: { main: here('./index.html'), demo: here('./demo/index.html') } },
  },
});
