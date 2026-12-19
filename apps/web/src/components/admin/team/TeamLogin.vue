<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { teamStart, type TeamRole } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useSiteStore } from '@/stores/site';
import { adminReturnPath } from '@/utils/adminReturnPath';
import { Btn } from '@/components/ui';
import InviteBrowserHelp from './InviteBrowserHelp.vue';

type LoginInfo = { email?: string; clientId?: string; nonce?: string; googleOnly?: boolean };
type GoogleIdentity = {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
    auto_select: false;
  }): void;
  renderButton(
    element: HTMLElement,
    options: { text: 'continue_with'; locale: 'ru'; theme: 'outline'; size: 'large' },
  ): void;
};
const googleIdentity = () =>
  (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;
const auth = useAuthStore();
const site = useSiteStore();
const route = useRoute();
const router = useRouter();
const invitation = route.name === 'admin-invite';
const returnPath = computed(() =>
  invitation ? '/admin/invite' : adminReturnPath(router, route.query.redirect),
);
const signIn = computed(
  () => '/signin-with-chatgpt?return_to=' + encodeURIComponent(returnPath.value),
);
const signOut = computed(
  () => '/signout-with-chatgpt?return_to=' + encodeURIComponent(returnPath.value),
);
const key = 'molodost-team-invite';
const token = ref('');
const info = shallowRef<LoginInfo>();
const error = ref('');
const busy = ref(false);
const googleButton = ref<HTMLElement>();
const googleLoading = ref(false);
const googleReady = ref(false);
let cancelGoogle: (() => void) | undefined;
let current = new AbortController();

// Rebuild the original link only for an explicit handoff. Never copy query parameters or a redirect.
function invitationLink() {
  if (!token.value || busy.value) return;
  return new URL('/admin/invite#' + token.value, location.origin);
}

// Only a same-tab Sites round trip needs temporary storage.
function takeToken(fragment: string) {
  let saved = '';
  try {
    saved = sessionStorage.getItem(key) ?? '';
    sessionStorage.removeItem(key);
  } catch {
    // Direct Google sign-in works without session storage.
  }
  if (fragment) {
    if (location.hash)
      history.replaceState({ ...history.state, current: '/admin/invite' }, '', '/admin/invite');
    void router.replace({ name: 'admin-invite' });
  }
  const value = fragment ? fragment.slice(1) : saved;
  return /^[a-f0-9]{64}$/.test(value) ? value : '';
}
function remember(event: MouseEvent) {
  if (!invitation) return;
  if (busy.value || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
    event.preventDefault();
    return;
  }
  try {
    sessionStorage.setItem(key, token.value);
  } catch {
    event.preventDefault();
    error.value =
      'Браузер не может сохранить приглашение на время входа. Разрешите хранение данных сайта или откройте письмо в другом браузере.';
  }
}
function reset() {
  current.abort();
  cancelGoogle?.();
  googleButton.value?.replaceChildren();
  googleReady.value = googleLoading.value = false;
  current = new AbortController();
  info.value = undefined;
  busy.value = false;
  error.value = '';
}
async function load() {
  reset();
  const { signal } = current;
  try {
    const data = await api<LoginInfo>('/team/login', { cache: 'no-store', signal });
    if (signal.aborted) return;
    if (data.googleOnly && (!data.clientId || !data.nonce)) {
      error.value = 'Вход через Google пока недоступен. Повторите попытку позже.';
      return;
    }
    info.value = data;
  } catch {
    if (!signal.aborted)
      error.value = 'Не удалось загрузить способы входа. Проверьте подключение к интернету.';
  }
}
if (invitation) {
  watch(
    () => route.hash,
    (fragment, previous) => {
      if (route.name !== 'admin-invite' || (!fragment && previous !== undefined)) return;
      token.value = takeToken(fragment);
      if (token.value) void load();
      else reset();
    },
    { immediate: true },
  );
} else void load();

onBeforeUnmount(() => {
  token.value = '';
  current.abort();
  cancelGoogle?.();
});

async function complete(credential?: string) {
  if (busy.value || !info.value || (invitation && !token.value)) return;
  const google = !!info.value.clientId;
  if (google ? !credential : !invitation || !info.value.email) return;
  const { signal } = current;
  busy.value = true;
  error.value = '';
  try {
    const { role } = await api<{ role: TeamRole }>(google ? '/team/google' : '/team/accept', {
      method: 'POST',
      signal,
      body: { ...(invitation ? { token: token.value } : {}), ...(google ? { credential } : {}) },
    });
    if (signal.aborted) return;
    token.value = '';
    try {
      localStorage.setItem('molodost-team-auth', String(Date.now()));
    } catch {
      // Cross-tab notification is optional. The server already authorized this request.
    }
    location.replace(
      invitation || returnPath.value === '/admin' ? teamStart(role) : returnPath.value,
    );
  } catch (e) {
    if (signal.aborted) return;
    const reason =
      e instanceof ApiError ? e.message : 'Не удалось подтвердить вход. Попробуйте ещё раз.';
    if (google) await load(); // A submitted nonce cannot safely be used again.
    if (info.value) error.value = reason;
    busy.value = false;
  }
}

// Only a user's explicit request loads the provider. No One Tap or silent account selection.
function prepareGoogle() {
  const { clientId, nonce } = info.value ?? {};
  if (!clientId || busy.value || googleLoading.value || googleReady.value) return;
  const { signal } = current;
  error.value = '';
  googleLoading.value = true;
  function unavailable() {
    cancelGoogle?.();
    googleLoading.value = false;
    error.value =
      'Не удалось загрузить вход через Google. Проверьте настройки браузера и повторите попытку.';
  }
  function render() {
    if (signal.aborted) return;
    const google = googleIdentity();
    if (!google || !nonce || !googleButton.value) return unavailable();
    try {
      google.initialize({
        client_id: clientId!,
        nonce,
        auto_select: false,
        callback: ({ credential }) => {
          if (!signal.aborted && credential) void complete(credential);
        },
      });
      google.renderButton(googleButton.value, {
        text: 'continue_with',
        locale: 'ru',
        theme: 'outline',
        size: 'large',
      });
      googleReady.value = true;
      googleLoading.value = false;
    } catch {
      unavailable();
    }
  }
  if (!nonce) return unavailable();
  if (googleIdentity()) return render();
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.async = true;
  const timeout = window.setTimeout(unavailable, 15000);
  cancelGoogle = () => {
    window.clearTimeout(timeout);
    script.onload = script.onerror = null;
    cancelGoogle = undefined;
    script.remove();
  };
  script.onerror = unavailable;
  script.onload = () => {
    window.clearTimeout(timeout);
    render();
  };
  document.head.append(script);
}
</script>

<template>
  <section aria-labelledby="team-login-title" class="team-login">
    <p class="site-wordmark">{{ site.settings.brand.name }}</p>
    <h1 id="team-login-title">{{ invitation ? 'Приглашение в команду' : 'Управление сайтом' }}</h1>
    <p v-if="invitation && !token && !busy" role="alert">
      Ссылка неполная. Откройте исходную ссылку из сообщения или письма в браузере. Если это не
      поможет, попросите владельца прислать новую ссылку.
    </p>
    <template v-else>
      <p v-if="!invitation && auth.accessDenied" role="alert">
        У этого аккаунта нет доступа. Выберите другую учётную запись или откройте приглашение из
        письма.
      </p>
      <p v-else-if="!invitation && info?.googleOnly">
        Войдите в свой аккаунт Google. Если вас только что пригласили в команду, сначала откройте
        ссылку из приглашения.
      </p>
      <p v-else-if="!invitation">Вход для владельца и сотрудников салона.</p>
      <p v-if="!info && !error" role="status">Проверяем способы входа…</p>
      <p v-if="error" role="alert" class="issue">{{ error }}</p>
      <Btn v-if="!info && error" @click="load">Повторить</Btn>

      <InviteBrowserHelp v-if="token && !busy && (info || error)" :get-link="invitationLink" />

      <template v-if="info?.clientId">
        <p v-if="invitation">Войдите в аккаунт Google с адресом, который указали в приглашении.</p>
        <Btn v-if="!googleReady" variant="primary" :loading="googleLoading" @click="prepareGoogle"
          >Продолжить с Google</Btn
        >
        <div ref="googleButton" class="google" v-show="googleReady && !busy"></div>
        <p v-if="busy" role="status">Подтверждаем вход…</p>
      </template>
      <template v-else-if="invitation && info?.email">
        <p>
          Вы вошли как <strong>{{ info.email }}</strong
          >. Проверьте, что приглашение пришло на этот адрес.
        </p>
        <Btn variant="primary" :loading="busy" @click="complete()">Принять приглашение</Btn>
        <a v-if="!busy" :href="signOut" target="_top" @click="remember">Сменить аккаунт</a>
      </template>
      <template v-if="info && !info.googleOnly && (!invitation || (!info.clientId && !info.email))">
        <p v-if="invitation">
          Войдите через ChatGPT. На экране входа выберите «Продолжить с Google» и укажите адрес, на
          который пришло приглашение.
        </p>
        <a
          v-if="!busy"
          class="btn"
          :class="{ 'btn--primary': !info?.clientId }"
          :href="signIn"
          target="_top"
          @click="remember"
          >Войти через ChatGPT</a
        >
        <a
          v-if="!invitation && auth.accessDenied && info?.email && !busy"
          :href="signOut"
          target="_top"
          >Сменить аккаунт ChatGPT</a
        >
      </template>
    </template>
    <RouterLink v-if="!busy" to="/">Вернуться на главную</RouterLink>
  </section>
</template>

<style scoped>
.team-login {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
  text-align: center;
  overflow-wrap: anywhere;
}
.site-wordmark {
  color: var(--color-text-primary);
}
h1 {
  font-size: clamp(1.5rem, 6vw, 1.85rem);
}
p:not(.site-wordmark),
a:not(.btn) {
  font-size: 0.92rem;
  color: var(--color-text-secondary);
}
a:not(.btn) {
  justify-self: center;
  text-decoration: underline;
  text-underline-offset: 0.22em;
  padding: 0.45rem;
}
a:not(.btn):hover {
  color: var(--color-link);
}
.btn {
  min-height: 46px;
}
.btn--primary:hover {
  color: var(--on-accent);
}
p.issue {
  color: var(--color-danger);
}
.google {
  display: flex;
  justify-content: center;
  min-height: 44px;
  min-width: 0;
}
@media (max-width: 370px) {
  .team-login.login-card {
    padding: 1.1rem 0.7rem;
  }
}
</style>
