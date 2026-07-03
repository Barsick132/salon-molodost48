import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

vi.mock('../../api/client.js', () => ({
  api: vi.fn(),
  ApiError: class MockApiError extends Error {
    status: number;
    code: string;
    details?: unknown;
    constructor(status: number, code: string, message: string, details?: unknown) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));

import { api } from '../../api/client.js';
import { useBlocksStore } from '../../stores/blocks.js';

const mockedApi = vi.mocked(api);

describe('web/stores/blocks — useBlocksStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('starts empty and not loading', () => {
    const store = useBlocksStore();
    expect(store.blocks).toEqual([]);
    expect(store.loading).toBe(false);
    expect(store.error).toBeNull();
  });

  it('fetchPublic hits /blocks and stores the blocks', async () => {
    mockedApi.mockResolvedValueOnce({
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: { heading: 'Hi', eyebrow: '' },
        },
        { id: 'b2', type: 'stats', enabled: true, order: 1, payload: { items: [] } },
      ],
    });
    const store = useBlocksStore();
    await store.fetchPublic();
    expect(mockedApi).toHaveBeenCalledWith('/blocks');
    expect(store.blocks).toHaveLength(2);
    expect(store.loading).toBe(false);
    expect(store.error).toBeNull();
  });

  it('fetchAdmin hits /admin/blocks instead', async () => {
    mockedApi.mockResolvedValueOnce({ blocks: [] });
    const store = useBlocksStore();
    await store.fetchAdmin();
    expect(mockedApi).toHaveBeenCalledWith('/admin/blocks');
  });

  it('toggles loading on/off during the request', async () => {
    let resolve: (v: { blocks: unknown[] }) => void;
    mockedApi.mockImplementationOnce(
      () =>
        new Promise<{ blocks: unknown[] }>((r) => {
          resolve = r;
        }),
    );
    const store = useBlocksStore();
    const p = store.fetchPublic();
    expect(store.loading).toBe(true);
    resolve!({ blocks: [] });
    await p;
    expect(store.loading).toBe(false);
  });

  it('captures error.message on fetch failure', async () => {
    mockedApi.mockRejectedValueOnce(new Error('502 from upstream'));
    const store = useBlocksStore();
    await store.fetchPublic();
    expect(store.error).toBe('502 from upstream');
    // loading is reset even on failure
    expect(store.loading).toBe(false);
  });

  it('falls back to a generic message for non-Error rejections', async () => {
    mockedApi.mockRejectedValueOnce('oops');
    const store = useBlocksStore();
    await store.fetchPublic();
    expect(store.error).toBe('failed to fetch blocks');
  });

  it('clears the error at the start of a new fetch', async () => {
    mockedApi.mockRejectedValueOnce(new Error('first fails'));
    const store = useBlocksStore();
    await store.fetchPublic();
    expect(store.error).toBe('first fails');

    mockedApi.mockResolvedValueOnce({ blocks: [] });
    await store.fetchPublic();
    expect(store.error).toBeNull();
  });
});
