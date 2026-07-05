/**
 * Blocks store — public + admin share the same shape.
 * The public homepage reads blocks from /api/blocks and renders them by `type`.
 * Admin mutations also flow through here so the editor previews live.
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/api/client';
import type { BlockPayloadByType, BlockType as SharedBlockType } from '@molodost/shared';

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
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function fetchPublic() {
    loading.value = true;
    error.value = null;
    try {
      const res = await api<{ blocks: BlockBase[] }>('/blocks');
      blocks.value = res.blocks;
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'failed to fetch blocks';
    } finally {
      loading.value = false;
    }
  }

  async function fetchAdmin() {
    loading.value = true;
    error.value = null;
    try {
      const res = await api<{ blocks: BlockBase[] }>('/admin/blocks');
      blocks.value = res.blocks;
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'failed to fetch blocks';
    } finally {
      loading.value = false;
    }
  }

  return { blocks, loading, error, fetchPublic, fetchAdmin };
});
