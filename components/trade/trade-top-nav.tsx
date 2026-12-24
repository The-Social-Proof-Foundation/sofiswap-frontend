'use client';

import { toast } from 'sonner';
import Image from 'next/image';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { useEffect, useMemo, useRef, useState } from 'react';

import { TradeNavFundsBar } from '@/components/trade/trade-nav-funds-bar';
import { TradeNavProfileMenu } from '@/components/trade/trade-nav-profile-menu';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import {
  SlidingSegmentTabs,
  type SlidingSegmentItem,
} from '@/components/ui/sliding-segment-tabs';
import { useGraphqlProfileOverviewSWR } from '@/hooks/useGraphqlProfileOverviewSWR';
import { useMySocialAuth } from '@/hooks/useMySocialAuth';
import type { ProfilePortfolioOverviewProfile } from '@/lib/graphql/profile-portfolio-overview';
import { useNetwork } from '@/lib/network-provider';
import { useSofiSwapPlatformConfig } from '@/hooks/useSofiSwapPlatformConfig';
import {
  readTradeNavSegment,
  tradeNavSegmentStorageKey,
  writeTradeNavSegment,
  type TradeNavSegment,
} from '@/lib/trade-nav-segment-storage';
import { tradeActionClass, tradeRailSegmentListClass, tradeUpFillClass } from '@/lib/trade-shell-styles';
import { cn } from '@/lib/utils';
import { ArrowRight, Search } from 'lucide-react';

export type { TradeNavSegment };

/** Matches order book rail / buy–sell segment triggers; active color comes from sliding-segment-tabs. */
const tradeNavSegmentTriggerBase = 'px-2 py-0 text-[13px] leading-none';

function tradeNavSegmentItems(): SlidingSegmentItem[] {
  return [
    {
      value: 'orderbook',
      label: (
        <span className="block min-w-0 max-w-full truncate text-inherit">Exchange</span>
      ),
      triggerClassName: cn(tradeNavSegmentTriggerBase),
    },
    {
      value: 'social-proof-tokens',
      label: (
        <span className="block min-w-0 max-w-full truncate text-inherit px-0">
          <span className="hidden min-[400px]:inline">Social Proof Tokens</span>
          <span className="min-[400px]:hidden">SPTs</span>
        </span>
      ),
      triggerClassName: cn(tradeNavSegmentTriggerBase),
    },
  ];
}

function TradeSpotlightSearchTrigger({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex h-10 max-w-full items-center rounded-full border border-trade-shell bg-muted/50 text-left text-[13px] text-muted-foreground',
        'w-full justify-start gap-2 px-3.5',
        'sm:rounded-full sm:w-11 sm:shrink-0 sm:justify-center sm:gap-0 sm:px-0',
        'lg:rounded-full lg:w-[min(100%,16rem)] lg:justify-start lg:gap-2 lg:px-3.5 xl:w-[min(100%,21rem)]',
        'shadow-[0_1px_0_rgba(255,255,255,0.04)] transition-colors hover:bg-white hover:text-foreground',
        'dark:bg-muted/30 dark:hover:bg-[#39403b]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        className
      )}
      aria-label="Open search: your tokens, markets, and wallets. Press / anywhere outside a field."
    >
      <Search className="shrink-0 opacity-65" size={16} strokeWidth={1.75} aria-hidden />
      <span className="min-w-0 flex-1 truncate sm:hidden lg:block">
        Search markets and wallets
      </span>
      <Kbd
        className="hidden h-5 min-w-[1.25rem] shrink-0 justify-center px-1 py-0 font-sans text-xs leading-none lg:inline-flex"
        aria-hidden
      >
        /
      </Kbd>
    </button>
  );
}

function TradeNavSegmentTabs({
  segment,
  onSegmentChange,
  className,
  listClassName,
}: {
  segment: TradeNavSegment;
  onSegmentChange: (v: string) => void;
  className?: string;
  listClassName?: string;
}) {
  const items = useMemo(() => tradeNavSegmentItems(), []);

  return (
    <SlidingSegmentTabs
      value={segment}
      onValueChange={onSegmentChange}
      className={className}
      listClassName={cn(tradeRailSegmentListClass, listClassName)}
      aria-label="Trading view"
      items={items}
    />
  );
}

function TradeNavBrand({
  mounted,
  logoSrc,
  compact,
}: {
  mounted: boolean;
  logoSrc: string;
  compact?: boolean;
}) {
  return (
    <Link
      href="/"
      className={cn(
        'group flex shrink-0 items-center gap-2 font-satoshi text-[1.375rem] font-semibold tracking-tight transition-opacity hover:opacity-90 sm:gap-3',
      )}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center">
        {mounted ? (
          <Image
            src={logoSrc}
            alt="SofiSwap Logo"
            width={36}
            height={36}
            className="h-9 w-9"
          />
        ) : (
          <div className="h-9 w-9" aria-hidden />
        )}
      </div>
      <span className={cn('items-baseline', compact ? 'hidden min-[420px]:inline-flex' : 'inline-flex')}>
        <span className="text-primary">SofiSwap</span>
      </span>
    </Link>
  );
}

function TradeNavAuthActions({
  isConfigured,
  isAuthenticated,
  displayAddress,
  isLoading,
  isSigningIn,
  rateLimited,
  onSignIn,
  signOut,
  profile,
  poolName,
}: {
  isConfigured: boolean;
  isAuthenticated: boolean;
  displayAddress: string | null | undefined;
  isLoading: boolean;
  isSigningIn: boolean;
  rateLimited: boolean;
  onSignIn: () => void;
  signOut: () => void;
  profile: ProfilePortfolioOverviewProfile | null | undefined;
  poolName?: string;
}) {
  const wallet = displayAddress?.trim() ?? '';

  return (
    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
      {isAuthenticated && wallet ? (
        <>
          <TradeNavFundsBar poolName={poolName} />
          <TradeNavProfileMenu walletAddress={wallet} profile={profile} signOut={signOut} />
        </>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="default"
          className={cn(tradeActionClass, tradeUpFillClass, 'h-10 font-semibold')}
          disabled={!isConfigured || isLoading || isSigningIn}
          onClick={onSignIn}
        >
          {!isConfigured
            ? 'Login unavailable'
            : isLoading
              ? '…'
              : rateLimited
                ? 'Retry later'
                : isSigningIn
                  ? 'Connecting…'
                  : (
                      <>
                        <span className="sm:hidden">Log In</span>
                        <span className="hidden sm:inline">Get started</span>
                        <ArrowRight size={16} aria-hidden />
                      </>
                    )}
        </Button>
      )}
    </div>
  );
}

export function TradeTopNav({
  className,
  tradeSegment = 'orderbook',
  onTradeSegmentChange,
  onTradeNavSegmentChange,
  onOpenTradeSearch,
  poolName,
}: {
  className?: string;
  tradeSegment?: TradeNavSegment;
  onTradeSegmentChange?: (segment: TradeNavSegment) => void;
  /** Fires when the active trading view changes (including after localStorage hydrate). */
  onTradeNavSegmentChange?: (segment: TradeNavSegment) => void;
  /** Spotlight / command-palette entry (pool search); rendered as a centered pill on desktop. */
  onOpenTradeSearch?: () => void;
  /** Active pool key; forwarded to the funds bar for deposit/withdraw context. */
  poolName?: string;
}) {
  const {
    isConfigured,
    isAuthenticated,
    displayAddress,
    isLoading: authLoading,
    isSigningIn,
    signIn,
    signOut,
    rateLimited,
  } = useMySocialAuth();

  const { currentNetwork } = useNetwork();
  const { config: platformConfig } = useSofiSwapPlatformConfig(currentNetwork);
  const platformId = platformConfig?.platformGraphqlId ?? null;
  const profileQueryAddress = isAuthenticated && !authLoading ? displayAddress : null;
  const { data: profileOverview } = useGraphqlProfileOverviewSWR(
    profileQueryAddress,
    platformId,
    currentNetwork
  );

  const [mounted, setMounted] = useState(false);
  const { theme } = useTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const logoSrc = theme !== 'dark' ? '/logo_dark.svg' : '/logo_light.svg';

  const [innerSegment, setInnerSegment] = useState<TradeNavSegment>(tradeSegment);
  const innerSegmentRef = useRef(innerSegment);
  innerSegmentRef.current = innerSegment;
  const prevStorageKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setInnerSegment(tradeSegment);
  }, [tradeSegment]);

  useEffect(() => {
    if (onTradeSegmentChange || authLoading) return;
    const key = tradeNavSegmentStorageKey(displayAddress, isAuthenticated);
    const prevKey = prevStorageKeyRef.current;
    const stored = readTradeNavSegment(key);
    if (stored) {
      setInnerSegment(stored);
    } else if (prevKey !== key) {
      writeTradeNavSegment(key, innerSegmentRef.current);
    }
    prevStorageKeyRef.current = key;
  }, [onTradeSegmentChange, authLoading, isAuthenticated, displayAddress]);

  const segment = onTradeSegmentChange ? tradeSegment : innerSegment;

  useEffect(() => {
    onTradeNavSegmentChange?.(segment);
  }, [segment, onTradeNavSegmentChange]);

  const setSegment = (v: string) => {
    const next = v as TradeNavSegment;
    if (onTradeSegmentChange) {
      onTradeSegmentChange(next);
      return;
    }
    setInnerSegment(next);
    if (authLoading) return;
    const key = tradeNavSegmentStorageKey(displayAddress, isAuthenticated);
    writeTradeNavSegment(key, next);
  };

  const onSignIn = () => {
    void signIn('none').catch(() => {
      toast.error('Could not start sign-in. Check your connection and try again.');
    });
  };

  const authProps = {
    isConfigured,
    isAuthenticated,
    displayAddress,
    isLoading: authLoading,
    isSigningIn,
    rateLimited,
    onSignIn,
    signOut,
    profile: profileOverview?.profile,
    poolName,
  };

  /** Matches TradeNavAuthActions: funds + profile vs Get started. */
  const loggedIn = isAuthenticated && Boolean(displayAddress?.trim());

  return (
    <header
      className={cn(
        'sticky top-0 z-50 shrink-0 border-b border-trade-shell bg-background',
        className
      )}
    >
      <div className="w-full px-3 sm:px-4 xl:px-5">
        {/* Mobile: brand, search and account above full-width market tabs */}
        <div className="flex flex-col min-[832px]:hidden">
          <div className="flex h-16 items-center justify-between gap-2">
            <TradeNavBrand mounted={mounted} logoSrc={logoSrc} compact={loggedIn} />
            {onOpenTradeSearch && (
              <TradeSpotlightSearchTrigger
                onClick={onOpenTradeSearch}
                className="ml-auto w-10 shrink-0 justify-center px-0 [&>span]:hidden"
              />
            )}
            <TradeNavAuthActions {...authProps} />
          </div>
          <div className="pb-3">
            <TradeNavSegmentTabs
              segment={segment}
              onSegmentChange={setSegment}
              className="w-full min-w-0"
              listClassName="h-10 w-full max-w-none"
            />
          </div>
        </div>

        {/* Desktop: logged-in → search centered; guest → search right-aligned next to Get started */}
        <div className="hidden h-16 items-center gap-3 min-[832px]:flex">
          <div className="flex min-w-0 shrink-0 items-center gap-4 xl:gap-6">
            <TradeNavBrand mounted={mounted} logoSrc={logoSrc} />
            <TradeNavSegmentTabs
              segment={segment}
              onSegmentChange={setSegment}
              className="min-w-0 flex-initial"
              listClassName="h-10 w-full max-w-[min(100%,20rem)] sm:max-w-[19rem]"
            />
          </div>
          {loggedIn ? (
            <>
              <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center px-1">
                {onOpenTradeSearch ? (
                  <TradeSpotlightSearchTrigger onClick={onOpenTradeSearch} className="max-w-none" />
                ) : null}
              </div>
              <div className="flex shrink-0 items-center justify-end">
                <TradeNavAuthActions {...authProps} />
              </div>
            </>
          ) : (
            <>
              <div className="min-h-0 min-w-0 flex-1" aria-hidden />
              <div className="flex min-w-0 shrink-0 items-center justify-end gap-2 sm:gap-3">
                {onOpenTradeSearch ? (
                  <TradeSpotlightSearchTrigger onClick={onOpenTradeSearch} className="max-w-none" />
                ) : null}
                <TradeNavAuthActions {...authProps} />
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
