import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

const steps = [
  ['Sign in', 'Open the exchange and select Get started to connect your account.'],
  [
    'Fund your balance',
    'Choose a pair and select Deposit to move funds from your wallet.',
  ],
  [
    'Place an order',
    'Choose Buy or Sell, enter an amount and review the fees before signing.',
  ],
];

export function LandingClose() {
  return (
    <section id="get-started" className="mx-auto max-w-[82rem] landing-section scroll-mt-16 px-5 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <h2 className="text-4xl font-bold tracking-tight sm:text-5xl">Your first spot trade</h2>
        <Link
          href="/trade"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 font-bold text-primary-foreground hover:bg-primary/90"
        >
          Get started <ArrowRight size={17} />
        </Link>
      </div>
      <ol className="mt-10 grid gap-8 md:mt-14 md:grid-cols-3 md:gap-12">
        {steps.map(([title, copy], i) => (
          <li key={title} className="border-t border-border pt-6">
            <h3 className="flex items-center gap-3 text-xl font-bold">
              <span className="text-sm tabular-nums text-primary">0{i + 1}</span>
              {title}
            </h3>
            <p className="mt-3 max-w-sm leading-7 text-muted-foreground">{copy}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
