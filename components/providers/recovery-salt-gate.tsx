'use client';

import { useSyncExternalStore } from 'react';

import { RecoverySaltPrompt } from '@/components/providers/recovery-salt-prompt';
import { recoverySaltPromptOpen, subscribeRecoverySaltPrompt } from '@/lib/zklogin/recovery-salt';

/** Shows the zkLogin recovery-salt choice while a first sign-in is waiting on it. */
export function RecoverySaltGate() {
  const open = useSyncExternalStore(subscribeRecoverySaltPrompt, recoverySaltPromptOpen, () => false);
  return open ? <RecoverySaltPrompt /> : null;
}
