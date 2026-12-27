import type { IncomingMessage, ServerResponse } from 'node:http';
import { createMarketApp, normalizeVercelApiUrl } from '../server/marketApp.js';

const app = createMarketApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const origHeader =
    typeof req.headers['x-vercel-original-url'] === 'string'
      ? req.headers['x-vercel-original-url']
      : undefined;
  req.url = normalizeVercelApiUrl(req.url || '/', origHeader);
  return app(req, res);
}
