import { VacancyDetails } from '@molodost/shared';
import type { SiteContact } from '@/stores/site';
import { phoneToTel } from './phone';

export function applicationLink(
  job: Pick<VacancyDetails, 'applyTo' | 'title'>,
  contact: Pick<SiteContact, 'email' | 'phones'>,
) {
  // Drafts can contain incomplete or invalid values while the owner is typing.
  const destination = VacancyDetails.shape.applyTo.safeParse(job.applyTo);
  if (!destination.success) return null;
  const target = destination.data || contact.email.trim() || contact.phones.find(phoneToTel);
  if (!target) return null;
  if (/^https:\/\//i.test(target))
    return { type: 'web', href: target, label: new URL(target).hostname } as const;
  if (target.includes('@')) {
    if (!VacancyDetails.shape.applyTo.safeParse(target).success) return null;
    const title = job.title.trim().replace(/\s+/g, ' ');
    return {
      type: 'email',
      href:
        'mailto:' + target + '?subject=' + encodeURIComponent('Отклик на вакансию «' + title + '»'),
      label: target,
    } as const;
  }
  const href = phoneToTel(target);
  return href ? ({ type: 'phone', href, label: target } as const) : null;
}

export function vacancyLines(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[-–—*•]|\d+[.)])\s+/, ''))
    .filter(Boolean);
}
