'use client';

import { signOutWithBackupCheck } from '@/lib/account/backup';
import type { Signer } from '@socialproof/myso/cryptography';
import {
  RateLimitError,
  SessionRevokedError,
  type Session,
} from '@socialproof/mysocial-auth';
import { useCallback, useEffect, useState } from 'react';

import {
  getMySocialAuthOrNull,
  isMySocialAuthConfigured,
  MYSOCIAL_AUTH_BROADCAST_SESSION_EVENT,
} from '@/lib/mysocial-auth-client';
import { resolveDisplayAddress } from '@/lib/mysocial-oauth-utils';
import {
  clearAllWalletSigningKeys,
  loadWalletSigningKeypair,
} from '@/lib/mysocial-wallet-signing-storage';
import { SocialAccountSigner } from '@/lib/account/account-signer';
import { clearStoredAccount, readStoredAccount } from '@/lib/account/social-account';
import {
  PopupBlockedError,
  signInWithZkLoginPopup,
  startZkLoginRedirect,
  type ZkSignInProvider,
} from '@/lib/zklogin/login';
import { clearZkLoginSession } from '@/lib/zklogin/session';
import { clearGraphqlProfileCacheForPrefix } from '@/lib/graphql-profile-cache';
import { clearTradeGateOkForPrefix } from '@/lib/trade-platform-gate-storage';
import {
  SOFISWAP_SELECTED_NETWORK_CHANGE_EVENT,
} from '@/lib/network-utils';

/**
 * Mobile, tablet, and coarse-pointer environments should use full-page redirect (no OAuth popup).
 */
export function shouldUseRedirect(): boolean {
  if (typeof window === 'undefined') return false;
  if (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent
    )
  ) {
    return true;
  }
  // iPadOS 13+ desktop mode: MacIntel + touch
  const maxTouchPoints =
    (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints ?? 0;
  if (navigator.platform === 'MacIntel' && maxTouchPoints > 1) {
    return true;
  }
  if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  const ud = (
    navigator as Navigator & { userAgentData?: { mobile?: boolean } }
  ).userAgentData;
  if (ud?.mobile) return true;
  return false;
}

/**
 * Set `NEXT_PUBLIC_MYSOCIAL_AUTH_USE_POPUP=false` to always use redirect (e.g. strict COOP / SES).
 * Default: popup on desktop when `shouldUseRedirect()` is false; redirect on mobile/tablet.
 */
function mySocialAuthForceRedirect(): boolean {
  return process.env.NEXT_PUBLIC_MYSOCIAL_AUTH_USE_POPUP === 'false';
}

export function useMySocialAuth() {
  const [session, setSession] = useState<Session | null>(null);
  const [displayAddress, setDisplayAddress] = useState<string | null>(null);
  /** Signs as the session's address: the multisig social account, or a phrase account's key. */
  const [keypair, setKeypair] = useState<Signer | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const configured = isMySocialAuthConfigured();

  const syncSession = useCallback(async () => {
    const auth = getMySocialAuthOrNull();
    if (!auth) {
      setSession(null);
      setDisplayAddress(null);
      setKeypair(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setRateLimited(false);
    setAuthError(null);

    try {
      const s = await auth.getSession();
      setSession(s);

      if (!s) {
        setDisplayAddress(null);
        setKeypair(null);
        return;
      }

      const addr = resolveDisplayAddress(s);

      if (!addr) {
        setDisplayAddress(null);
        setKeypair(null);
        return;
      }
      setDisplayAddress(addr);

      /**
       * Google/Apple sessions sign as the multisig social account {zkLogin, phrase}. Phrase
       * (Create/Import wallet) sessions sign with the key the auth popup handed to this tab.
       */
      const account = readStoredAccount();
      if (account?.kind === 'social' && account.address === addr.toLowerCase()) {
        setKeypair(new SocialAccountSigner(account));
        return;
      }
      const kp = loadWalletSigningKeypair(addr);
      setKeypair(kp);
      if (!kp) {
        console.warn(
          '[useMySocialAuth] signed in without a signer on this tab. Sign out and sign in again to trade.'
        );
      }
    } catch (e) {
      if (e instanceof SessionRevokedError) {
        const a = getMySocialAuthOrNull();
        await a?.signOut().catch(() => {});
        setSession(null);
        setDisplayAddress(null);
        setKeypair(null);
      } else if (e instanceof RateLimitError) {
        setRateLimited(true);
      } else {
        setAuthError(e instanceof Error ? e.message : 'Auth sync failed');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const auth = getMySocialAuthOrNull();
    if (!auth) {
      setIsLoading(false);
      return;
    }
    void syncSession();
    const off = auth.onAuthStateChange(() => {
      void syncSession();
    });
    const onBroadcast = () => void syncSession();
    const onNetworkChange = () => void syncSession();
    window.addEventListener(MYSOCIAL_AUTH_BROADCAST_SESSION_EVENT, onBroadcast);
    window.addEventListener(SOFISWAP_SELECTED_NETWORK_CHANGE_EVENT, onNetworkChange);
    return () => {
      off();
      window.removeEventListener(MYSOCIAL_AUTH_BROADCAST_SESSION_EVENT, onBroadcast);
      window.removeEventListener(SOFISWAP_SELECTED_NETWORK_CHANGE_EVENT, onNetworkChange);
    };
  }, [syncSession]);

  const signIn = useCallback(
    async (provider: ZkSignInProvider = 'none') => {
      if (!getMySocialAuthOrNull()) throw new Error('MySocial Auth is not configured');
      setIsSigningIn(true);
      setAuthError(null);
      try {
        if (shouldUseRedirect() || mySocialAuthForceRedirect()) {
          await startZkLoginRedirect(provider);
          return;
        }

        try {
          await signInWithZkLoginPopup(provider);
          await syncSession();
        } catch (e) {
          if (e instanceof PopupBlockedError) {
            await startZkLoginRedirect(provider);
            return;
          }
          setAuthError(e instanceof Error ? e.message : 'Sign-in failed');
          throw e;
        }
      } finally {
        setIsSigningIn(false);
      }
    },
    [syncSession]
  );

  const finishSignOut = useCallback(async (options?: { redirectTo?: string }) => {
    const auth = getMySocialAuthOrNull();
    if (auth) {
      await auth.signOut().catch(() => {});
    }
    clearAllWalletSigningKeys();
    clearStoredAccount();
    clearZkLoginSession();
    clearTradeGateOkForPrefix();
    clearGraphqlProfileCacheForPrefix();
    setSession(null);
    setDisplayAddress(null);
    setKeypair(null);
    if (typeof window !== 'undefined') {
      if (options?.redirectTo) {
        window.location.assign(options.redirectTo);
      } else {
        window.location.reload();
      }
    }
  }, []);

  const signOut = useCallback(async (options?: { redirectTo?: string }) => {
    await signOutWithBackupCheck(() => void finishSignOut(options));
  }, [finishSignOut]);

  return {
    isConfigured: configured,
    session,
    displayAddress,
    keypair,
    isAuthenticated: Boolean(session && displayAddress),
    isLoading,
    isSigningIn,
    rateLimited,
    authError,
    signIn,
    signOut,
    syncSession,
  };
}
