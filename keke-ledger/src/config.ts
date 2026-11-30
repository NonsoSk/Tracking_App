/** Rename the app here. */
export const APP_NAME = 'Keke Ledger';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as
  | string
  | undefined;

/**
 * Online mode needs a Supabase project (see README). Without one, the app keeps
 * everything on the phone it runs on. The "preview" build is always on-device.
 */
export const CLOUD = import.meta.env.MODE !== 'preview' && Boolean(url && key);
export const SUPABASE_URL = url ?? '';
export const SUPABASE_KEY = key ?? '';

/** The preview build runs inside a sandboxed page where service workers are unavailable. */
export const IS_PREVIEW_BUILD = import.meta.env.MODE === 'preview';
