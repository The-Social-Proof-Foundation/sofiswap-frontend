'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, type UnderlineTabItem } from '@/components/ui/tabs';
import { useMySocialAuth } from '@/hooks/useMySocialAuth';
import { usePolledResource } from '@/hooks/usePolledResource';
import { useSptPortfolio } from '@/hooks/useSptPortfolio';
import { fetchSptDirectory } from '@/lib/graphql/spt-directory';
import { formatReservationPercent, isProfileReservationStage, reservationFillPercent } from '@/lib/graphql/spt-discovery';
import { useNetwork } from '@/lib/network-provider';
import { postDirectoryThumbUrl, profileDirectoryThumbUrl } from '@/lib/spt/media';
import { sptOwnedSubjectKeys, sptSubjectKey } from '@/lib/spt/owned-positions';
import { tradeSptPath, tradeSptPostPath } from '@/lib/trade-route-path';
import { cn } from '@/lib/utils';
import { profileRingLayout, SptAvatarRing } from '@/components/trade/spt-avatar-ring';

function short(value: string) { return value.length > 19 ? `${value.slice(0, 8)}…${value.slice(-8)}` : value; }

/** Avatar inside its Social Proof Token ring: the ring fills with the reservation progress. */
function DirectoryThumb({
  kind,
  src,
  alt,
  reserved,
}: {
  kind: 'profile' | 'post';
  src: string | null;
  alt: string;
  /** Reservation fill, 0–100. Live (trading) tokens draw a full ring. */
  reserved: number;
}) {
  const post = kind === 'post';
  const { stroke, inset } = profileRingLayout(44);
  const fallback = post ? <FileText className="h-3.5 w-3.5" /> : <UserRound className="h-3.5 w-3.5" />;
  return (
    <span className="relative grid h-11 w-11 shrink-0 place-items-center">
      {post ? (
        <span className="relative flex h-9 w-[27px] items-center justify-center overflow-hidden rounded-[3px] bg-muted">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            fallback
          )}
        </span>
      ) : (
        <span className="absolute flex items-center justify-center overflow-hidden rounded-full border border-border bg-muted" style={{ inset }}>
          {src ? (
            // Absolute so a wide photo cannot stretch the row.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            fallback
          )}
        </span>
      )}
      <SptAvatarRing photo={src} percent={reserved} size={44} stroke={post ? 1.5 : stroke} post={post} />
    </span>
  );
}

type DirectoryFilter = 'all' | 'profile' | 'post';

const DIRECTORY_FILTER_TABS: UnderlineTabItem[] = [
  { id: 'all', label: 'All' },
  { id: 'profile', label: 'Profiles' },
  { id: 'post', label: 'Posts' },
];

export function SptMarketDirectory() {
  const router = useRouter();
  const { currentNetwork } = useNetwork();
  const { displayAddress, isAuthenticated } = useMySocialAuth();
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState<DirectoryFilter>('all');
  const load = useCallback(() => fetchSptDirectory({ network: currentNetwork, offset: page * 50 }), [currentNetwork, page]);
  const { data, error, isLoading, revalidate } = usePolledResource(`${currentNetwork}:${page}`, load, 30_000);
  const portfolio = useSptPortfolio({
    network: currentNetwork,
    owner: displayAddress,
    enabled: isAuthenticated && Boolean(displayAddress),
  });
  const ownedKeys = useMemo(() => sptOwnedSubjectKeys(portfolio.positions), [portfolio.positions]);
  const rows = useMemo(() => {
    const profiles = (data?.profiles ?? []).map((p) => ({
      id: p.address, kind: 'profile' as const, title: p.displayName || p.username || short(p.address),
      detail: p.username ? `@${p.username}` : short(p.address), href: tradeSptPath(p.address),
      status: isProfileReservationStage(p)
        ? formatReservationPercent(reservationFillPercent(p.socialProofToken?.reservationPercentage) ?? 0)
        : p.socialProofToken?.poolId || p.socialProofToken?.isActive
          ? 'Trading'
          : 'Enabled',
      reserved: isProfileReservationStage(p)
        ? reservationFillPercent(p.socialProofToken?.reservationPercentage) ?? 0
        : p.socialProofToken?.poolId || p.socialProofToken?.isActive
          ? 100
          : 0,
      thumbUrl: profileDirectoryThumbUrl(p.profilePhoto),
    }));
    const posts = (data?.posts ?? []).map((p) => ({
      id: p.postId, kind: 'post' as const, title: p.content.replace(/\s+/g, ' ').trim() || 'Untitled post',
      detail: p.ownerProfile?.username ? `@${p.ownerProfile.username}` : p.ownerProfile?.displayName || short(p.owner),
      href: tradeSptPostPath(p.postId), status: 'Enabled', reserved: 0,
      thumbUrl: postDirectoryThumbUrl(p.mediaUrls, p.ownerProfile?.profilePhoto),
    }));
    return [...profiles, ...posts].filter((row) => filter === 'all' || row.kind === filter);
  }, [data, filter]);
  return (
    <section className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain font-satoshi">
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div><p className="text-xs font-semibold uppercase tracking-widest text-primary">Social markets</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Social Proof Tokens</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">Reserve profile and post tokens before launch, or trade them once live.</p></div>
        </div>
        <div className="mt-8">
          <Tabs
            tabs={DIRECTORY_FILTER_TABS}
            activeTab={filter}
            onTabChange={(id) => {
              setFilter(id as DirectoryFilter);
              setPage(0);
            }}
            aria-label="Token types"
            listClassName="w-fit gap-3 pb-1"
            triggerClassName="px-2 py-1 font-medium"
          />
        </div>
        <div className="mt-6 overflow-hidden rounded-xl border border-trade-shell bg-foreground/[0.03]">
          {error ? <div className="py-12 text-center" role="alert"><p className="text-sm text-destructive">{error}</p><Button variant="outline" onClick={revalidate} className="mt-4">Try again</Button></div>
            : !data && isLoading ? <p className="py-12 text-center text-sm text-muted-foreground" role="status">Loading enabled Social Proof Tokens…</p>
              : rows.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">{data?.hasNext ? 'No enabled Social Proof Tokens on this page. Try the next page.' : 'No enabled Social Proof Tokens to show on this page yet.'}</p>
                : (
                  <table className="w-full table-fixed text-sm" aria-label="Social Proof Tokens">
                    <colgroup>
                      <col />
                      <col className="hidden w-28 sm:table-column" />
                      <col className="w-28" />
                      <col className="w-10" />
                    </colgroup>
                    <thead className="border-b border-trade-shell bg-foreground/[0.05] text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-4 py-2 text-left font-normal">Token</th>
                        <th scope="col" className="hidden px-4 py-2 text-left font-normal sm:table-cell">Type</th>
                        <th scope="col" className="whitespace-nowrap px-4 py-2 text-right font-normal">Status</th>
                        <th scope="col" className="py-2"><span className="sr-only">Open</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-trade-shell">
                      {rows.map((row) => {
                        const owned = ownedKeys.has(sptSubjectKey(row.kind, row.id));
                        const percent = /%$/.test(row.status);
                        return (
                          <tr
                            key={`${row.kind}:${row.id}`}
                            // The whole row opens the token; the name link carries keyboard and screen-reader access.
                            onClick={() => router.push(row.href)}
                            className="group cursor-pointer transition-colors hover:bg-foreground/[0.06]"
                          >
                            <td className="px-4 py-2.5">
                              <div className="flex min-w-0 items-center gap-3">
                                <DirectoryThumb kind={row.kind} src={row.thumbUrl} alt="" reserved={row.reserved} />
                                <div className="min-w-0">
                                  <Link
                                    href={row.href}
                                    onClick={(e) => e.stopPropagation()}
                                    className="block truncate font-medium text-[#1c2820] outline-none focus-visible:underline dark:text-[#e8ece9]"
                                  >
                                    {row.title}
                                  </Link>
                                  <span className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                                    <span className="truncate">{row.detail}</span>
                                    {owned ? <span className="shrink-0 rounded-full bg-foreground/10 px-2 py-px text-[10px] font-medium text-[#1c2820] dark:text-[#e8ece9]">Owned</span> : null}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{row.kind === 'profile' ? 'Profile' : 'Post'}</td>
                            <td className="px-4 py-2.5 text-right">
                              <span className={cn('tabular-nums', percent ? 'text-sm font-medium text-foreground' : 'text-[11px] uppercase tracking-wide text-muted-foreground')}>
                                {row.status}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">
                              <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
          {/* Paging in its own footer row, as MySocial's table footer. */}
          <div className="flex items-center justify-between gap-3 border-t border-trade-shell bg-foreground/[0.05] px-4 py-2">
            <span className="text-xs text-muted-foreground">
              Showing {rows.length} {rows.length === 1 ? 'token' : 'tokens'} - Page {page + 1}
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" disabled={page === 0 || isLoading} onClick={() => setPage((n) => n - 1)} className="h-8 gap-0.5 pl-2.5 pr-3.5 text-xs">
                <ChevronLeft className="h-4 w-4" aria-hidden />
                Previous
              </Button>
              <Button type="button" variant="secondary" disabled={!data?.hasNext || isLoading} onClick={() => setPage((n) => n + 1)} className="h-8 gap-0.5 pl-3.5 pr-2.5 text-xs">
                Next
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
