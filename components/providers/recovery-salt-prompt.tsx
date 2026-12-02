'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { parseRecoverySalt, submitRecoverySaltChoice } from '@/lib/zklogin/recovery-salt'

export function RecoverySaltPrompt() {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const salt = parseRecoverySalt(value)

  function usePasted() {
    if (!salt) {
      setError('Paste the recovery salt, or the backup file that contains it.')
      return
    }
    submitRecoverySaltChoice({ kind: 'paste', salt })
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-background/70 px-4 backdrop-blur-sm"
      role="dialog"
      aria-labelledby="recovery-salt-title"
    >
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-5">
        <h2 id="recovery-salt-title" className="text-base font-medium text-foreground">
          Recover this wallet
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          This Google account has no salt on the server yet. Paste the backup to open the existing wallet, or start a new one. A new wallet is a different address.
        </p>
        <textarea
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setError(null)
          }}
          rows={5}
          placeholder="Recovery salt"
          className="mt-4 w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
        <div className="mt-4 flex flex-col gap-2">
          <Button type="button" disabled={!salt} onClick={usePasted}>
            Use this salt
          </Button>
          <Button type="button" variant="outline" onClick={() => submitRecoverySaltChoice({ kind: 'new' })}>
            Start a new wallet
          </Button>
        </div>
      </div>
    </div>
  )
}
