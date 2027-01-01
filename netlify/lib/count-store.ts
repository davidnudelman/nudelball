import { getStore } from '@netlify/blobs';
import type { CountStore } from './download-counter';

/**
 * Opens the store that holds the download count.
 *
 * Every deploy of the site shares its stores, so previews get one of their own.
 * Otherwise, testing a pull request would add to the public number.
 *
 * @param deployContext Netlify's name for the deploy, such as "production"
 */
export function openCountStore(deployContext: string | undefined): CountStore {
  const name = deployContext === 'production' ? 'downloads' : 'downloads-preview';
  return getStore({ name, consistency: 'strong' }) as unknown as CountStore;
}
