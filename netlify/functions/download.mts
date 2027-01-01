import { openCountStore } from '../lib/count-store';
import { addDownload, DOWNLOAD_FILE, isRealDownload } from '../lib/download-counter';

/** The part of Netlify's function context used here. */
interface FunctionContext {
  deploy?: { context?: string };
}

/**
 * GET /api/download: counts the download, then sends the visitor to the file.
 * A counter problem is logged and never stops the download.
 */
export default async (request: Request, context: FunctionContext): Promise<Response> => {
  if (isRealDownload(request)) {
    try {
      await addDownload(openCountStore(context.deploy?.context));
    } catch (error) {
      console.error('Could not count a download:', error);
    }
  }
  return new Response(null, {
    status: 302,
    headers: { Location: DOWNLOAD_FILE, 'Cache-Control': 'no-store' },
  });
};

export const config = { path: '/api/download' };
