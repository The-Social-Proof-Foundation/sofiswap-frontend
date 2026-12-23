'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { OhlcvInterval, TradeCandle } from '@/lib/orderbook-indexer/ohlcv';
import { mergeChartPages } from '@/lib/trade/market-chart';
import { usePolledResource } from './usePolledResource';

import { fetchPricingPage, requestPricing } from '@/lib/trade/pricing-request';

export function usePricingHistory(url: string | null, interval: OhlcvInterval) {
  const load = useCallback(() => requestPricing(url!), [url]);
  const live = usePolledResource(url, load, 30000);
  const [history, setHistory] = useState<{ url: string | null; rows: TradeCandle[] }>({ url, rows: [] });
  const pending = useRef<AbortController | null>(null);
  const stoppedAt = useRef<number | undefined>(undefined);
  const retryAt = useRef(0);

  useEffect(() => {
    stoppedAt.current = undefined;
    retryAt.current = 0;
    setHistory({ url, rows: [] });
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [url]);

  useEffect(() => {
    if (!live.data?.length) return;
    const page = live.data;
    setHistory(prev => {
      // The oldest half-hour in a rolling page may lack its first quarter.
      const skip = interval === '30m' && prev.rows.some(row => row.time === page[0].time);
      return { url, rows: mergeChartPages(prev.rows, skip ? page.slice(1) : page) };
    });
  }, [live.data, url, interval]);

  const data = history.url === url ? history.rows : [];
  const first = Number(data[0]?.time);
  const loadOlder = useCallback(async () => {
    if (!url || !first || pending.current || stoppedAt.current === first || Date.now() < retryAt.current) return;
    const controller = new AbortController();
    pending.current = controller;
    try {
      // Request both quarters of the boundary bar for the synthetic 30m interval.
      const before = interval === '30m' && first + 1800 < Date.now() / 1000 ? first + 1800 : first;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(18000)]);
      const page = (await fetchPricingPage(url + '&before=' + before, signal)).filter(row => Number(row.time) < before);
      if (controller.signal.aborted) return;
      if (!page.length || Number(page[0].time) >= first) {
        stoppedAt.current = first;
        return;
      }
      setHistory(prev => prev.url === url ? { url, rows: mergeChartPages(prev.rows, page) } : prev);
    } catch {
      if (!controller.signal.aborted) retryAt.current = Date.now() + 5000;
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }, [first, interval, url]);

  return { data, loadOlder, isLoading: live.isLoading || (!!live.data?.length && !data.length) };
}
