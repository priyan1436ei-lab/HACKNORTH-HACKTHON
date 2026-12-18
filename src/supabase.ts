// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

const ENV_SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const ENV_SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

const STORAGE_URL_KEY = 'devmind_supabase_url';
const STORAGE_ANON_KEY = 'devmind_supabase_anon_key';

function isValidHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getSupabaseConfig(): {
  url: string;
  anonKey: string;
  source: 'env' | 'localStorage' | 'none';
} {
  if (ENV_SUPABASE_URL && ENV_SUPABASE_ANON_KEY && isValidHttpUrl(ENV_SUPABASE_URL)) {
    return { url: ENV_SUPABASE_URL, anonKey: ENV_SUPABASE_ANON_KEY, source: 'env' };
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const savedUrl = (window.localStorage.getItem(STORAGE_URL_KEY) ?? '').trim();
      const savedKey = (window.localStorage.getItem(STORAGE_ANON_KEY) ?? '').trim();
      if (savedUrl && savedKey && isValidHttpUrl(savedUrl)) {
        return { url: savedUrl, anonKey: savedKey, source: 'localStorage' };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { url: '', anonKey: '', source: 'none' };
}

export function isSupabaseConfigured(): boolean {
  const cfg = getSupabaseConfig();
  return Boolean(cfg.url && cfg.anonKey);
}

let cachedKey = '';
let cachedClient: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) {
    cachedKey = '';
    cachedClient = null;
    return null;
  }
  const cacheSig = `${cfg.url}::${cfg.anonKey}`;
  if (cachedClient && cachedKey === cacheSig) {
    return cachedClient;
  }
  cachedKey = cacheSig;
  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: typeof window !== 'undefined' && window.location.protocol !== 'file:',
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
    },
  });
  return cachedClient;
}

export function configureSupabaseClient(url: string, anonKey: string): SupabaseClient {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  if (!isValidHttpUrl(cleanUrl)) {
    throw new Error('Please enter a valid Supabase Project URL (e.g. https://your-project.supabase.co).');
  }
  if (!cleanKey || cleanKey.length < 20) {
    throw new Error('Please enter a valid Supabase Anon / Publishable Key.');
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_URL_KEY, cleanUrl);
    window.localStorage.setItem(STORAGE_ANON_KEY, cleanKey);
  }
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Failed to initialize Supabase client.');
  }
  return client;
}

export function clearSupabaseClientConfig(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_URL_KEY);
      window.localStorage.removeItem(STORAGE_ANON_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  cachedKey = '';
  cachedClient = null;
}

export const supabase: SupabaseClient | null = getSupabaseClient();

export type SupabaseUser = User;
