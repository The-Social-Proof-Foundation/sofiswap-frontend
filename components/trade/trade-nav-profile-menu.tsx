'use client';

import {
  Check,
  ChevronRight,
  Coins,
  Copy,
  Droplets,
  Globe,
  LogOut,
  Moon,
  Palette,
  Settings,
  Sun,
  User,
  Wallet,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { useRingGradientFromImage } from '@/hooks/useRingGradientFromImage';
import { usePolledResource } from '@/hooks/usePolledResource';
import { getSocialIndexerRestBaseUrl } from '@/lib/social-indexer/base-url';
import { useCallback, useEffect, useId, useState, type PointerEvent } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { AccountMenuProfile } from '@/lib/graphql/profile-portfolio-overview';
import { buildMysocialWalletExplorerHref } from '@/lib/mysocial-wallet-explorer';
import { useNetwork } from '@/lib/network-provider';
import { NETWORK_LABELS, type NetworkType } from '@/lib/network-utils';
import { cn } from '@/lib/utils';
import { tradeSptPath } from '@/lib/trade-route-path';

const MYSOCIAL_ORIGIN = 'https://www.mysocial.network';
/** Deep link for pool creation on MySocial; adjust if the product path changes. */
const MYSOCIAL_CREATE_POOL_HREF = `${MYSOCIAL_ORIGIN}/ecosystem/sofiswap/create-pool`;

const profileMenuChevronClass =
  'h-4 w-4 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-data-[highlighted]:opacity-100';

const profileMenuRowLinkClass =
  'group flex w-full cursor-pointer items-center rounded-md px-2.5 py-2 text-sm outline-none transition-colors text-foreground data-[highlighted]:bg-muted/70';

/** Nested Environment tier rows — muted chrome so they read below primary menu rows. */
const profileMenuEnvironmentSubRowClass =
  'group relative flex w-full cursor-pointer items-center rounded-md px-2.5 py-2 pl-7 text-sm outline-none transition-colors border border-transparent bg-muted/25 text-muted-foreground data-[highlighted]:border-border/50 data-[highlighted]:bg-muted/50 data-[highlighted]:text-foreground';

export function parseReservationPercent(raw: string | null | undefined): number {
  if (raw == null || raw === '') return 0;
  const n = Number.parseFloat(String(raw));
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

function resolveProfilePhotoUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const t = url.trim();
  if (!t) return null;
  if (t.startsWith('https://') || t.startsWith('http://')) return t;
  if (t.startsWith('//')) return `https:${t}`;
  return t;
}

export function formatWalletAddressForDisplay(address: string, head = 8, tail = 8): string {
  const t = address.trim();
  if (t.length <= head + tail + 3) return t;
  return `${t.slice(0, head)}…${t.slice(-tail)}`;
}

/** 0–9,999 with grouping; ≥10,000 as compact k/M with up to one decimal when needed. */
export function formatSocialCount(value: number | null | undefined): string {
  const n = Math.max(0, Math.trunc(Number(value) || 0));
  if (n <= 9_999) {
    return n.toLocaleString('en-US');
  }
  if (n < 1_000_000) {
    const k = n / 1000;
    let r = Math.round(k * 10) / 10;
    if (r >= 1000) {
      const m = n / 1_000_000;
      r = Math.round(m * 10) / 10;
      const strM = Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
      return `${strM}M`;
    }
    const str = Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
    return `${str}k`;
  }
  const m = n / 1_000_000;
  const r = Math.round(m * 10) / 10;
  const str = Number.isInteger(r) ? String(r) : r.toFixed(1).replace(/\.0$/, '');
  return `${str}M`;
}

export function ProfileMenuWalletCopyRow({
  address,
  addressHead = 8,
  addressTail = 8,
}: {
  address: string;
  addressHead?: number;
  addressTail?: number;
}) {
  const [copied, setCopied] = useState(false);

  const onCopy = useCallback(() => {
    const t = address.trim();
    if (!t) return;
    void navigator.clipboard.writeText(t).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      toast.success('Address copied to clipboard', {
        description: formatWalletAddressForDisplay(t, addressHead, addressTail),
      });
    });
  }, [address, addressHead, addressTail]);

  const stopDropdownPointer = useCallback((e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
  }, []);

  return (
    <div
      className={cn(
        'group/wallet -mx-0.5 flex w-full min-w-0 items-center gap-0 rounded-md py-0 pl-0 pr-0.5',
        'transition-colors duration-150',
        'hover:bg-muted/50 dark:hover:bg-muted/25'
      )}
    >
      <button
        type="button"
        onPointerDown={stopDropdownPointer}
        onClick={onCopy}
        className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded-sm transition-colors',
          copied
            ? 'text-green-500'
            : 'text-muted-foreground hover:text-secondary-foreground group-hover/wallet:text-secondary-foreground',
          'disabled:cursor-not-allowed disabled:opacity-50'
        )}
        aria-label={copied ? 'Copied' : 'Copy wallet address'}
      >
        {copied ? (
          <Check className="h-2.5 w-2.5 shrink-0" aria-hidden />
        ) : (
          <Copy className="h-2.5 w-2.5 shrink-0" aria-hidden />
        )}
      </button>
      <button
        type="button"
        onPointerDown={stopDropdownPointer}
        onClick={onCopy}
        title="Copy wallet address"
        className={cn(
          'min-w-0 flex-1 cursor-pointer truncate rounded-sm px-0.5 py-0.5 text-left font-sans text-xs leading-none tracking-tight outline-none',
          'text-muted-foreground transition-colors',
          'hover:text-secondary-foreground group-hover/wallet:text-secondary-foreground',
          'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover'
        )}
      >
        {formatWalletAddressForDisplay(address, addressHead, addressTail)}
      </button>
    </div>
  );
}

function profileInitial(profile: AccountMenuProfile | null | undefined): string {
  const name = profile?.displayName?.trim() || profile?.username?.trim() || '';
  if (name.length) return name.slice(0, 1).toUpperCase();
  return '?';
}

function mysocialProfileHref(profile: AccountMenuProfile | null): string {
  const u = profile?.username?.replace(/^@/, '').trim();
  if (u) return `${MYSOCIAL_ORIGIN}/@${u}`;
  return `${MYSOCIAL_ORIGIN}/ecosystem/sofiswap`;
}

function mysocialEditProfileHref(profile: AccountMenuProfile | null): string {
  const u = profile?.username?.replace(/^@/, '').trim();
  if (u) return `${MYSOCIAL_ORIGIN}/@${u}/edit`;
  return `${MYSOCIAL_ORIGIN}/settings/profile`;
}


function parseReservedAmount(
  value: string | number | null | undefined
): number {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const t = String(value).trim();
  if (t === '') return 0;
  const n = Number.parseFloat(t);
  return Number.isFinite(n) ? n : 0;
}

function hasLaunchedSocialProofToken(profile: AccountMenuProfile): boolean {
  if (profile.socialProofTokenAddress?.trim()) return true;
  return Boolean(profile.socialProofToken?.tokenAddress?.trim());
}

function hasReservationPoolIdentity(profile: AccountMenuProfile): boolean {
  if (profile.socialProofToken?.reservationPoolId?.trim()) return true;
  return Boolean(profile.reservationPoolAddress?.trim());
}

function reservationThresholdMet(
  profile: AccountMenuProfile,
  spt: NonNullable<AccountMenuProfile['socialProofToken']>
): boolean {
  if ((profile.reservationHoldings ?? []).some((h) => h.thresholdMet === true)) return true;
  const req = parseReservedAmount(spt.requiredThreshold);
  const total = parseReservedAmount(spt.totalReserved);
  if (req > 0) return total >= req;
  // No positive threshold configured — caller still requires 100% reservation.
  return true;
}

/**
 * Primary CTA for creators without a live token.
 * `launch` takes precedence when the pool is full and the threshold is satisfied.
 */
export function getProfileTokenMenuAction(
  profile: AccountMenuProfile | null | undefined
): 'launch' | 'enable' | null {
  if (!profile) return null;
  if (hasLaunchedSocialProofToken(profile)) return null;

  const spt = profile.socialProofToken;

  if (hasReservationPoolIdentity(profile) && spt) {
    const pct = parseReservationPercent(
      spt.reservationPercentage != null ? String(spt.reservationPercentage) : null
    );
    if (pct >= 100 && reservationThresholdMet(profile, spt)) {
      return 'launch';
    }
    return null;
  }

  if (!hasReservationPoolIdentity(profile)) {
    return 'enable';
  }

  return null;
}

export function getReservationRingState(
  profile: AccountMenuProfile | null | undefined
): { showRing: boolean; percent: number } {
  if (!profile) return { showRing: false, percent: 0 };
  if (profile.socialProofTokenAddress?.trim()) return { showRing: true, percent: 100 };
  const spt = profile.socialProofToken;
  const threshold = parseReservedAmount(spt?.requiredThreshold);
  const percent = threshold > 0
    ? Math.min(100, Math.max(0, 100 * parseReservedAmount(spt?.totalReserved) / threshold))
    : parseReservationPercent(spt?.reservationPercentage);
  return { showRing: hasReservationPoolIdentity(profile), percent };
}

function ProfileAvatarPlain({
  photoUrl,
  label,
  sizePx,
  className,
}: {
  photoUrl: string | null;
  label: string;
  sizePx: number;
  className?: string;
}) {
  return (
    <div
      className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted', className)}
      style={{ width: sizePx, height: sizePx }}
    >
      {photoUrl ? (
        <Image
          src={photoUrl}
          alt=""
          width={sizePx}
          height={sizePx}
          className="h-full w-full object-cover"
          unoptimized
        />
      ) : (
        <span
          className={cn(
            'font-semibold text-muted-foreground',
            sizePx >= 44 ? 'text-lg' : 'text-sm'
          )}
        >
          {label}
        </span>
      )}
    </div>
  );
}

export function ProfileAvatarWithReservationRing({
  photoUrl,
  label,
  profile,
  variant,
  className,
  fallbackPercent,
}: {
  fallbackPercent?: number | null;
  photoUrl: string | null;
  label: string;
  profile: AccountMenuProfile | null | undefined;
  variant: 'trigger' | 'menu';
  className?: string;
}) {
  const { showRing, percent } = getReservationRingState(profile);
  const progress = fallbackPercent ?? percent;
  const id = useId().replace(/:/g, '');
  const { ringGradient, onAvatarImageLoad, onAvatarImageError } =
    useRingGradientFromImage(showRing ? photoUrl : null);
  const trigger = variant === 'trigger';
  const size = trigger ? 36 : 48;
  if (!showRing) {
    return <ProfileAvatarPlain photoUrl={photoUrl} label={label} sizePx={size} className={className} />;
  }

  // MySocial md keeps the photo full size. navDropdown contains the ring inside 48px.
  const stroke = trigger ? 1.75 : 2.35;
  const inset = (trigger ? 3.25 : 4) + stroke / 2;
  const outer = trigger ? size + 2 * inset : size;
  const center = outer / 2;
  const radius = center - stroke / 2;

  return (
    <div className={cn('group relative shrink-0 rounded-full', className)} style={{ width: outer, height: outer }}>
      <svg
        className="pointer-events-none absolute inset-0 rotate-90 transition-transform duration-150 group-hover:scale-[1.015]"
        style={{ width: outer, height: outer }}
        viewBox={`0 0 ${outer} ${outer}`}
        fill="none"
        strokeWidth={stroke}
        aria-hidden
      >
        <defs>
          <linearGradient id={id} x1="0%" x2="100%" y1="0%" y2="0%">
            <stop stopColor={ringGradient?.from ?? '#DFFFA8'} />
            <stop offset="1" stopColor={ringGradient?.to ?? '#9AE19D'} />
          </linearGradient>
        </defs>
        <circle cx={center} cy={center} r={radius} stroke="white" strokeOpacity={trigger ? 0.15 : 0.08} />
        {progress > 0 && (
          <circle cx={center} cy={center} r={radius} stroke={`url(#${id})`}
            pathLength={100} strokeDasharray={`${progress} 100`} strokeLinecap="round"
            className="motion-safe:transition-[stroke-dasharray] duration-300" />
        )}
      </svg>
      <div
        className="absolute flex items-center justify-center overflow-hidden rounded-full border border-border bg-muted transition-transform duration-150 group-hover:scale-105"
        style={{ inset }}
      >
        {photoUrl ? (
          <Image src={photoUrl} alt="" width={size} height={size} unoptimized loading="eager"
            onLoad={(event) => onAvatarImageLoad(event.currentTarget)} onError={onAvatarImageError}
            className="h-full w-full object-cover" />
        ) : (
          <span className="font-semibold text-muted-foreground">{label}</span>
        )}
      </div>
    </div>
  );
}

const profileMenuAvatarTriggerButtonClass =
  'inline-flex h-10 w-10 items-center justify-center shrink-0 rounded-full outline-none focus-visible:bg-accent/35 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

function ProfileMenuThemeToggle({ className }: { className?: string }) {
  const [mounted, setMounted] = useState(false);
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  if (!mounted) {
    return (
      <div
        className={cn('h-7 w-7 shrink-0 rounded-md border border-border bg-muted/40', className)}
        aria-hidden
      />
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={cn(
        'h-7 w-7 shrink-0 border-border bg-background hover:bg-accent hover:text-accent-foreground',
        className
      )}
      onClick={(e) => {
        e.stopPropagation();
        toggleTheme();
      }}
      aria-label="Toggle color theme"
    >
      {theme === 'light' ? (
        <Moon className="h-3.5 w-3.5" aria-hidden />
      ) : (
        <Sun className="h-3.5 w-3.5" aria-hidden />
      )}
    </Button>
  );
}

export function TradeNavProfileMenu({
  walletAddress,
  profile,
  signOut,
}: {
  walletAddress: string;
  profile: AccountMenuProfile | null | undefined;
  signOut: () => void;
}) {
  const [environmentExpanded, setEnvironmentExpanded] = useState(false);

  const { currentNetwork, changeNetwork, isChangingNetwork } = useNetwork();
  const pool = profile?.reservationPoolAddress?.trim();
  const needsFill = pool && !profile?.socialProofTokenAddress &&
    !parseReservedAmount(profile?.socialProofToken?.requiredThreshold) &&
    !parseReservationPercent(profile?.socialProofToken?.reservationPercentage);
  const poolUrl = needsFill
    ? `${getSocialIndexerRestBaseUrl(currentNetwork)}/spt/reservation-pools/${encodeURIComponent(pool)}`
    : null;
  const loadFill = useCallback(async () => {
    if (!poolUrl) return null;
    const response = await fetch(poolUrl);
    if (!response.ok) return null;
    const json = await response.json();
    const data = json?.data ?? json;
    const threshold = parseReservedAmount(data?.required_threshold);
    return threshold > 0 ? Math.min(100, 100 * parseReservedAmount(data?.total_reserved) / threshold) : null;
  }, [poolUrl]);
  const { data: fallbackPercent } = usePolledResource(poolUrl, loadFill, 60000);
  const photo = resolveProfilePhotoUrl(profile?.profilePhoto ?? null);
  const hasProfile = profile != null;
  const usernameClean = profile?.username?.replace(/^@/, '').trim() ?? '';
  const fullName = profile?.displayName?.trim();
  const profileHeadline = fullName || (usernameClean ? `@${usernameClean}` : 'MySocial account');
  const profileHref = mysocialProfileHref(profile ?? null);
  const walletExplorerHref = buildMysocialWalletExplorerHref(walletAddress);
  const editHref = mysocialEditProfileHref(profile ?? null);

  const ringLabel = profileInitial(profile ?? null);
  const followers = profile?.followersCount ?? 0;
  const following = profile?.followingCount ?? 0;
  const tokenMenuAction = getProfileTokenMenuAction(profile);

  const onPickNetwork = useCallback((network: NetworkType) => {
    void changeNetwork(network);
    setEnvironmentExpanded(false);
  }, [changeNetwork]);

  return (
    <DropdownMenu onOpenChange={(open) => !open && setEnvironmentExpanded(false)}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(profileMenuAvatarTriggerButtonClass, 'cursor-pointer')}
          aria-label="Open profile menu"
        >
          <ProfileAvatarWithReservationRing
            photoUrl={photo}
            label={ringLabel}
            profile={profile}
            fallbackPercent={fallbackPercent}
            variant="trigger"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="trade-overlay z-[200] max-h-[var(--radix-dropdown-menu-content-available-height)] w-[min(calc(100vw-2rem),19rem)] overflow-y-auto rounded-xl border border-trade-shell bg-popover p-0 shadow-xl"
      >
        <div className="space-y-0 border-b border-trade-shell">
          <div className="flex items-start gap-3 px-3 py-3">
            <Link
              href={profileHref}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                'shrink-0 rounded-md outline-none ring-offset-background transition-opacity hover:opacity-90',
                'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover'
              )}
              aria-label="View profile on MySocial"
            >
              <ProfileAvatarWithReservationRing
                photoUrl={photo}
                label={ringLabel}
                profile={profile}
                fallbackPercent={fallbackPercent}
                variant="menu"
              />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col gap-0">
              <Link
                href={profileHref}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  'group/profile-head block rounded-md px-1 py-0.5 -mx-0.5 -mt-px outline-none transition-colors',
                  'text-primary hover:text-primary dark:hover:text-primary',
                  'dark:hover:bg-accent/35',
                  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-popover'
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="min-w-0 truncate text-sm leading-tight text-primary">
                    <span className="block truncate font-semibold text-foreground">{profileHeadline}</span>
                    {fullName && usernameClean && (
                      <span className="block truncate text-xs text-muted-foreground">@{usernameClean}</span>
                    )}
                  </span>
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                </div>
              </Link>
              <div className="-mt-px pl-px">
                <ProfileMenuWalletCopyRow address={walletAddress} />
              </div>
              {hasProfile ? (
                <p className="mt-0.5 pl-px text-sm leading-tight">
                  <span className="font-semibold tabular-nums">{formatSocialCount(followers)}</span>
                  <span className="font-normal text-muted-foreground"> followers</span>
                  <span className="text-muted-foreground px-1" aria-hidden>
                    {' '}
                  </span>
                  <span className="font-semibold tabular-nums">{formatSocialCount(following)}</span>
                  <span className="font-normal text-muted-foreground"> following</span>
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="space-y-0.5 px-1 py-1">
          <DropdownMenuItem asChild>
            <Link
              href={walletExplorerHref}
              target="_blank"
              rel="noopener noreferrer"
              className={profileMenuRowLinkClass}
            >
              <User className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">Open in Explorer</span>
              <ChevronRight className={profileMenuChevronClass} aria-hidden />
            </Link>
          </DropdownMenuItem>
          {tokenMenuAction ? (
            <DropdownMenuItem asChild>
              <Link
                href={tradeSptPath(walletAddress)}
                className={profileMenuRowLinkClass}
              >
                <Coins className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  {tokenMenuAction === 'launch' ? 'Launch SPT' : 'Enable Reservations'}
                </span>
                <ChevronRight className={profileMenuChevronClass} aria-hidden />
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem asChild>
            <Link
              href="/trade/spt"
              className={profileMenuRowLinkClass}
            >
              <Wallet className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">My Social Proof Tokens</span>
              <ChevronRight className={profileMenuChevronClass} aria-hidden />
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link
              href={MYSOCIAL_CREATE_POOL_HREF}
              target="_blank"
              rel="noopener noreferrer"
              className={profileMenuRowLinkClass}
            >
              <Droplets className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">Create Pool</span>
              <ChevronRight className={profileMenuChevronClass} aria-hidden />
            </Link>
          </DropdownMenuItem>

          <DropdownMenuItem
            className={cn(profileMenuRowLinkClass, 'cursor-pointer')}
            onSelect={(e) => {
              e.preventDefault();
              setEnvironmentExpanded((v) => !v);
            }}
            aria-expanded={environmentExpanded}
          >
            <Globe className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">Environment</span>
            <ChevronRight
              className={cn(
                'ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out group-data-[highlighted]:text-foreground',
                environmentExpanded ? 'rotate-90' : 'rotate-0'
              )}
              aria-hidden
            />
          </DropdownMenuItem>
          <div
            className={cn(
              'grid px-1 transition-[grid-template-rows] duration-200 ease-out',
              environmentExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="ml-3 mr-1 space-y-0.5 rounded-lg border border-border/35 bg-muted/20 p-1.5">
                {(['mainnet', 'testnet', 'localnet'] as const).map((network: NetworkType) => {
                  const isActive = currentNetwork === network;
                  return (
                    <DropdownMenuItem
                      key={network}
                      disabled={isChangingNetwork}
                      className={cn(
                        profileMenuEnvironmentSubRowClass,
                        isActive &&
                          '!border-border/60 !bg-muted/40 !font-medium !text-foreground',
                        isChangingNetwork && 'pointer-events-none opacity-60'
                      )}
                      onSelect={() => {
                        onPickNetwork(network);
                      }}
                    >
                      <span className="absolute left-2 top-1/2 flex h-3.5 w-3.5 -translate-y-1/2 items-center justify-center">
                        {isActive ? (
                          <Check className="h-3 w-3 shrink-0" strokeWidth={2.25} aria-hidden />
                        ) : null}
                      </span>
                      {NETWORK_LABELS[network]}
                    </DropdownMenuItem>
                  );
                })}
              </div>
            </div>
          </div>

          <DropdownMenuItem
            className={cn(profileMenuRowLinkClass, 'cursor-default')}
            onSelect={(e) => e.preventDefault()}
          >
            <Palette className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">Appearance</span>
            <div
              className="ml-auto shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <ProfileMenuThemeToggle />
            </div>
          </DropdownMenuItem>
        </div>

        <DropdownMenuSeparator className="my-0 bg-trade-shell-border opacity-70" />

        <div className="space-y-0.5 px-1 pb-1 pt-0">
          <DropdownMenuItem asChild>
            <Link
              href={editHref}
              target="_blank"
              rel="noopener noreferrer"
              className={profileMenuRowLinkClass}
            >
              <Settings className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">Settings</span>
              <ChevronRight className={profileMenuChevronClass} aria-hidden />
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            className={cn(
              'group flex cursor-pointer items-center rounded-md px-2.5 py-2 text-sm outline-none transition-colors',
              'bg-[var(--profile-menu-signout-bg)] text-[var(--profile-menu-signout)]',
              'data-[highlighted]:bg-[var(--profile-menu-signout-bg-hover)] data-[highlighted]:text-[var(--profile-menu-signout)]'
            )}
            onSelect={() => signOut()}
          >
            <LogOut className="mr-2 h-4 w-4 shrink-0 text-[var(--profile-menu-signout)]" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium">Sign out</span>
            <ChevronRight
              className={cn(profileMenuChevronClass, 'text-[var(--profile-menu-signout)]')}
              aria-hidden
            />
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
