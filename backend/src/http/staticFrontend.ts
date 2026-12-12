import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import express, { type RequestHandler, type Router } from 'express';

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/** Throws unless `staticDir` holds a built frontend (an index.html). */
export function assertStaticDir(staticDir: string): { root: string; indexFile: string } {
  const root = resolve(staticDir);
  const indexFile = join(root, 'index.html');
  if (!existsSync(indexFile)) {
    throw new Error(`STATIC_DIR must contain index.html (looked for ${indexFile}). Run "npm run build" in frontend/ first.`);
  }
  return { root, indexFile };
}

/**
 * Serves the built single-page app (frontend/dist) from the API's own origin.
 *
 * - Files under /assets have content hashes in their names, so they are cached for a year.
 * - Every other GET/HEAD that is not under /api gets index.html (never cached), so
 *   client-side routes such as /bookings work on reload.
 * - /api paths are never answered here: unknown API routes still get the JSON 404.
 */
export function staticFrontend(staticDir: string): Router {
  const { root, indexFile } = assertStaticDir(staticDir);
  const router = express.Router();

  router.use(
    express.static(root, {
      index: false,
      setHeaders(res, filePath) {
        const isHashedAsset = filePath.startsWith(join(root, 'assets'));
        res.setHeader('Cache-Control', isHashedAsset ? `public, max-age=${ONE_YEAR_SECONDS}, immutable` : 'no-cache');
      },
    }),
  );

  const spaFallback: RequestHandler = (req, res, next) => {
    const isPageRequest = req.method === 'GET' || req.method === 'HEAD';
    if (!isPageRequest || req.path === '/api' || req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  };
  router.use(spaFallback);

  return router;
}
