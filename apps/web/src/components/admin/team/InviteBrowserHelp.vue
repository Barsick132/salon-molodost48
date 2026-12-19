<script setup lang="ts">
import { ref } from 'vue';
import { ChevronDown, Copy, ExternalLink } from '@lucide/vue';
import { Btn } from '@/components/ui';

const props = defineProps<{ getLink: () => URL | undefined }>();

// WebViews don't always name their host app. The hint is optional and never gates sign-in.
const ua = navigator.userAgent;
const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const embedded =
  /Telegram|Gmail|Instagram|FBAN|FBAV|\bwv\b/i.test(ua) ||
  (ios && /AppleWebKit/.test(ua) && !/Safari\/|CriOS\/|FxiOS\/|EdgiOS\//.test(ua));
const android = /Android/i.test(ua) && location.protocol === 'https:';
const chooser = ios && typeof navigator.share === 'function';
const expanded = ref(embedded);
const feedback = ref('');

async function openBrowser() {
  const url = props.getLink();
  if (!url) return;
  feedback.value = 'Если браузер не открылся, скопируйте ссылку и вставьте её в адресную строку.';
  try {
    if (android) {
      // Android parses the final #Intent separately from the fragment of the HTTPS link.
      location.assign(
        'intent://' +
          url.host +
          url.pathname +
          url.hash +
          '#Intent;scheme=https;package=com.android.chrome;end',
      );
    } else if (chooser) {
      // iOS custom schemes can be claimed by any app. Let the recipient choose the browser.
      await navigator.share({ url: url.href });
    }
  } catch {
    // The host app can block opening another app. Copy remains a separate user action.
  }
}

async function copyLink() {
  const url = props.getLink();
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url.href);
    feedback.value = 'Ссылка скопирована. Вставьте её в адресную строку браузера.';
  } catch {
    feedback.value =
      'Вернитесь в сообщение или письмо. Нажмите и удерживайте исходную ссылку, чтобы скопировать её.';
  }
}
</script>

<template>
  <details :open="expanded" @toggle="expanded = ($event.target as HTMLDetailsElement).open">
    <summary>
      <ChevronDown :size="18" aria-hidden="true" />
      {{ embedded ? 'Откройте приглашение в браузере' : 'Открыли ссылку в Telegram или почте?' }}
    </summary>
    <div v-if="expanded" class="steps">
      <p>
        Внутри приложения вход через Google может зависнуть.
        <template v-if="chooser">
          В меню «Поделиться» выберите браузер. Не пересылайте ссылку другим людям.
        </template>
        <template v-else-if="android">
          Откройте ссылку в Chrome или скопируйте её для другого браузера.
        </template>
        <template v-else>Скопируйте ссылку и откройте её в отдельном браузере.</template>
      </p>
      <Btn v-if="android || chooser" variant="primary" @click="openBrowser">
        <ExternalLink :size="17" aria-hidden="true" />
        {{ android ? 'Открыть в Chrome' : 'Выбрать браузер' }}
      </Btn>
      <Btn @click="copyLink"> <Copy :size="17" aria-hidden="true" /> Скопировать ссылку </Btn>
      <p v-if="feedback" role="status">{{ feedback }}</p>
    </div>
  </details>
</template>

<style scoped>
details[open] {
  background: var(--color-surface-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 0.75rem;
}
summary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 44px;
  list-style: none;
  color: var(--color-link);
  font-size: 0.9rem;
  font-weight: 650;
  cursor: pointer;
}
summary::-webkit-details-marker {
  display: none;
}
details[open] summary svg {
  transform: rotate(180deg);
}
.steps {
  display: grid;
  gap: 0.6rem;
  font-size: 0.88rem;
}
.btn {
  min-height: 44px;
  white-space: normal;
}
</style>
