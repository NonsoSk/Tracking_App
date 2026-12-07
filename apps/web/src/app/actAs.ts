import { api } from '@/lib/api';
import { clearUserData } from '@/offline/db';

/**
 * "Act as" for demonstrations: the Super Admin switches to a role and uses the
 * app as that role, inside a sandbox of demonstration grievances (the database
 * decides what each role may see and do). The page reloads after every switch,
 * so every screen starts fresh for the new role.
 */
export const DEMO_ROLES: { value: string; label: string; hint: string }[] = [
  { value: 'community_member', label: 'Community member', hint: 'Send a grievance, follow it, reply and accept the resolution' },
  { value: 'officer', label: 'Officer in Charge', hint: 'Work on grievances, message the complainant, resolve' },
  { value: 'supervisor', label: 'Supervisor', hint: 'Oversee every community, assign work, reports' },
  { value: 'cr_staff', label: 'Community Relations Staff', hint: 'Follow and update grievances for their communities' },
  { value: 'viewer', label: 'Viewer (community leader)', hint: 'Follow progress, without complainants’ names' },
  { value: 'data_entry', label: 'Data Entry Officer', hint: 'Enter paper grievance forms' },
];
export const demoRoleLabel = (r: string | null | undefined) => DEMO_ROLES.find((x) => x.value === r)?.label ?? r ?? '';

function modeFor(role: string) {
  try { localStorage.setItem('ipl.mode', role === 'community_member' ? 'member' : 'staff'); } catch { /* private mode */ }
}

export async function switchDemoRole(role: string, userId: string | null, opts: { samples?: boolean } = {}): Promise<void> {
  await api.demoStart(role);
  if (opts.samples) await api.demoAddSamples();
  if (userId) await clearUserData(userId).catch(() => {});   // cached screens belong to the previous role
  modeFor(role);
  window.location.assign('/');
}

export async function stopDemo(userId: string | null, goTo = '/admin/act-as'): Promise<void> {
  await api.demoStop();
  if (userId) await clearUserData(userId).catch(() => {});
  modeFor('super_admin');
  window.location.assign(goTo);
}
