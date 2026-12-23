/** SDK `getLevel2TicksFromMid` depth per side; panel shows up to this many rows each of bids and asks. */
export const ORDERBOOK_DEFAULT_LEVELS_PER_SIDE = 40;

export type OrderBookLevel = {
  price: number;
  size: number;
};

export type OrderBookSnapshot = {
  asks: OrderBookLevel[];
  bids: OrderBookLevel[];
  /** Last or mid; if omitted, UI derives mid from best bid/ask. */
  midPrice?: number;
  /** Fractional change, e.g. 0.000218 → 0.0218%. */
  changeFraction?: number;
};

export type TradePrint = {
  eventId?: string;
  price: number;
  size: number;
  side: 'buy' | 'sell' | null;
  timestampMs: number | null;
  quoteVolume: number;
};
