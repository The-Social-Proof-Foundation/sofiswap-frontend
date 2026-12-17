import { MarketLatency } from './market-latency';
import Link from 'next/link';
import { ArrowUpRight, ChartCandlestick, Users } from 'lucide-react';

const markets = [
  {
    name: 'Native spot order book',
    icon: ChartCandlestick,
    href: '/trade',
    copy: 'Trade Bitcoin and Ether. Take the best price or set a limit.',
  },
  {
    name: 'Social Proof Tokens',
    icon: Users,
    href: '/trade/spt',
    id: 'social-proof',
    copy: 'Back creators and posts. Trade on a bonding curve.',
  },
];

export function LandingMarkets() {
  return (
    <section
      id="markets"
      aria-label="Markets"
      className="mx-auto grid max-w-[82rem] scroll-mt-16 gap-5 px-5 py-9 sm:px-8 md:grid-cols-2 lg:py-12"
    >
      {markets.map(({ name, icon: Icon, href, id, copy }) => (
        <article
          key={href}
          id={id}
          className="group scroll-mt-24 rounded-3xl border border-foreground/10 bg-foreground/[.035] p-4 transition-colors hover:border-primary/60 sm:p-5"
        >
          <Link href={href} className="flex items-center gap-4 hover:text-primary">
            <Icon className="size-7 shrink-0 text-primary" />
            <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{name}</h2>
            <ArrowUpRight className="ml-auto shrink-0 transition-transform group-hover:-translate-y-1 group-hover:translate-x-1" />
          </Link>
          <p className="mt-2 max-w-lg text-sm leading-5 text-muted-foreground">{copy}</p>
          {id ? (
            <a
              className="mt-3 block border-t border-foreground/10 pt-3 text-sm font-bold text-primary hover:underline"
              href="#how-it-works"
            >
              Explore pricing ↓
            </a>
          ) : (
            <MarketLatency />
          )}
        </article>
      ))}
    </section>
  );
}
