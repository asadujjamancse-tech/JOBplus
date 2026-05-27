/**
 * useAuth — authentication state hook.
 * Wraps Supabase auth state for use throughout the app.
 * Returns user, session, loading state, and auth methods.
 *
 * Uses the singleton Supabase browser client from @/lib/supabase/client.
 * Auth state is kept in sync with Supabase's onAuthStateChange listener;
 * the subscription is cleaned up when the consuming component unmounts.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createClient,
  type Session,
  type User,
  type AuthError,
} from "@supabase/supabase-js";

// ─── Supabase client ──────────────────────────────────────────────────────────

/**
 * Browser-side Supabase client.
 * In a real app this would be imported from `@/lib/supabase/client` to
 * share a single instance.  Created inline here so the hook is self-contained.
 */
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""
);

// ─── Types ────────────────────────────────────────────────────────────────────

interface SignInCredentials {
  email: string;
  password: string;
}

interface SignUpCredentials extends SignInCredentials {
  fullName?: string;
}

interface AuthState {
  /** The currently authenticated user, or null when signed out. */
  user: User | null;
  /** The current Supabase session (contains access + refresh tokens). */
  session: Session | null;
  /** True while the initial auth state is being resolved. */
  isLoading: boolean;
  /** Sign in with email and password. Throws on failure. */
  signIn: (credentials: SignInCredentials) => Promise<void>;
  /** Sign up with email, password, and optional display name. Throws on failure. */
  signUp: (credentials: SignUpCredentials) => Promise<void>;
  /** Initiate Google OAuth sign-in via a redirect. */
  signInWithGoogle: () => Promise<void>;
  /** Sign out the current user and clear the session. */
  signOut: () => Promise<void>;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * Provides authentication state and helper methods for the current user.
 *
 * @example
 * const { user, isLoading, signIn, signOut } = useAuth();
 */
export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // ── Sync with Supabase on mount ────────────────────────────────────────────
  useEffect(() => {
    // Retrieve the initial session (may already be set from a previous visit).
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setIsLoading(false);
    });

    // Subscribe to auth state changes (sign-in, sign-out, token refresh).
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);
      setIsLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // ── Auth methods ───────────────────────────────────────────────────────────

  /** Signs the user in with email/password credentials. */
  const signIn = useCallback(
    async ({ email, password }: SignInCredentials): Promise<void> => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error as AuthError;
    },
    []
  );

  /**
   * Creates a new account and optionally sets a display name.
   * Supabase sends a confirmation email before the session is established.
   */
  const signUp = useCallback(
    async ({ email, password, fullName }: SignUpCredentials): Promise<void> => {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName ?? "",
          },
        },
      });
      if (error) throw error as AuthError;
    },
    []
  );

  /** Redirects to Google for OAuth sign-in.  Supabase handles the callback. */
  const signInWithGoogle = useCallback(async (): Promise<void> => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) throw error as AuthError;
  }, []);

  /** Terminates the current session on both client and Supabase. */
  const signOut = useCallback(async (): Promise<void> => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error as AuthError;
  }, []);

  return {
    user,
    session,
    isLoading,
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
  };
}

export default useAuth;
