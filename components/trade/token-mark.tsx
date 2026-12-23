import { cn } from '@/lib/utils';

const tokens = new Map([
  ['MYSO', { name: 'MySocial', image: '/MySo-icon-green.png' }],
  ['BTC', { name: 'Bitcoin', image: '/tokens/btc-icon.webp' }],
  ['ETH', { name: 'Ethereum', image: '/tokens/eth-icon.webp' }],
  ['MYUSD', { name: 'myUSD', image: '/tokens/myUSD_icon.webp' }],
  ['USDC', { name: 'USDC', image: '/tokens/usdc.png' }],
]);

export function tokenImage(symbol: string) {
  return tokens.get(symbol.toUpperCase())?.image ?? null;
}

export function assetName(symbol: string) {
  return tokens.get(symbol.toUpperCase())?.name ?? symbol;
}

export function PairLabel({ base, quote }: { base: string; quote: string }) {
  return (
    <span className="text-foreground dark:text-white">
      {assetName(base)} <span className="font-normal text-muted-foreground">/{assetName(quote)}</span>
    </span>
  );
}

export function TokenMark({
  symbol,
  image,
  square,
  className,
}: {
  symbol: string;
  image?: string | null;
  square?: boolean;
  className?: string;
}) {
  const src = image || tokenImage(symbol);
  return (
    <span
      className={cn(
        'relative inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden text-[11px] font-semibold',
        square ? 'rounded-md' : 'rounded-full',
        'bg-muted text-foreground',
        className
      )}
      aria-hidden
    >
      {src ? (
        // Absolute so the file's intrinsic size cannot stretch the row.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        symbol.slice(0, 1)
      )}
    </span>
  );
}

export function MarketPair({ base, quote }: { base: string; quote: string }) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap font-medium">
      <span className="isolate flex -space-x-1.5" aria-hidden>
        <TokenMark symbol={base.toUpperCase()} className="z-10 h-5 w-5 ring-1 ring-background" />
        <TokenMark symbol={quote.toUpperCase()} className="h-5 w-5" />
      </span>
      <PairLabel base={base} quote={quote} />
    </span>
  );
}
