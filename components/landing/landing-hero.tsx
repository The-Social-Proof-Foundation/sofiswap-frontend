import Link from 'next/link';
import { ArrowRight, Compass } from 'lucide-react';
import { BrandOrbit } from './landing-brand';

export function LandingHero() {
  return (
    <section className="landing-hero overflow-hidden border-b border-border">
      <div className="mx-auto grid max-w-[82rem] items-center gap-y-8 px-5 sm:px-8 lg:grid-cols-2">
        <div className="relative z-10">
          <h1 className="text-[clamp(2.75rem,14vw,3.5rem)] sm:text-[clamp(3.5rem,7vw,6.25rem)] font-bold leading-[1.02] tracking-[-.045em]">
            Trade the
            <br />
            <span className="text-primary">Social Layer</span>
          </h1>
          <p className="mt-6 text-base leading-relaxed sm:text-lg text-muted-foreground">
            Trade crypto. Back creators with Social Proof Tokens.
          </p>
          <div className="mt-8 flex flex-wrap gap-2 sm:gap-3 font-bold">
            <Link
              href="/trade"
              className="flex h-12 items-center gap-2 rounded-full bg-primary px-3 text-sm text-primary-foreground transition hover:-translate-y-0.5 sm:px-6 sm:text-base"
            >
              Start trading <ArrowRight size={18} />
            </Link>
            <Link
              href="/trade/spt"
              className="flex h-12 items-center gap-2 rounded-full bg-foreground/5 px-3 text-sm font-medium text-foreground/80 transition-colors hover:bg-foreground/10 hover:text-foreground sm:px-6 sm:text-base"
            >
              <Compass size={17} strokeWidth={1.6} /> Explore tokens
            </Link>
          </div>
        </div>
        <div className="orbit-stage relative isolate mx-auto w-full max-w-xl">
          <BrandOrbit />
        </div>
      </div>
    </section>
  );
}
