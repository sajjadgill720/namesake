// Zero-dependency static server. `npm start` serves the project. Other scripts can
// import `serve` and answer some requests themselves with `onRequest`.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg',
};

export function serve({ port = 5173, onRequest = null } = {}) {
  const server = http.createServer(async (req, res) => {
    try {
      if (onRequest && (await onRequest(req, res))) return;
      const url = new URL(req.url, 'http://localhost');
      const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
      const inside = file.startsWith(ROOT + path.sep);
      const info = inside ? await stat(file).catch(() => null) : null;
      if (!info?.isFile()) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
        'Content-Length': info.size, 'Cache-Control': 'no-store',
      });
      createReadStream(file).pipe(res);
    } catch (err) {
      if (!res.headersSent) res.writeHead(500);
      res.end(String(err.message));
    }
  });
  // Only this computer can reach it.
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.env.PORT) || 5173;
  serve({ port }).then(
    () => console.log(`\n  pookie eyes are awake at  http://localhost:${port}\n  press Ctrl+C to let them sleep\n`),
    (err) => {
      console.error(err.code === 'EADDRINUSE'
        ? `Port ${port} is already in use. Pick another one:  $env:PORT=5180; npm start` : err.message);
      process.exit(1);
    });
}
