import { createApp } from '../server/dist/app.js';

const app = createApp();

export default function handler(req, res) {
  try {
    if (req.url) {
      const parsed = new URL(req.url, 'http://localhost');
      const pathParam = parsed.searchParams.get('__path');
      if (pathParam !== null) {
        parsed.searchParams.delete('__path');
        const qs = parsed.searchParams.toString();
        req.url = `/api/${pathParam}${qs ? `?${qs}` : ''}`;
      } else if (!parsed.pathname.startsWith('/api')) {
        req.url = `/api${parsed.pathname.startsWith('/') ? '' : '/'}${parsed.pathname}${parsed.search}`;
      }
    }
    return app(req, res);
  } catch (err) {
    console.error('Vercel API handler error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err?.message || 'Server initialization failed' }));
  }
}
