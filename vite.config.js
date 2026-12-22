import { defineConfig, loadEnv } from 'vite';

// Serves /api/director during `npm run dev` with the same handler that Vercel runs.
function directorDevApi() {
  return {
    name: 'director-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/director', async (req, res) => {
        try {
          const mod = await server.ssrLoadModule('/api/director.js');
          await mod.default(req, res);
        } catch (e) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'director_failed' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make the server-only GROQ_API_KEY from .env visible to the local function.
  // It is not VITE_ prefixed, so Vite never puts it in the client bundle.
  const env = loadEnv(mode, process.cwd(), '');
  if (env.GROQ_API_KEY && !process.env.GROQ_API_KEY) process.env.GROQ_API_KEY = env.GROQ_API_KEY;

  return {
    plugins: [directorDevApi()],
  };
});
