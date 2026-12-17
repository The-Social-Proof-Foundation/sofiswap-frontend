import Link from 'next/link';
import { ArrowRight, Compass } from 'lucide-react';
import { BrandOrbit } from './landing-brand';

export function LandingHero() {
  return (
    <section className="overflow-hidden border-b border-border">
      <div className="mx-auto grid max-w-[82rem] items-center px-5 sm:px-8 lg:grid-cols-2">
        <div className="relative z-10 pt-9 sm:pt-12 lg:py-12">
          <p className="flex items-center gap-3 text-xs font-bold uppercase tracking-[.18em] text-primary">
            <span className="size-2 rounded-full bg-primary ring-4 ring-primary/15" />
            Built on MySocial
          </p>
          <h1 className="mt-4 text-[clamp(3.5rem,7vw,6.75rem)] font-bold leading-[.96] tracking-[-.065em]">
            Trade the
            <br />
            <span className="text-primary">Social Layer</span>
          </h1>
          <p className="mt-3 whitespace-nowrap text-[clamp(10px,3.55vw,18px)] leading-snug text-muted-foreground">
            Trade crypto. Back creators with Social Proof Tokens.
          </p>
          <div className="mt-5 flex flex-wrap gap-3 font-bold">
            <Link
              href="/trade"
              className="flex h-12 items-center gap-2 rounded-full bg-primary px-3 text-sm text-primary-foreground transition hover:-translate-y-0.5 sm:px-6 sm:text-base"
            >
              Start trading <ArrowRight size={18} />
            </Link>
            <Link
              href="/trade/spt"
              className="flex h-12 items-center gap-2 rounded-full border border-foreground/25 px-3 text-sm transition hover:bg-foreground/10 sm:px-6 sm:text-base"
            >
              <Compass size={18} /> Explore tokens
            </Link>
          </div>
        </div>
        <div className="orbit-stage relative isolate mx-auto w-full max-w-xl py-6 lg:py-6">
          <BrandOrbit />
        </div>
      </div>
    </section>
  );
}
