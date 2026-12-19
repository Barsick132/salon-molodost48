export const teamRoleLabels = {
  owner: 'Владелец',
  admin: 'Администратор',
  editor: 'Контент-менеджер',
  analyst: 'Аналитик',
} as const;
export type TeamRole = keyof typeof teamRoleLabels;
export const canDeleteGalleryWork = (role?: TeamRole) => role === 'owner' || role === 'admin';
export type MemberRole = Exclude<TeamRole, 'owner'>;
export interface TeamMember {
  id: string;
  email: string;
  displayName: string;
  role: TeamRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  authEpoch?: number;
}
export interface TeamInvite {
  id: string;
  email: string;
  role: MemberRole;
  expiresAt: string;
  createdAt: string;
  status: 'pending' | 'expired' | 'revoked' | 'accepted';
}
export interface TeamAudit {
  id: string;
  actor: string;
  description: string;
  createdAt: string;
}
export interface TeamOverview {
  canInvite?: boolean;
  members: TeamMember[];
  invitations: TeamInvite[];
  audit: TeamAudit[];
  delivery: 'manual' | 'resend';
  login: 'google' | 'sites';
}
export interface InviteResult {
  url: string;
  email: string;
  sent: boolean;
  warning?: string;
  role?: MemberRole;
  expiresAt?: string;
}
export const teamSections = {
  owner: [
    'team',
    'settings',
    'analytics',
    'services',
    'blocks',
    'promotions',
    'products',
    'gallery',
    'vacancies',
  ],
  admin: [
    'settings',
    'analytics',
    'services',
    'blocks',
    'promotions',
    'products',
    'gallery',
    'vacancies',
  ],
  editor: ['blocks', 'promotions', 'products', 'gallery', 'vacancies'],
  analyst: ['analytics'],
} as const;
export function hasSection(role: TeamRole, section: string) {
  return (teamSections[role] as readonly string[]).includes(section);
}
export function teamStart(role: TeamRole) {
  return role === 'analyst'
    ? '/admin/analytics'
    : role === 'editor'
      ? '/admin/blocks'
      : '/admin/services';
}
