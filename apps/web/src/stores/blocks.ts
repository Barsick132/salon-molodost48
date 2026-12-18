/**
 * Blocks store — public + admin share the same shape.
 * The public homepage reads blocks from /api/blocks and renders them by `type`.
 * Admin mutations also flow through here so the editor previews live.
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/api/client';
import type {
  Promotion,
  Work,
  BlockPayloadByType,
  BlockType as SharedBlockType,
} from '@molodost/shared';

/**
 * Re-export the shared block-type discriminator so consumers can keep
 * importing it from this module.
 */
export type BlockType = SharedBlockType;

/**
 * Each block's payload is narrowed by its `type` (discriminated union).
 * TypeScript will only let you access a payload field once you've
 * narrowed `type` (e.g. `if (b.type === 'hero') b.payload.lead`).
 */
export type BlockBase = {
  [K in BlockType]: {
    id: string;
    type: K;
    enabled: boolean;
    order: number;
    payload: BlockPayloadByType[K];
  };
}[BlockType];

export type HeroPayload = BlockPayloadByType['hero'];
export type CtaStripPayload = BlockPayloadByType['cta-strip'];
export type AdvantagesPayload = BlockPayloadByType['advantages'];
export type StatItem = BlockPayloadByType['stats']['items'][number];
export type AdvantageItem = BlockPayloadByType['advantages']['items'][number];

export const useBlocksStore = defineStore('blocks', () => {
  const blocks = ref<BlockBase[]>([]);
  const works = ref<Work[]>([]);
  const promotions = ref<Promotion[]>([]);
  const revision = ref(0);
  const loading = ref(false);
  const error = ref<string | null>(null);

  // A late admin response must not replace the public list after navigation.
  let latestRequest = 0;
  let currentPath: string | undefined;

  async function load(path: '/blocks' | '/admin/blocks') {
    const request = ++latestRequest;
    if (currentPath && currentPath !== path) {
      blocks.value = [];
      works.value = [];
      promotions.value = [];
    }
    currentPath = path;
    loading.value = true;
    error.value = null;
    try {
      const res = await api<{
        blocks: BlockBase[];
        works?: Work[];
        promotions?: Promotion[];
        revision?: number;
      }>(path);
      if (request === latestRequest) {
        blocks.value = res.blocks;
        works.value = res.works ?? [];
        promotions.value = res.promotions ?? [];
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

  const fetchPublic = () => load('/blocks');
  const fetchAdmin = () => load('/admin/blocks');

  return { blocks, revision, works, promotions, loading, error, fetchPublic, fetchAdmin };
});
