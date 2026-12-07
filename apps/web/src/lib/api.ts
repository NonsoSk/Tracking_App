import { mailer, supabase } from './supabase';
import { AppError, toAppError } from './errors';
import type {
  ComplainantDetails,
  Access, AppNotification, AuditRow, DashboardStats, Filters, MasterData, MyGrievance, MyGrievanceDetail,
  CommunityPeople, OfficerHome, Profile, Scope, StaffDetail, StaffInvitation, StaffList, SubmissionCode, SubmissionStatus, TypeResponsibility, UserRow,
} from './types';

/** Call a database function; every failure becomes an AppError with a friendly message. */
async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  let res;
  try {
    res = await supabase.rpc(fn, args ?? {});
  } catch (e) {
    throw toAppError(e);
  }
  if (res.error) throw toAppError({ ...res.error, status: res.status });
  return res.data as T;
}


export interface SubmitPayload {
  client_submission_id: string;
  submission_code: string;
  community_id: string;
  description: string;
  title?: string | null;
  category_id?: number | null;
  desired_resolution?: string | null;
  suggestions?: string | null;
  client_created_at: string;
}

export interface SubmitResult { id: string; tracking_id: string; submitted_at: string; result: 'created' | 'already_submitted' }

export const api = {
  masterData: () => rpc<MasterData>('get_master_data'),
  myAccess: () => rpc<Access>('my_access'),
  myProfile: () => rpc<Profile | null>('my_profile'),
  updateMyProfile: (p: Partial<Pick<Profile, 'full_name' | 'community_id' | 'email' | 'address' | 'gender'>>) =>
    rpc<void>('update_my_profile', { p }),

  // community member
  submissionStatus: (communityId?: string | null) => rpc<SubmissionStatus>('get_submission_status', { p_community: communityId ?? null }),
  checkCode: (code: string, communityId?: string | null) =>
    rpc<{ ok: boolean; error?: string; scope?: string; valid_until?: string }>('check_submission_code', { p_code: code, p_community: communityId ?? null }),
  submitGrievance: (p: SubmitPayload) => rpc<SubmitResult>('submit_grievance', { p }),
  myGrievances: (since?: string | null) => rpc<MyGrievance[]>('my_grievances', { p_since: since ?? null }),
  myGrievanceDetail: (id: string) => rpc<MyGrievanceDetail>('my_grievance_detail', { p_id: id }),
  findMyGrievance: (trackingId: string) => rpc<string | null>('find_my_grievance', { p_tracking_id: trackingId }),
  acknowledge: (id: string, response: 'acknowledged' | 'disputed', reason?: string) =>
    rpc<void>('acknowledge_resolution', { p_id: id, p_response: response, p_reason: reason ?? null }),
  notifications: (since?: string | null) => rpc<AppNotification[]>('my_notifications', { p_since: since ?? null, p_limit: 100 }),
  markRead: (ids?: number[]) => rpc<number>('mark_notifications_read', { p_ids: ids ?? null }),

  // staff
  staffList: (filters: Filters, page = 1, pageSize = 25, sort = 'received_desc') =>
    rpc<StaffList>('staff_grievance_list', { p_filters: filters, p_page: page, p_page_size: pageSize, p_sort: sort }),
  staffDetail: (id: string) => rpc<StaffDetail>('staff_grievance_detail', { p_id: id }),
  officerHome: () => rpc<OfficerHome>('officer_home'),
  dashboard: async (filters: Filters): Promise<DashboardStats> => {
    const [stats, byGender] = await Promise.all([
      rpc<DashboardStats>('dashboard_stats', { p_filters: filters }),
      rpc<DashboardStats['by_gender'] | null>('dashboard_gender', { p_filters: filters }).catch(() => null),  // older databases
    ]);
    return { ...stats, by_gender: byGender ?? [] };
  },
  exportRows: (filters: Filters) => rpc<Record<string, unknown>[]>('export_grievances', { p_filters: filters }),
  submitAssisted: (p: Record<string, unknown>) => rpc<SubmitResult>('submit_grievance_assisted', { p }),

  assign: (id: string, officerId: string, reason?: string) => rpc<void>('assign_grievance', { p_id: id, p_officer: officerId, p_reason: reason ?? null }),
  changeStatus: (id: string, status: string, note?: string, visible = true) =>
    rpc<void>('change_grievance_status', { p_id: id, p_status: status, p_note: note ?? null, p_visible_to_complainant: visible }),
  addComment: (id: string, body: string, visibility: 'internal' | 'complainant') =>
    rpc<number>('add_grievance_comment', { p_id: id, p_body: body, p_visibility: visibility }),
  addAction: (id: string, description: string, type = 'action', date?: string) =>
    rpc<number>('add_grievance_action', { p_id: id, p_description: description, p_action_type: type, p_action_date: date ?? null }),
  triage: (id: string, p: Record<string, unknown>) => rpc<void>('update_grievance_triage', { p_id: id, p }),
  resolve: (id: string, details: string, publicSummary?: string) =>
    rpc<void>('resolve_grievance', { p_id: id, p_details: details, p_public_summary: publicSummary ?? null }),
  requestAck: (id: string) => rpc<void>('request_acknowledgement', { p_id: id }),
  recordAck: (id: string, response: 'acknowledged' | 'disputed', reason: string | null, channel: string) =>
    rpc<void>('record_acknowledgement', { p_id: id, p_response: response, p_reason: reason, p_channel: channel }),
  amendText: (id: string, field: string, value: string, reason: string) =>
    rpc<void>('amend_grievance_text', { p_id: id, p_field: field, p_value: value, p_reason: reason }),
  requestArchive: (id: string, reason: string) => rpc<void>('request_grievance_archive', { p_id: id, p_reason: reason }),
  archive: (id: string, reason: string) => rpc<void>('archive_grievance', { p_id: id, p_reason: reason }),
  restore: (id: string) => rpc<void>('restore_grievance', { p_id: id }),
  hardDelete: (id: string, confirm: string) => rpc<void>('hard_delete_grievance', { p_id: id, p_confirm_tracking_id: confirm }),
  resolveFlag: (flagId: number, resolution: string) => rpc<void>('resolve_grievance_flag', { p_flag_id: flagId, p_resolution: resolution }),

  listStaff: () => rpc<{ id: string; full_name: string; job_title: string | null; roles: string[]; is_active: boolean }[]>('list_staff'),
  codes: () => rpc<SubmissionCode[]>('list_submission_codes', { p_include_inactive: true }),
  createCode: (p: Record<string, unknown>) => rpc<SubmissionCode>('create_submission_code', { p }),
  /** Super Admin "Act as": a view-only session for another person (act-as Edge Function). */
  async actAs(target: string): Promise<{ access_token: string; refresh_token: string; full_name: string; roles: string[] }> {
    const { data, error } = await supabase.functions.invoke('act-as', { body: { target } });
    if (error) throw await functionError(error, 'act_as_failed');
    return data as { access_token: string; refresh_token: string; full_name: string; roles: string[] };
  },
  endActAs: () => rpc<void>('act_as_end'),
  staffEmailDomains: () => rpc<string[]>('staff_email_domains'),
  updateCode: (id: string, p: Record<string, unknown>) => rpc<unknown>('update_submission_code', { p_id: id, p }),
  replyToGrievance: (id: string, body: string) => rpc<number>('reply_to_grievance', { p_id: id, p_body: body }),
  releaseCode: (id: string) => rpc<unknown>('release_submission_code', { p_id: id }),
  deactivateCode: (id: string, reason?: string) => rpc<unknown>('deactivate_submission_code', { p_id: id, p_reason: reason ?? null }),

  users: (filters: { kind?: 'all' | 'staff' | 'members'; q?: string }) => rpc<UserRow[]>('list_users', { p_filters: filters }),
  setRoles: (userId: string, roles: string[]) => rpc<void>('admin_set_user_roles', { p_user: userId, p_roles: roles }),
  setActive: (userId: string, active: boolean) => rpc<void>('admin_set_user_active', { p_user: userId, p_active: active }),
  setScopes: (officerId: string, scopes: unknown[]) => rpc<void>('admin_set_officer_scopes', { p_officer: officerId, p_scopes: scopes }),
  updateProfile: (userId: string, p: Record<string, unknown>) => rpc<void>('admin_update_profile', { p_user: userId, p }),
  audit: (filters: Record<string, unknown>, page = 1) => rpc<{ total: number; rows: AuditRow[] }>('list_audit_logs', { p_filters: filters, p_page: page, p_page_size: 50 }),
  settings: () => rpc<{ key: string; value: unknown; description: string | null; is_public: boolean; updated_at: string }[]>('list_settings'),
  updateSetting: (key: string, value: unknown) => rpc<void>('update_setting', { p_key: key, p_value: value }),

  // Both run inside the database (no server functions to deploy).
  createStaffUser: (p: { email: string; full_name: string; job_title?: string; roles: string[]; password: string }) =>
    rpc<{ id: string }>('admin_create_staff', { p }),
  resetMemberPin: (userId: string) => rpc<{ pin: string }>('admin_reset_member_pin', { p_user: userId }),

  // Staff invitations by email
  inviteStaff: (p: { email: string; full_name: string; job_title?: string; roles: string[]; scopes?: unknown[] }) =>
    rpc<{ id: string; email: string }>('admin_invite_staff', { p }),
  invitations: () => rpc<StaffInvitation[]>('list_staff_invitations'),
  cancelInvitation: (id: string) => rpc<void>('admin_cancel_invitation', { p_id: id }),
  /** Ask Supabase to email the sign-in link (after the invitation is recorded). */
  async sendInviteEmail(email: string) {
    const { error } = await mailer.auth.signInWithOtp({
      email, options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/` },
    });
    if (error) throw toAppError(error);
  },
  /** AI rewording of a resolution note (server function; the key never reaches the app). */
  complainantDetails: (id: string) => rpc<ComplainantDetails | null>('complainant_details', { p_grievance: id }),
  /** Registration: text a 6-digit code to the number (phone-otp Edge Function). */
  async sendPhoneCode(phone: string): Promise<void> {
    const { error } = await supabase.functions.invoke('phone-otp', { body: { action: 'send', phone } });
    if (error) throw await functionError(error, 'sms_not_configured');
  },
  async verifyPhoneCode(phone: string, code: string): Promise<{ ok: boolean; error?: string; tries_left?: number }> {
    const { data, error } = await supabase.functions.invoke('phone-otp', { body: { action: 'verify', phone, code } });
    if (error) throw await functionError(error, 'otp_failed');
    return data as { ok: boolean; error?: string; tries_left?: number };
  },
  async polishResolution(text: string): Promise<string> {
    const { data, error } = await supabase.functions.invoke('polish-resolution', { body: { text } });
    if (error) {
      let key = 'ai_not_configured';
      try { const b = await (error as { context?: Response }).context?.json(); if (b?.error) key = b.error; } catch { /* not deployed */ }
      throw new AppError(key);
    }
    return (data as { text: string }).text;
  },
  async setMyPassword(password: string) {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw toAppError(error);
    await rpc<void>('complete_password_setup');
  },

  communityOfficers: () => rpc<CommunityPeople[]>('list_community_officers'),
  responsibilities: () => rpc<TypeResponsibility[]>('list_responsibilities'),
  addResponsibility: (officerId: string, scope: Scope) =>
    rpc<{ label: string; picked_up: number }>('admin_add_responsibility', { p_officer: officerId, p_scope: scope }),
  removeResponsibility: (officerId: string, scope: Scope) =>
    rpc<{ label: string; handed_over: number; unassigned: number }>('admin_remove_responsibility', { p_officer: officerId, p_scope: scope }),
  setCommunityOfficer: (communityId: string, officerId: string, reassignOpen: boolean) =>
    rpc<{ reassigned: number }>('admin_set_community_officer', { p_community: communityId, p_officer: officerId, p_reassign_open: reassignOpen }),
  clearCommunityOfficer: (communityId: string) => rpc<void>('admin_clear_community_officer', { p_community: communityId }),

  // master data tables (RLS: masterdata.manage for writes)
  table: (name: string) => supabase.from(name),
};

/** Turns an Edge Function failure into a plain-language error (offline, or the function's own error key). */
async function functionError(error: unknown, fallback: string): Promise<AppError> {
  const ctx = (error as { context?: Response }).context;
  if (!ctx || typeof ctx.json !== 'function') return navigator.onLine ? new AppError(fallback) : new AppError('network');
  try { const b = await ctx.json(); if (b?.error) return new AppError(b.error); } catch { /* not deployed */ }
  return new AppError(fallback);
}
