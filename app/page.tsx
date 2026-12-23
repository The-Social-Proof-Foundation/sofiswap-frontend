import './landing.css';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { Footer } from '@/components/footer';
import { LandingClose } from '@/components/landing/landing-close';
import { LandingHero } from '@/components/landing/landing-hero';
import { LandingLifecycle } from '@/components/landing/landing-lifecycle';
import { LandingMarkets } from '@/components/landing/landing-markets';
import { Button } from '@/components/ui/button';

export default function Home() {
  return (
    <div className="landing font-satoshi">
      <div className="landing-grain" aria-hidden />
      <header className="fixed inset-x-0 top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-[82rem] grid-cols-[1fr_auto] items-center px-5 sm:px-8 md:grid-cols-[1fr_auto_1fr]">
          <Link href="/" className="flex w-fit items-center gap-2.5 font-satoshi" aria-label="SofiSwap home">
            <span className="relative block h-9 w-9 shrink-0">
              <Image src="/logo_dark.svg" alt="" width={36} height={36} className="h-9 w-9 dark:hidden" />
              <Image
                src="/logo_light.svg"
                alt=""
                width={36}
                height={36}
                className="hidden h-9 w-9 dark:block"
              />
            </span>
            <span className="text-lg sm:text-[1.375rem] font-semibold tracking-tight text-primary">
              SofiSwap
            </span>
          </Link>

          <nav className="hidden items-center gap-4 lg:gap-7 text-sm text-muted-foreground md:flex">
            <a href="#markets" className="transition-colors hover:text-foreground">
              Markets
            </a>
            <a href="#social-proof" className="transition-colors hover:text-foreground">
              Social Proof Tokens
            </a>
            <a href="#get-started" className="transition-colors hover:text-foreground">
              Get started
            </a>
          </nav>

          <Button
            asChild
            size="sm"
            className="justify-self-end h-9 rounded-full px-2 text-xs sm:px-4 sm:text-sm"
          >
            <Link href="/trade">
              Open exchange <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </header>

      <div className="flex min-h-dvh flex-col bg-[hsl(var(--background))] pt-16 font-satoshi text-[hsl(var(--foreground))]">
        <main className="flex-1 overflow-x-hidden">
          <LandingHero />
          <LandingMarkets />
          <LandingLifecycle />
          <LandingClose />
        </main>
        <Footer />
      </div>
    </div>
  );
}
