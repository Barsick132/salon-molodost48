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
        {
          id: 'b2',
          type: 'stats',
          enabled: true,
          order: 1,
          payload: { items: [{ value: '1', label: 'год' }] },
        },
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

  it('clears the public promotion selection on reload and when opening the editor', async () => {
    const store = useBlocksStore();
    const response = { blocks: [], promotions: [{ id: 'offer' }], products: [{ id: 'hair' }] };
    mockedApi.mockResolvedValueOnce(response).mockResolvedValueOnce({ blocks: [] });
    await store.fetchPublic();
    expect(store.promotions).toEqual(response.promotions);
    expect(store.products).toEqual(response.products);
    await store.fetchPublic();
    expect(store.promotions).toEqual([]);
    expect(store.products).toEqual([]);
    mockedApi.mockResolvedValueOnce(response).mockRejectedValueOnce(new Error('offline'));
    await store.fetchPublic();
    await store.fetchAdmin();
    expect(store.promotions).toEqual([]);
    expect(store.products).toEqual([]);
  });

  it('clears the admin list when switching to public blocks', async () => {
    const store = useBlocksStore();
    mockedApi.mockResolvedValueOnce({
      blocks: [{ id: 'private', enabled: false, type: 'catalogue', payload: {} }],
    });
    await store.fetchAdmin();
    expect(store.blocks).toHaveLength(1);
    mockedApi.mockRejectedValueOnce(new Error('offline'));
    const pending = store.fetchPublic();
    expect(store.blocks).toEqual([]);
    await pending;
    expect(store.blocks).toEqual([]);
    expect(store.error).toBe('offline');
  });

  it('ignores a late admin response after the public list has loaded', async () => {
    const store = useBlocksStore();
    let finish!: (value: unknown) => void;
    mockedApi.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const admin = store.fetchAdmin();
    mockedApi.mockResolvedValueOnce({
      blocks: [{ id: 'public', type: 'catalogue', order: 1, payload: {} }],
    });
    await store.fetchPublic();
    finish({ blocks: [{ id: 'private' }] });
    await admin;
    expect(store.blocks).toEqual([
      { id: 'public', type: 'catalogue', order: 1, payload: {}, enabled: true },
    ]);
    expect(store.loading).toBe(false);
  });

  it('keeps the newest request loading when an older one fails', async () => {
    const store = useBlocksStore();
    let finish!: (value: unknown) => void;
    mockedApi.mockRejectedValueOnce(new Error('stale'));
    const stale = store.fetchAdmin();
    mockedApi.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const pending = store.fetchPublic();
    await stale;
    expect(store.loading).toBe(true);
    expect(store.error).toBeNull();
    finish({ blocks: [] });
    await pending;
    expect(store.loading).toBe(false);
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
