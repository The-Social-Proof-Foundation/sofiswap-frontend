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
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-muted-foreground">
        <button
          type="button"
          className="inline-flex items-center gap-2 transition-colors hover:text-primary disabled:opacity-60"
          disabled={busy}
          onClick={measure}
        >
          <Timer size={17} />
          {busy ? 'Measuring…' : 'Check latency'}
        </button>
        <output>{result}</output>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">
        Measures market data latency only.
      </p>
    </div>
  );
}
