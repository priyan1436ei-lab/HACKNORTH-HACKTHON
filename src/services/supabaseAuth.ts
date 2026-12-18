// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
/**
 * src/services/supabaseAuth.ts
 * Frontend Supabase auth helpers for DevMind Studio.
 *
 * Supports:
 *  - Email/password sign-up & sign-in
 *  - Google & GitHub OAuth (PKCE)
 *  - Dynamic runtime Supabase project configuration (.env or UI settings)
 *  - Session persistence & token refresh
 */

import {
  clearSupabaseClientConfig,
  configureSupabaseClient,
  getSupabaseClient,
  getSupabaseConfig,
  isSupabaseConfigured,
} from '../supabase';
import type { User, Session, AuthError, SupabaseClient } from '@supabase/supabase-js';

export type { User as SupabaseUser, Session as SupabaseSession };
export {
  clearSupabaseClientConfig,
  configureSupabaseClient,
  getSupabaseConfig,
  isSupabaseConfigured,
};

function requireSupabaseClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase auth is not configured. Enter your Supabase Project URL and Anon Key, or set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.'
    );
  }
  return client;
}

// ── Core helpers ──────────────────────────────────────────────────────────────

export async function supabaseSignUp(opts: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<{ user: User; session: Session | null }> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.signUp({
    email: opts.email,
    password: opts.password,
    options: {
      emailRedirectTo: getOAuthRedirectUrl(),
      data: {
        full_name: opts.displayName ?? opts.email.split('@')[0],
      },
    },
  });
  if (error) throw toReadableError(error);
  if (!data.user) throw new Error('Sign-up succeeded but no user was returned.');
  return { user: data.user, session: data.session };
}

export async function supabaseSignIn(opts: {
  email: string;
  password: string;
}): Promise<{ user: User; session: Session }> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: opts.email,
    password: opts.password,
  });
  if (error) throw toReadableError(error);
  if (!data.user || !data.session) throw new Error('Sign-in failed — no session returned.');
  return { user: data.user, session: data.session };
}

export async function supabaseSignInWithGoogle(): Promise<void> {
  const client = requireSupabaseClient();
  const redirectTo = getOAuthRedirectUrl();
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: false,
      queryParams: {
        prompt: 'login',
      },
    },
  });
  if (error) throw toReadableError(error);
}

export async function supabaseSignInWithGitHub(): Promise<void> {
  const client = requireSupabaseClient();
  const redirectTo = getOAuthRedirectUrl();
  const { error } = await client.auth.signInWithOAuth({
    provider: 'github',
    options: {
      redirectTo,
      skipBrowserRedirect: false,
    },
  });
  if (error) throw toReadableError(error);
}

export async function supabaseSignOut(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  const { error } = await client.auth.signOut();
  if (error) throw toReadableError(error);
}

export async function getSupabaseSession(): Promise<Session | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getSession();
  return data.session ?? null;
}

export async function getSupabaseUser(): Promise<User | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getUser();
  return data.user ?? null;
}

export function onSupabaseAuthStateChange(
  callback: (user: User | null, session: Session | null) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ?? null, session);
  });
  return () => listener.subscription.unsubscribe();
}

export async function handleSupabaseOAuthCallback(): Promise<{ user: User; session: Session } | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error || !data.session) return null;
  return { user: data.session.user, session: data.session };
}

export async function supabaseResetPassword(email: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: getOAuthRedirectUrl(),
  });
  if (error) throw toReadableError(error);
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function getOAuthRedirectUrl(): string {
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    return 'devmind://auth/callback';
  }
  return `${window.location.origin}/`;
}

function toReadableError(err: AuthError): Error {
  const map: Record<string, string> = {
    'Invalid login credentials': 'Incorrect email or password. Please try again.',
    'Email not confirmed':
      'Please check your email and click the confirmation link before signing in.',
    'User already registered': 'An account with this email already exists. Try signing in.',
    'Password should be at least 6 characters': 'Password must be at least 6 characters.',
    'Signup is disabled': 'Email sign-up is disabled in your Supabase Auth settings.',
    'Unsupported provider':
      'This OAuth provider is not enabled in your Supabase Dashboard → Authentication → Providers.',
    'Failed to fetch':
      'Unable to reach your Supabase URL. Verify the Project URL and your internet connection.',
  };
  const readable = Object.entries(map).find(([k]) => err.message.includes(k))?.[1];
  return new Error(readable ?? err.message ?? 'Authentication failed.');
}
