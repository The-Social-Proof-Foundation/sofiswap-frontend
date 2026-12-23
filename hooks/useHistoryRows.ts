'use client';

import { useEffect, useMemo, useRef } from 'react';

type HistoryRow = { type: 'buy' | 'sell' } | { side: 'buy' | 'sell' | null };

/** Use the event content, not its position. Two identical fills can share a timestamp. */
export function historyKeys(rows: readonly HistoryRow[]) {
  const counts = new Map<string, number>();
  return rows.map((row) => {
    const event = JSON.stringify(row);
    const occurrence = counts.get(event) ?? 0;
    counts.set(event, occurrence + 1);
    return event + ':' + occurrence;
  });
}

export function useHistoryRows(scope: string, rows: readonly HistoryRow[] | null) {
  const body = useRef<HTMLTableSectionElement>(null);
  const previous = useRef<{ scope: string; keys: Set<string> } | null>(null);
  const keys = useMemo(() => historyKeys(rows ?? []), [rows]);

  useEffect(() => {
    if (!rows) return;
    const last = previous.current;
    previous.current = { scope, keys: new Set(keys) };
    if (last?.scope !== scope || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    keys.forEach((key, index) => {
      if (last.keys.has(key)) return;
      const row = rows[index];
      const side = 'type' in row ? row.type : row.side;
      const color = side === 'buy' ? '87 193 121' : side === 'sell' ? '240 113 103' : '148 163 184';
      body.current?.rows[index]?.animate?.(
        [{ backgroundColor: `rgb(${color} / 24%)` }, { backgroundColor: `rgb(${color} / 0%)` }],
        { duration: 900, easing: 'ease-out' }
      );
    });
  }, [scope, keys, rows]);

  return { body, keys };
}
