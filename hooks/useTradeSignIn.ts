'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import { useNetwork } from '@/lib/network-provider';
import { LoginNetworkError } from '@/lib/zklogin/session';
import type { useMySocialAuth } from './useMySocialAuth';

export function useTradeSignIn(signIn: ReturnType<typeof useMySocialAuth>['signIn']) {
  const { currentNetwork, changeNetwork } = useNetwork();
  return useCallback(() => {
    const callback = process.env.NEXT_PUBLIC_MYSOCIAL_AUTH_REDIRECT_URI;
    if (process.env.NODE_ENV === 'development' && callback && URL.canParse(callback)) {
      const target = new URL(callback);
      if (target.hostname === 'localhost' && ['localhost', '127.0.0.1'].includes(location.hostname)
          && target.origin !== location.origin) {
        toast.error(`MySocial sign-in requires ${target.origin}. Start SofiSwap with npm run dev.`);
        return;
      }
    }
    void signIn('none').catch((error) => {
      if (error instanceof LoginNetworkError && currentNetwork === 'localnet') {
        toast.error(error.message, {
          description: 'Start your local node or switch to MySocial testnet and sign in again.',
          action: { label: 'Switch to testnet', onClick: () => changeNetwork('testnet') },
          duration: 10000,
        });
        return;
      }
      toast.error(error instanceof Error ? error.message : 'MySocial sign-in failed.');
    });
  }, [changeNetwork, currentNetwork, signIn]);
}
