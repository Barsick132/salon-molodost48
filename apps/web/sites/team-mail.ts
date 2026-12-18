import { teamRoleLabels, type MemberRole } from '@molodost/shared';
import type { Env } from './app';
import { googleClient } from './google-client';
import { defaultSettings } from './content';
import { readSection } from './storage';

export function delivery(env: Env) {
  return env.RESEND_API_KEY?.trim() && env.TEAM_MAIL_FROM?.trim() ? 'resend' : 'manual';
}

function escape(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export async function sendInvite(
  env: Env,
  email: string,
  url: string,
  role: MemberRole,
  expiresAt: string,
) {
  if (delivery(env) !== 'resend') return false;
  const { data } = await readSection(env.DB, 'settings', defaultSettings);
  const name = data.brand.name.replace(/[\r\n]/g, ' ').trim();
  const until = new Date(expiresAt).toLocaleString('ru-RU', {
    timeZone: 'Europe/Moscow',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const method = googleClient(env) ? 'через Google' : 'через ChatGPT, выбрав «Продолжить с Google»';
  const subject = 'Приглашение в команду «' + name + '»';
  const message =
    'Ваша роль — «' +
    teamRoleLabels[role] +
    '». Откройте приглашение и войдите ' +
    method +
    ' с адресом ' +
    email +
    '.';
  const footer =
    'Ссылка одноразовая и действует до ' +
    until +
    ' по времени Липецка. Если вы не ожидали приглашения, просто проигнорируйте письмо.';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      from: env.TEAM_MAIL_FROM,
      to: [email],
      subject,
      text: [subject, message, url, footer].join('\n\n'),
      html:
        '<div style="background:#181618;color:#fff;padding:30px;font:16px/1.6 Arial,sans-serif;border-radius:16px;max-width:520px"><h1 style="font-size:26px">' +
        escape(subject) +
        '</h1><p>' +
        escape(message) +
        '</p><p><a style="display:inline-block;border-radius:22px;padding:10px 22px;background:#ffadbe;color:#23151a;text-decoration:none;font-weight:bold" href="' +
        escape(url) +
        '">Открыть приглашение</a></p><p style="font-size:14px;color:#ddd">' +
        escape(footer) +
        '</p></div>',
    }),
  });
  return response.ok && !!((await response.json()) as { id?: string }).id;
}
