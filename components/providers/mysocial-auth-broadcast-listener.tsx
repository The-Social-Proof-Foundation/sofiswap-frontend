'use client';

import { useEffect } from 'react';

import { MYSOCIAL_AUTH_BROADCAST_CHANNEL } from '@/lib/mysocial-auth-client';

export const MYSOCIAL_AUTH_BROADCAST_ERROR_EVENT = 'mysocial-auth-broadcast-error';

/**
 * Relays `MYSOCIAL_AUTH_ERROR` from BroadcastChannel `mysocial-auth` (popup fallback from
 * `/auth/callback`) as a window event.
 */
export function MySocialAuthBroadcastListener() {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
      return;
    }

    const channel = new BroadcastChannel(MYSOCIAL_AUTH_BROADCAST_CHANNEL);

    channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || !('type' in data)) return;
      const msg = data as { type?: string; error?: string };

      // Results are consumed by the popup sign-in itself (lib/zklogin/login.ts), which proves
      // zkLogin and binds the multisig account before storing a session. Never store one here.
      if (msg.type === 'MYSOCIAL_AUTH_RESULT') return;

      if (msg.type === 'MYSOCIAL_AUTH_ERROR') {
        window.dispatchEvent(
          new CustomEvent(MYSOCIAL_AUTH_BROADCAST_ERROR_EVENT, {
            detail: msg,
          })
        );
      }
    };

    return () => channel.close();
  }, []);

  return null;
}
