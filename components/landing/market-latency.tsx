'use client';

import { useState } from 'react';
import { Timer } from 'lucide-react';
import { getClientSelectedNetwork, NETWORK_LABELS } from '@/lib/network-utils';
import { fetchOrderbookIndexerPools } from '@/lib/orderbook-indexer/pools';

export function MarketLatency() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  async function measure() {
    setBusy(true);
    setResult('');
    try {
      const network = getClientSelectedNetwork();
      const signal = AbortSignal.timeout(8000);
      const start = performance.now();
      const response = await fetchOrderbookIndexerPools({ network, signal });
      if (!response.ok) throw new Error();
      setResult(`${NETWORK_LABELS[network]} ${Math.round(performance.now() - start)} ms`);
    } catch {
      setResult('Market data unavailable. Try again later.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3 border-t border-foreground/10 pt-3">
      <div className="flex flex-wrap items-center gap-3 text-sm font-bold text-primary">
        <button
          type="button"
          className="inline-flex items-center gap-2 hover:underline disabled:opacity-60"
          disabled={busy}
          onClick={measure}
        >
          <Timer size={17} />
          {busy ? 'Measuring…' : 'Check latency'}
        </button>
        <output>{result}</output>
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        Market data round trip in ms. Execution times vary.
      </p>
    </div>
  );
}
