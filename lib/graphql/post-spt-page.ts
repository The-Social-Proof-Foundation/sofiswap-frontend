import { getMySoGraphQLClient } from '@/lib/myso-graphql-client';
import type { NetworkType } from '@/lib/network-utils';
import type {
  SocialProofTokenPageConfiguration,
  SocialProofTokenPagePoolReservationHolder,
  SocialProofTokenPageProfile,
  SocialProofTokenPageResult,
  SocialProofTokenPageSptPool,
} from '@/lib/graphql/social-proof-token-page';
import { scalarToBigInt } from '@/lib/spt/amounts';
import { firstMediaUrl } from '@/lib/spt/media';
import { readSptPoolState, readSptRules, resolveLiveSptPoolId, type SptPoolState, type SptRules } from '@/lib/spt/pool-state';
import {
  creatorRingPercent,
  mapSocialProofTokenPageToWorkspace,
  type MappedSocialProofTokenWorkspace,
} from '@/lib/social-proof-token-map-workspace';

export type PostSptSubject = {
  postId: string;
  owner: string;
  content: string;
  mediaUrls: unknown;
  createdAt: number;
  enableSpt: boolean;
  sptId: string | null;
  platformId?: string | null;
  revenueManifest?: { usesEscrowRedirect: boolean } | null;
  ownerProfile: {
    address: string;
    username: string | null;
    displayName: string | null;
    profilePhoto: string | null;
    bio: string | null;
    followersCount: number | null;
    followingCount: number | null;
    postCount: number | null;
  } | null;
};

type PlatformRow = { platformId?: string | null; name?: string | null };

export type PostSptPageResult = {
  rules?: SptRules;
  chainState?: SptPoolState | null;
  viewer?: string | null;
  post: PostSptSubject | null;
  ownerProfile: SocialProofTokenPageProfile | null;
  livePool: SocialProofTokenPageSptPool | null;
  reservationHolders: SocialProofTokenPagePoolReservationHolder[];
  reservationPoolId: string | null;
  configuration: SocialProofTokenPageConfiguration | null;
  platforms?: PlatformRow[];
  errors?: Array<{ message: string }>;
};

export const RESOLVE_POST_SPT_QUERY = /* GraphQL */ `
  query SofiSwapResolvePostSpt($postId: ID!) {
    post(id: $postId) {
      postId owner content mediaUrls createdAt enableSpt sptId platformId
      revenueManifest { usesEscrowRedirect }
      ownerProfile {
        address username displayName profilePhoto bio followersCount followingCount postCount
      }
    }
  }
`;

export const POST_SPT_DETAIL_QUERY = /* GraphQL */ `
  query SofiSwapPostSptDetail(
    $postId: ID!
    $owner: MySoAddress!
    $poolId: ID!
    $includePool: Boolean!
    $reservationPoolId: ID!
    $includeReservation: Boolean!
    $chartPoints: Int!
    $limit: Int!
  ) {
    post(id: $postId) {
      postId owner content mediaUrls createdAt enableSpt sptId platformId
      revenueManifest { usesEscrowRedirect }
      ownerProfile {
        address username displayName profilePhoto bio followersCount followingCount postCount
      }
    }
    profile(address: $owner) {
      profileId displayName address username bio website profilePhoto coverPhoto
      followersCount followingCount postCount reservationPoolAddress
      selectedBadge { badgeId badgeName badgeIconUrl badgeMediaUrl badgeType }
      socialProofToken { isActive reservationPercentage }
    }
    sptPool(id: $poolId) @include(if: $includePool) {
      poolId tokenType price priceChange24H marketCap totalSupply volume24H
      creatorEarnings platformEarnings ecosystemEarnings owner
      ownerProfile {
        displayName address username profilePhoto
        selectedBadge { badgeId badgeName badgeIconUrl badgeMediaUrl badgeType }
        socialProofToken { reservationPercentage reservationStatus }
      }
      holders(limit: $limit, offset: 0) {
        address amount associatedId
        profile {
          displayName address username profilePhoto
          selectedBadge { badgeId badgeName badgeIconUrl badgeMediaUrl badgeType }
          socialProofToken { reservationPercentage reservationStatus }
        }
      }
      transactions(limit: $limit, offset: 0) { type amount from timestamp to }
      creatorFeeSettlements(limit: $limit, offset: 0) {
        eventId poolId trader sourcePostId creatorFee walletAmount vaultAmount timestamp
      }
      priceHistory(limit: $chartPoints, offset: 0) {
        poolId price circulatingSupply timestamp transactionId
      }
      reservationHolders(limit: $limit, offset: 0) {
        amount poolId reservedAt reserver totalReserved requiredThreshold thresholdMet
        reserverProfile {
          displayName address username profilePhoto
          selectedBadge { badgeId badgeName badgeIconUrl badgeMediaUrl badgeType }
          socialProofToken { reservationPercentage reservationStatus }
        }
      }
      formerReservationHolders(limit: $limit, offset: 0) {
        amount poolId reservedAt reserver
      }
    }
    reservationHolders: sptReservationHolders(
      poolId: $reservationPoolId
      limit: $limit
      offset: 0
    ) @include(if: $includeReservation) {
      amount poolId poolStatus requiredThreshold reservedAt thresholdMet totalReserved reserver
      reserverProfile {
        displayName address username profilePhoto
        selectedBadge { badgeId badgeName badgeIconUrl badgeMediaUrl badgeType }
        socialProofToken { reservationPercentage reservationStatus }
      }
    }
    platforms(approvedOnly: true, limit: 100, offset: 0) { platformId name }
    sptConfiguration {
      updatedBy postThreshold profileThreshold maxIndividualReservationBps
      maxIndividualReservationAmountProfile maxIndividualReservationAmountPost totalFeeBps
      creatorFeeBps platformFeeBps treasuryFeeBps tradingCreatorFeeBps
      tradingPlatformFeeBps tradingTreasuryFeeBps reservationCreatorFeeBps
      reservationPlatformFeeBps reservationTreasuryFeeBps maxReserversPerPool
      basePrice quadraticCoefficient maxHoldPercentBps tradingEnabled updatedAt transactionId
    }
  }
`;

export async function fetchPostSptPage(input: {
  viewer?: string | null;
  network: NetworkType;
  postId: string;
  chartPoints?: number;
  limit?: number;
}): Promise<PostSptPageResult> {
  const client = getMySoGraphQLClient(input.network);
  const resolved = await client.query<{
    post?: PostSptSubject | null;
    sptPools?: Array<{ poolId: string; holders: Array<{ associatedId: string }> }> | null;
  }>({
    query: RESOLVE_POST_SPT_QUERY,
    variables: { postId: input.postId },
  });
  const post = resolved.data?.post ?? null;
  if (!post) {
    return {
      post: null,
      ownerProfile: null,
      livePool: null,
      reservationHolders: [],
      reservationPoolId: null,
      configuration: null,
      errors: resolved.errors?.length ? resolved.errors : [{ message: 'Post was not found.' }],
    };
  }

  const livePoolId = await resolveLiveSptPoolId(input.network, post.postId);
  const reservationPoolId = livePoolId ? null : post.sptId?.trim() || null;
  const id = livePoolId || reservationPoolId;
  const chainState = id ? await readSptPoolState({
    network: input.network, poolId: id, subjectId: post.postId, viewer: input.viewer,
  }) : null;
  const detail = await client.query<{
    post?: PostSptSubject | null;
    profile?: SocialProofTokenPageProfile | null;
    sptPool?: SocialProofTokenPageSptPool | null;
    reservationHolders?: SocialProofTokenPagePoolReservationHolder[] | null;
    sptConfiguration?: SocialProofTokenPageConfiguration | null;
    platforms?: PlatformRow[] | null;
  }>({
    query: POST_SPT_DETAIL_QUERY,
    variables: {
      postId: post.postId,
      owner: post.owner,
      poolId: livePoolId || '0x0',
      includePool: Boolean(livePoolId),
      reservationPoolId: reservationPoolId || '0x0',
      includeReservation: Boolean(reservationPoolId),
      chartPoints: input.chartPoints ?? 500,
      limit: input.limit ?? 100,
    },
  });
  const pool = detail.data?.sptPool ?? null;
  const poolReservationId = pool?.reservationHolders?.[0]?.poolId?.trim() || null;
  return {
    rules: await readSptRules(input.network),
    chainState,
    viewer: input.viewer,
    post: detail.data?.post ?? post,
    ownerProfile: detail.data?.profile ?? null,
    livePool: pool,
    reservationHolders: detail.data?.reservationHolders ?? pool?.reservationHolders ?? [],
    reservationPoolId: reservationPoolId || poolReservationId,
    configuration: detail.data?.sptConfiguration ?? null,
    platforms: detail.data?.platforms ?? [],
    errors: [...(resolved.errors ?? []), ...(detail.errors ?? [])],
  };
}

/** Matched by name among approved platforms, so no per-network DripDrop ID is needed. */
function isDripDropPost(post: PostSptSubject, platforms: readonly PlatformRow[] = []): boolean {
  const id = post.platformId?.trim().toLowerCase();
  if (!id) return false;
  const platform = platforms.find((row) => row.platformId?.trim().toLowerCase() === id);
  return platform?.name?.toLowerCase().replace(/[\s_-]+/g, '') === 'dripdrop';
}

function percentage(total: bigint, threshold: bigint): number {
  if (threshold <= BigInt(0)) return 0;
  return Math.min(100, Number((total * BigInt(10_000)) / threshold) / 100);
}

export function mapPostSptPageToWorkspace(
  result: PostSptPageResult
): MappedSocialProofTokenWorkspace | null {
  const post = result.post;
  if (!post) return null;
  const config = result.configuration;
  const rows = result.livePool?.reservationHolders?.length
    ? result.livePool.reservationHolders
    : result.reservationHolders;
  const first = rows[0];
  const total = scalarToBigInt(first?.totalReserved) ?? BigInt(0);
  const threshold =
    scalarToBigInt(first?.requiredThreshold) ?? scalarToBigInt(config?.postThreshold) ?? BigInt(0);
  const syntheticProfile: SocialProofTokenPageProfile = {
    profileId: result.ownerProfile?.profileId ?? null,
    displayName: post.ownerProfile?.displayName ?? result.ownerProfile?.displayName ?? null,
    address: post.owner,
    username: post.ownerProfile?.username ?? result.ownerProfile?.username ?? null,
    bio: post.content,
    website: null,
    profilePhoto: post.ownerProfile?.profilePhoto ?? result.ownerProfile?.profilePhoto ?? null,
    coverPhoto: result.ownerProfile?.coverPhoto ?? null,
    followersCount: post.ownerProfile?.followersCount ?? null,
    followingCount: post.ownerProfile?.followingCount ?? null,
    postCount: post.ownerProfile?.postCount ?? null,
    reservationPoolAddress: result.reservationPoolId,
    selectedBadge: result.ownerProfile?.selectedBadge ?? null,
    socialProofToken: post.enableSpt || post.sptId || result.livePool
      ? {
          poolId: result.livePool?.poolId ?? null,
          tokenAddress: result.livePool?.poolId ?? null,
          isActive: Boolean(result.livePool),
          tokenType: 2,
          owner: post.owner,
          createdAt: post.createdAt,
          basePrice: config?.basePrice,
          circulatingSupply: result.livePool?.totalSupply,
          currentPrice: result.livePool?.price ?? config?.basePrice,
          marketCap: result.livePool?.marketCap,
          priceChange24H: result.livePool?.priceChange24H,
          volume24H: result.livePool?.volume24H,
          creatorEarnings: result.livePool?.creatorEarnings,
          platformEarnings: result.livePool?.platformEarnings,
          ecosystemEarnings: result.livePool?.ecosystemEarnings,
          reservationPoolId: result.reservationPoolId,
          reservationStatus: first?.thresholdMet ? 'threshold_met' : 'active',
          reservationPercentage: percentage(total, threshold),
          totalReserved: total.toString(),
          requiredThreshold: threshold.toString(),
          reservationHolders: rows.map((row) => ({
            ...row,
            poolStatus: first?.thresholdMet ? 'threshold_met' : 'active',
            profile: null,
          })),
          formerReservationHolders: [],
        }
      : null,
  };
  const mapped = mapSocialProofTokenPageToWorkspace({
    rules: result.rules,
    chainState: result.chainState,
    viewer: result.viewer,
    profile: syntheticProfile,
    sptPool: result.livePool,
    sptConfiguration: config,
  } satisfies SocialProofTokenPageResult);
  const creator = post.ownerProfile?.displayName || post.ownerProfile?.username || 'creator';
  return {
    ...mapped,
    token: {
      ...mapped.token,
      name: `Post by ${creator}`,
      symbol: 'POST',
      about: post.content,
      address: result.livePool?.poolId ?? result.reservationPoolId ?? post.postId,
    },
    creatorDisplayName: creator,
    postMediaUrl: firstMediaUrl(post.mediaUrls),
    isDripDropPost: isDripDropPost(post, result.platforms),
    // The side card shows the creator, so its ring is their profile token, not this post's.
    creatorRingPercent: creatorRingPercent(result.ownerProfile?.socialProofToken),
    createdAtMs: post.createdAt > 1e12 ? post.createdAt : post.createdAt * 1000,
    subjectObjectId: post.postId,
    ownerAddress: post.owner,
    tokenType: 'Post',
    tokenTypeCode: 2,
  };
}

export type PostEngagement = {
  likes: number;
  comments: number;
  reposts: number;
  tipsMyso: number;
};

const POST_ENGAGEMENT_QUERY = /* GraphQL */ `
  query SofiSwapPostEngagement($postId: ID!) {
    post(id: $postId) { reactionCount commentCount repostCount totalTipVolume }
  }
`;

/** Likes, comments, reposts and tips for a post SPT, as iOS shows them. Null when unavailable. */
export async function fetchPostEngagement(
  network: NetworkType,
  postId: string
): Promise<PostEngagement | null> {
  try {
    const result = await getMySoGraphQLClient(network).query<{
      post?: {
        reactionCount?: number | null;
        commentCount?: number | null;
        repostCount?: number | null;
        totalTipVolume?: string | number | null;
      } | null;
    }>({ query: POST_ENGAGEMENT_QUERY, variables: { postId } });
    const post = result.data?.post;
    if (!post) return null;
    const tips = Number(post.totalTipVolume ?? 0);
    return {
      likes: Math.max(0, post.reactionCount ?? 0),
      comments: Math.max(0, post.commentCount ?? 0),
      reposts: Math.max(0, post.repostCount ?? 0),
      tipsMyso: Number.isFinite(tips) ? tips / 1e9 : 0,
    };
  } catch {
    return null;
  }
}
