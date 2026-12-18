<script setup lang="ts">
import { computed, ref } from 'vue';
import { Copy, Mail, ArrowUpRight, Check } from '@lucide/vue';
import { teamRoleLabels, type InviteResult, type TeamOverview } from '@molodost/shared';
import { stamp } from './time';
import { useSiteStore } from '@/stores/site';
import { Btn, Field, Flash } from '@/components/ui';

const props = defineProps<{ invite: InviteResult; login: TeamOverview['login'] }>();
const site = useSiteStore();
const brand = site.settings.brand.name.replace(/[\r\n]/g, ' ').trim();
const subject = 'Приглашение в команду «' + brand + '»';
const note = ref('Здравствуйте! Приглашаю вас в команду салона «' + brand + '».');
const method =
  props.login === 'google' ? 'через Google' : 'через ChatGPT, выбрав «Продолжить с Google»';
const terms = [
  props.invite.role && 'Ваша роль — «' + teamRoleLabels[props.invite.role] + '».',
  props.invite.expiresAt &&
    'Ссылка действует до ' + stamp(props.invite.expiresAt) + ' по времени Липецка.',
]
  .filter(Boolean)
  .join(' ');
const mail = computed(() =>
  [
    note.value.trim(),
    terms,
    'Откройте одноразовую ссылку и войдите ' + method + ' с адресом ' + props.invite.email + '.',
    props.invite.url,
  ]
    .filter(Boolean)
    .join('\n\n'),
);
const gmail = computed(
  () =>
    'https://mail.google.com/mail/?' +
    new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: props.invite.email,
      su: subject,
      body: mail.value,
    }),
);
const mailto = computed(
  () =>
    'mailto:' +
    encodeURIComponent(props.invite.email).replace('%40', '@') +
    '?subject=' +
    encodeURIComponent(subject) +
    '&body=' +
    encodeURIComponent(mail.value.replaceAll('\n', '\r\n')),
);
const copied = ref(false);
const needsSelection = ref(false);
const link = ref<HTMLInputElement>();
async function copyLink() {
  try {
    await navigator.clipboard.writeText(props.invite.url);
    copied.value = true;
    needsSelection.value = false;
  } catch {
    copied.value = false;
    needsSelection.value = true;
    link.value?.focus();
    link.value?.select();
  }
}
</script>

<template>
  <Flash v-if="invite.warning" type="error">{{ invite.warning }}</Flash>
  <p v-if="invite.sent" role="status">
    Приглашение отправлено на <strong>{{ invite.email }}</strong
    >.
  </p>
  <template v-else>
    <p role="status">
      Для <strong>{{ invite.email }}</strong> готова персональная ссылка. Откройте письмо в своей
      почте и нажмите «Отправить».
    </p>
    <Field
      label="Сообщение"
      hint="Условия приглашения, инструкция по входу и ссылка добавятся автоматически."
    >
      <textarea
        aria-label="Сообщение"
        class="field__input"
        v-model="note"
        rows="3"
        maxlength="350"
      />
    </Field>
    <div class="compose">
      <a :href="gmail" target="_blank" rel="noopener noreferrer" class="btn btn--primary">
        Открыть Gmail <ArrowUpRight :size="17" aria-hidden="true" />
      </a>
      <a :href="mailto" class="btn" target="_blank" rel="noopener noreferrer">
        <Mail :size="17" aria-hidden="true" /> Другая почта
      </a>
    </div>
  </template>
  <p class="field__hint" v-if="invite.expiresAt">
    Ссылка действует до {{ stamp(invite.expiresAt) }} по времени Липецка.
  </p>
  <div class="link">
    <Field label="Одноразовая ссылка">
      <input
        ref="link"
        aria-label="Одноразовая ссылка"
        class="field__input"
        type="text"
        readonly
        :value="invite.url"
        @focus="link?.select()"
      />
    </Field>
    <Btn @click="copyLink">
      <Check v-if="copied" :size="17" aria-hidden="true" />
      <Copy v-else :size="17" aria-hidden="true" />
      <span role="status">{{ copied ? 'Ссылка скопирована' : 'Скопировать ссылку' }}</span>
    </Btn>
  </div>
  <p v-if="needsSelection" role="alert">Выделенная ссылка готова к копированию вручную.</p>
  <p class="field__hint">
    Ссылка видна только сейчас. После закрытия окна новую ссылку можно получить во вкладке
    «Приглашения».
  </p>
</template>

<style scoped>
.flash {
  margin: 0;
}
.compose,
.link {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  align-items: end;
}
.compose a,
.link .btn {
  flex: 1 1 auto;
  min-height: 44px;
}
.compose .btn--primary:hover {
  color: var(--on-accent);
}
.link .field {
  flex: 1 1 13rem;
}
.field__input {
  min-height: 44px;
}
textarea {
  resize: vertical;
}
</style>
