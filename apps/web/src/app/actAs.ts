import { supabase } from '@/lib/supabase';
import { api } from '@/lib/api';
import { clearUserData } from '@/offline/db';

/**
 * "Act as" (Super Admin, view-only). The Super Admin's own login is kept in
 * this browser tab while they view the app as someone else, and restored when
 * they exit. The other person's session is view-only in the database.
 */
const RETURN_KEY = 'ipl.actAs.return';

export async function startActingAs(targetId: string): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('not_signed_in');
  const t = await api.actAs(targetId);
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }));
  } catch { /* private mode: exiting will ask the Super Admin to sign in again */ }
  const { error } = await supabase.auth.setSession({ access_token: t.access_token, refresh_token: t.refresh_token });
  if (error) {
    await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
    throw error;
  }
  try { localStorage.setItem('ipl.mode', t.roles.some((r) => r !== 'community_member') ? 'staff' : 'member'); } catch { /* ignore */ }
  window.location.assign('/');
}

/** Leave "Act as": close the view-only session (only this one; the person stays signed in elsewhere) and go back. */
export async function stopActingAs(viewedUserId: string | null): Promise<void> {
  await api.endActAs().catch(() => {});
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  if (viewedUserId) await clearUserData(viewedUserId).catch(() => {});
  let saved: { access_token: string; refresh_token: string } | null = null;
  try { saved = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? 'null'); sessionStorage.removeItem(RETURN_KEY); } catch { saved = null; }
  try { localStorage.setItem('ipl.mode', 'staff'); } catch { /* ignore */ }
  if (saved) {
    const { error } = await supabase.auth.setSession(saved);
    if (!error) { window.location.assign('/admin/act-as'); return; }
  }
  window.location.assign('/signin');
}
