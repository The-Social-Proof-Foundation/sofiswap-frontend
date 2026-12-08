'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  accountNeedsBackup,
  backUpWithPasskey,
  pickQuizPositions,
  quizAnswersMatch,
  readAccountBackup,
  recordVerifiedBackup,
  subscribeAccountBackupRequests,
  type AccountBackupRequest,
  type AccountBackupState,
} from '@/lib/account/backup'
import { MYSOCIAL_AUTH_BROADCAST_SESSION_EVENT, getMySocialAuthOrNull } from '@/lib/mysocial-auth-client'
import { canUseAccountPasskey } from '@/lib/wallet-vault/passkey'

const QUIZ_WORDS = 3

/**
 * Blocks the app until the signed-in social account has a verified backup (passkey round trip or
 * confirmed phrase), and stops a sign-out that would drop the only copy of the phrase.
 */
export function SecureAccountPrompt() {
  const [request, setRequest] = useState<AccountBackupRequest | null>(null)
  const [state, setState] = useState<AccountBackupState | null>(null)
  const [step, setStep] = useState<'passkey' | 'phrase' | 'confirm'>('passkey')
  const [quiz, setQuiz] = useState<number[]>([])
  const [answers, setAnswers] = useState<string[]>([])
  const [wroteItDown, setWroteItDown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const checking = useRef(false)

  const open = useCallback(async (next: AccountBackupRequest) => {
    const current = await readAccountBackup().catch(() => null)
    if (!accountNeedsBackup(current)) {
      if (next.reason === 'signOut') next.proceed()
      return
    }
    setState(current)
    setStep(canUseAccountPasskey() ? 'passkey' : 'phrase')
    setWroteItDown(false)
    setError(null)
    setRequest(next)
  }, [])

  const check = useCallback(async () => {
    if (checking.current) return
    checking.current = true
    try {
      await open({ reason: 'required' })
    } finally {
      checking.current = false
    }
  }, [open])

  useEffect(() => {
    void check()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check()
    }
    const offAuth = getMySocialAuthOrNull()?.onAuthStateChange(() => void check())
    window.addEventListener(MYSOCIAL_AUTH_BROADCAST_SESSION_EVENT, check)
    document.addEventListener('visibilitychange', onVisible)
    const unsubscribe = subscribeAccountBackupRequests((next) => void open(next))
    return () => {
      offAuth?.()
      window.removeEventListener(MYSOCIAL_AUTH_BROADCAST_SESSION_EVENT, check)
      document.removeEventListener('visibilitychange', onVisible)
      unsubscribe()
    }
  }, [check, open])

  const finish = () => {
    const done = request
    setRequest(null)
    setState(null)
    if (done?.reason === 'signOut') done.proceed()
  }

  const run = async (action: () => Promise<void>, fallbackError: string) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      toast.success('Your account is secured')
      finish()
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackError)
    } finally {
      setBusy(false)
    }
  }

  const startQuiz = () => {
    if (!state) return
    const positions = pickQuizPositions(state.mnemonic.trim().split(/\s+/).length, QUIZ_WORDS)
    setQuiz(positions)
    setAnswers(positions.map(() => ''))
    setError(null)
    setStep('confirm')
  }

  const confirmPhrase = () => {
    if (!state) return
    if (!quizAnswersMatch(state.mnemonic, quiz, answers)) {
      setError("Those words don't match your recovery phrase. Check what you wrote down.")
      return
    }
    void run(() => recordVerifiedBackup(state, 'phrase'), 'Your backup was not confirmed. Try again.')
  }

  const signingOut = request?.reason === 'signOut'
  const passkeyAvailable = canUseAccountPasskey()
  const words = state?.mnemonic.trim().split(/\s+/) ?? []

  return (
    <Dialog open={Boolean(request && state)} onOpenChange={(next) => !next && signingOut && setRequest(null)}>
      <DialogContent
        className={`max-w-[26rem] gap-0 p-0 ${signingOut ? '' : '[&>button:last-child]:hidden'}`}
        onEscapeKeyDown={(event) => !signingOut && event.preventDefault()}
        onPointerDownOutside={(event) => !signingOut && event.preventDefault()}
        onInteractOutside={(event) => !signingOut && event.preventDefault()}
      >
        <DialogHeader className="space-y-2 px-6 pb-4 pt-6 text-left">
          <DialogTitle className="text-xl tracking-tight">
            {step === 'confirm'
              ? 'Confirm your recovery phrase'
              : step === 'phrase'
                ? 'Write down your recovery phrase'
                : 'Secure your account'}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            {signingOut
              ? 'This browser holds the only copy of your recovery phrase. Back it up before you sign out, or you could lose your account.'
              : step === 'confirm'
                ? 'Enter these words from your recovery phrase to confirm you saved it.'
                : step === 'phrase'
                  ? 'These 12 words are the key to your MySocial account on any device. Anyone with them controls your account, so keep them offline.'
                  : 'Google or Apple signs you in. Save a MySocial passkey so you can always recover your account key, on any device.'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 px-6 pb-6">
          {error ? <p className="text-xs text-red-500">{error}</p> : null}
          {step === 'passkey' ? (
            <>
              <Button
                type="button"
                className="w-full"
                disabled={busy}
                onClick={() => state && void run(() => backUpWithPasskey(state), 'The passkey was not saved.')}
              >
                <Fingerprint className="mr-2 h-4 w-4" />
                {busy ? 'Saving…' : 'Save passkey'}
              </Button>
              <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => setStep('phrase')}>
                Write down recovery phrase instead
              </Button>
            </>
          ) : step === 'confirm' ? (
            <>
              {quiz.map((position, i) => (
                <label key={position} className="grid gap-1 text-sm">
                  Word #{position + 1}
                  <Input
                    value={answers[i] ?? ''}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={busy}
                    onChange={(event) => {
                      const next = [...answers]
                      next[i] = event.target.value
                      setAnswers(next)
                    }}
                  />
                </label>
              ))}
              <Button
                type="button"
                className="w-full"
                disabled={busy || answers.some((answer) => !answer.trim())}
                onClick={confirmPhrase}
              >
                {busy ? 'Confirming…' : 'Confirm'}
              </Button>
              <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={() => setStep('phrase')}>
                Show the phrase again
              </Button>
            </>
          ) : (
            <>
              <ol className="grid grid-cols-3 gap-2 rounded-lg border p-3 font-mono text-sm">
                {words.map((word, i) => (
                  <li key={i} className="flex gap-1.5">
                    <span className="w-5 text-right opacity-50">{i + 1}</span>
                    <span>{word}</span>
                  </li>
                ))}
              </ol>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={wroteItDown} onCheckedChange={(checked) => setWroteItDown(checked === true)} />
                I wrote these 12 words down
              </label>
              <Button type="button" className="w-full" disabled={!wroteItDown} onClick={startQuiz}>
                Next
              </Button>
              {passkeyAvailable ? (
                <Button type="button" variant="outline" className="w-full" onClick={() => setStep('passkey')}>
                  Save a passkey instead
                </Button>
              ) : null}
            </>
          )}
          {signingOut ? (
            <Button
              type="button"
              variant="ghost"
              className="w-full text-red-500"
              disabled={busy}
              onClick={() => {
                const done = request
                setRequest(null)
                setState(null)
                done?.proceed()
              }}
            >
              Sign out anyway
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
