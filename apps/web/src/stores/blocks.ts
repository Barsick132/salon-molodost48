/**
 * Blocks store — public + admin share the same shape.
 * The public homepage reads blocks from /api/blocks and renders them by `type`.
 * Admin mutations also flow through here so the editor previews live.
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/api/client';
import {
  BlockMeta,
  BlockPayloadByType,
  type BlockBase,
  type PublicBlock,
  type PublicHome,
  type Work,
  type Promotion,
  type Product,
} from '@molodost/shared';
export type { BlockBase, BlockType } from '@molodost/shared';

function normalize(row: PublicBlock): BlockBase {
  const meta = BlockMeta.parse(row);
  // Parsing the discriminator and its own schema restores the correlation across JSON.
  return {
    id: row.id,
    ...meta,
    payload: BlockPayloadByType[meta.type].parse(row.payload),
  } as BlockBase;
}

export type HeroPayload = BlockPayloadByType['hero'];
export type CtaStripPayload = BlockPayloadByType['cta-strip'];
export type AdvantagesPayload = BlockPayloadByType['advantages'];
export type StatItem = BlockPayloadByType['stats']['items'][number];
export type AdvantageItem = BlockPayloadByType['advantages']['items'][number];

export const useBlocksStore = defineStore('blocks', () => {
  const blocks = ref<BlockBase[]>([]);
  const works = ref<Work[]>([]);
  const promotions = ref<Promotion[]>([]);
  const products = ref<Product[]>([]);
  const revision = ref(0);
  const loading = ref(false);
  const error = ref<string | null>(null);

  // A late admin response must not replace the public list after navigation.
  let latestRequest = 0;
  let currentPath: string | undefined;

  type BlockResponse = {
    blocks: PublicBlock[];
    works?: Work[];
    promotions?: Promotion[];
    products?: Product[];
    revision?: number;
  };
  async function load(path: '/blocks' | '/admin/blocks', initial?: BlockResponse) {
    const request = ++latestRequest;
    if (currentPath && currentPath !== path) {
      blocks.value = [];
      works.value = [];
      promotions.value = [];
      products.value = [];
    }
    currentPath = path;
    loading.value = true;
    error.value = null;
    try {
      const res = initial ?? (await api<BlockResponse>(path));
      if (request === latestRequest) {
        blocks.value = res.blocks.map(normalize);
        works.value = res.works ?? [];
        promotions.value = res.promotions ?? [];
        products.value = res.products ?? [];
        revision.value = res.revision ?? 0;
      }
    } catch (e) {
      if (request === latestRequest) {
        error.value = e instanceof Error ? e.message : 'failed to fetch blocks';
      }
    } finally {
      if (request === latestRequest) loading.value = false;
    }
  }

  const fetchPublic = (initial?: PublicHome) => load('/blocks', initial);
  const fetchAdmin = () => load('/admin/blocks');

  return { blocks, revision, works, promotions, products, loading, error, fetchPublic, fetchAdmin };
});
