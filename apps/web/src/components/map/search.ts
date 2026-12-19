import { api } from '@/api/client';
import { type Place, ProviderRefusal, searchPhoton } from './geocode';

// A normal response (even zero matches) or a rate limit must not cause
// a second query. Only a transport failure gets a bounded second attempt.
export async function findHouses(address: string, signal: AbortSignal) {
  try {
    return await searchPhoton(address, signal);
  } catch (error) {
    if (signal.aborted || error instanceof ProviderRefusal || import.meta.env.MODE !== 'sites')
      throw error;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 7500);
    try {
      return await api<Place[]>('/admin/site/map/search', {
        method: 'POST',
        body: { address },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }
}
