import { openCountStore } from '../lib/count-store';
import { readCount } from '../lib/download-counter';

/** The part of Netlify's function context used here. */
interface FunctionContext {
  deploy?: { context?: string };
}

/** GET /api/download-count: the number of downloads so far, as `{ "count": 12 }`. */
export default async (_request: Request, context: FunctionContext): Promise<Response> => {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    return Response.json({ count: await readCount(openCountStore(context.deploy?.context)) }, { headers });
  } catch (error) {
    console.error('Could not read the download count:', error);
    return Response.json({ error: 'The download count is not available right now' }, { status: 503, headers });
  }
};

export const config = { path: '/api/download-count' };
