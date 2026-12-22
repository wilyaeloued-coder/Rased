import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const DEFAULT_SUPABASE_URL = 'https://crswpttxqxrgnwarkpwj.supabase.co';
export const ATTACHMENTS_BUCKET = 'rased-attachments';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_SUPABASE_URL;
const rawPublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() || '';

export const SUPABASE_URL = rawUrl.replace(/\/+$/, '');
export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    rawPublishableKey &&
    rawPublishableKey !== 'YOUR_PUBLISHABLE_KEY'
);

/**
 * Central Supabase client (browser-safe Publishable Key only).
 * Returns null if VITE_SUPABASE_PUBLISHABLE_KEY is not configured yet.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, rawPublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'rasd_eloued_supabase_auth',
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    })
  : null;

export function requireSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'لم يتم ضبط مفتاح الاتصال بقاعدة البيانات (VITE_SUPABASE_PUBLISHABLE_KEY).'
    );
  }
  return supabase;
}

export async function testSupabaseConnection(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from('field_records')
      .select('id', { head: true, count: 'exact' })
      .limit(1);
    return !error;
  } catch {
    return false;
  }
}
