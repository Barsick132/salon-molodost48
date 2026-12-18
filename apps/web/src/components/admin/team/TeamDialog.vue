<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { X } from '@lucide/vue';
import {
  teamRoleLabels,
  type TeamOverview,
  type InviteResult,
  type MemberRole,
  type TeamMember,
} from '@molodost/shared';
import { Btn, Field, NativeSelect } from '@/components/ui';
import InviteDelivery from './InviteDelivery.vue';

const props = defineProps<{
  member?: TeamMember;
  result?: InviteResult;
  delivery: TeamOverview['delivery'];
  login: TeamOverview['login'];
  busy: boolean;
  error: string;
}>();
const emit = defineEmits<{
  close: [];
  create: [draft: { email: string; role: MemberRole; hours: number }];
  update: [member: TeamMember, role: MemberRole];
}>();
const descriptions: Record<MemberRole, string> = {
  admin:
    'Все разделы, включая цены, настройки и аналитику. Управление командой и журнал действий доступны только владельцу.',
  editor: 'Можно редактировать главную страницу, акции, фотографии, видео и вакансии.',
  analyst: 'Можно смотреть аналитику и скачивать отчёты. Изменять сайт нельзя.',
};
const roles = Object.keys(descriptions) as MemberRole[];
const email = ref('');
const role = ref<MemberRole>(
  props.member && props.member.role !== 'owner' ? props.member.role : 'admin',
);
const hours = ref(48);
const dialog = ref<HTMLDialogElement>();
const title = computed(() =>
  props.result
    ? props.result.sent
      ? 'Приглашение отправлено'
      : 'Приглашение готово'
    : props.member
      ? 'Изменить роль'
      : 'Пригласить сотрудника',
);
onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
function submit() {
  if (props.busy) return;
  if (props.result) emit('close');
  else if (props.member) {
    if (role.value !== props.member.role) emit('update', props.member, role.value);
  } else emit('create', { email: email.value.trim(), role: role.value, hours: hours.value });
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="team-dialog-title" @cancel.prevent="!busy && emit('close')">
    <form @submit.prevent="submit">
      <header>
        <h2 id="team-dialog-title">{{ title }}</h2>
        <button
          type="button"
          aria-label="Закрыть"
          class="close"
          :disabled="busy"
          @click="emit('close')"
        >
          <X :size="20" aria-hidden="true" />
        </button>
      </header>
      <fieldset v-if="result">
        <InviteDelivery :invite="result" :login="login" />
      </fieldset>
      <fieldset v-else :disabled="busy">
        <p v-if="member">{{ member.email }}</p>
        <Field
          v-else
          label="Электронная почта"
          required
          :hint="
            login === 'google'
              ? 'Для входа понадобится аккаунт Google с этим адресом.'
              : 'Для входа понадобится аккаунт ChatGPT с этим адресом. Можно выбрать «Продолжить с Google».'
          "
        >
          <input
            type="email"
            autofocus
            required
            aria-label="Электронная почта"
            class="field__input"
            v-model.trim="email"
            autocomplete="off"
            placeholder="name@gmail.com"
            maxlength="254"
          />
        </Field>
        <Field label="Роль" :hint="descriptions[role]">
          <NativeSelect v-model="role" aria-label="Роль" :autofocus="!!member">
            <option v-for="value in roles" :key="value" :value="value">
              {{ teamRoleLabels[value] }}
            </option>
          </NativeSelect>
        </Field>
        <Field
          v-if="!member"
          label="Срок действия"
          :hint="
            delivery === 'manual'
              ? 'На следующем шаге откроется выбор почты для отправки приглашения.'
              : undefined
          "
        >
          <NativeSelect v-model="hours" aria-label="Срок действия">
            <option :value="24">24 часа</option>
            <option :value="48">48 часов</option>
            <option :value="168">7 дней</option>
          </NativeSelect>
        </Field>
        <p v-if="error" role="alert" class="issue">{{ error }}</p>
      </fieldset>
      <footer>
        <Btn v-if="!result" :disabled="busy" @click="emit('close')">Отмена</Btn>
        <Btn
          type="submit"
          variant="primary"
          :loading="busy"
          :disabled="!!member && member.role === role"
        >
          {{
            result
              ? 'Готово'
              : member
                ? 'Сохранить'
                : delivery === 'manual'
                  ? 'Создать приглашение'
                  : 'Отправить приглашение'
          }}
        </Btn>
      </footer>
    </form>
  </dialog>
</template>

<style scoped src="../module-editor.css"></style>
<style scoped>
dialog {
  overflow-wrap: anywhere;
}
form {
  grid-template-columns: minmax(0, 1fr);
}
fieldset {
  min-height: 0;
}
.field :deep(.field__hint) {
  font-size: 0.84rem;
}
</style>
