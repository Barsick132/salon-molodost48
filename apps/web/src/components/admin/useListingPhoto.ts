import { computed, shallowRef, type Ref } from 'vue';
import { useObjectUrl } from '@vueuse/core';
import type { PhotoFocus } from '@molodost/shared';

// A draft has no server-side file until Save. useObjectUrl releases the previous
// preview when the photo changes, the field is cleared or the dialog unmounts.
export function useListingPhoto<
  T extends { imageUrl: string; alt: string; photoFocus: PhotoFocus },
>(draft: Ref<T>) {
  const file = shallowRef<File>();
  const url = useObjectUrl(file);
  const previewItem = computed(() =>
    url.value ? { ...draft.value, imageUrl: url.value } : draft.value,
  );

  function replacePhoto(next?: File) {
    file.value = next;
    draft.value.imageUrl = '';
    draft.value.alt = '';
    draft.value.photoFocus = 'center';
  }

  function withPhoto<D extends T>(details: D): D | FormData {
    if (!file.value) return details;
    const form = new FormData();
    form.append('details', JSON.stringify(details));
    form.append('file', file.value);
    return form;
  }

  return { previewItem, replacePhoto, withPhoto };
}
