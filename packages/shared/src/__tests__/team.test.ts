import { describe, expect, it } from 'vitest';
import {
  canDeleteGalleryWork,
  hasSection,
  teamStart,
  teamRoleLabels,
  type TeamRole,
} from '../team.js';

const content = ['blocks', 'promotions', 'products', 'gallery', 'vacancies'];
const management = [...content, 'services', 'settings', 'analytics'];
const all = [...management, 'team'];
const roles: [TeamRole, string, string[]][] = [
  ['owner', 'services', all],
  ['admin', 'services', management],
  ['editor', 'blocks', content],
  ['analyst', 'analytics', ['analytics']],
];

describe('Team screens shared by the Worker and Vue', () => {
  it('reserves permanent deletion for owners and administrators, even while a profile is loading', () => {
    expect(canDeleteGalleryWork()).toBe(false);
    expect(canDeleteGalleryWork('editor')).toBe(false);
    expect(canDeleteGalleryWork('analyst')).toBe(false);
    expect(canDeleteGalleryWork('admin')).toBe(true);
    expect(canDeleteGalleryWork('owner')).toBe(true);
  });
  it.each(roles)(
    'limits %s to its own sections and chooses an available entry point',
    (role, start, allowed) => {
      expect(teamRoleLabels[role]).toBeTruthy();
      expect(teamStart(role)).toBe('/admin/' + start);
      expect(hasSection(role, start)).toBe(true);
      for (const section of [...all, 'unknown', 'team/invites', '']) {
        expect(hasSection(role, section), role + ' ' + section).toBe(allowed.includes(section));
      }
    },
  );
});
