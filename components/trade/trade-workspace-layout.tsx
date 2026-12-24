'use client';

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import { TradeActivityEmptyState } from '@/components/trade/trade-activity-empty-state';
import {
  TradePanelCenteredState,
  TradePanelCenteredStateFrame,
} from '@/components/trade/trade-panel-centered-state';
import { BookHistoryPanel } from './book-history-panel';
import { TradeHistoryPanel } from '@/components/trade/trade-history-panel';
import { TradeOpenOrdersTable } from '@/components/trade/trade-open-orders-table';
import { TradeOrderBookPanel } from '@/components/trade/trade-order-book-panel';
import { TradeOrderPanel } from '@/components/trade/trade-order-panel';
import { TradeUserTradeHistoryTable } from '@/components/trade/trade-user-trade-history-table';
import { Tabs, type UnderlineTabItem } from '@/components/ui/tabs';
import { useAccountOpenOrders } from '@/hooks/useAccountOpenOrders';
import { useAccountTradeHistory } from '@/hooks/useAccountTradeHistory';
import { useTradeSignIn } from '@/hooks/useTradeSignIn';
import { useMySocialAuth } from '@/hooks/useMySocialAuth';
import { usePoolBalanceManagerBalances } from '@/hooks/usePoolBalanceManagerBalances';
import { usePoolOnchainMeta } from '@/hooks/usePoolOnchainMeta';
import { usePoolOrderBook } from '@/hooks/usePoolOrderBook';
import { usePoolTrades } from '@/hooks/usePoolTrades';
import { useTradingSetupStatus } from '@/hooks/useTradingSetupStatus';
import { orderbookTradingNetwork } from '@/lib/orderbook/config';
import { getOrderbookIndexerRestBase, tradeTapeIndexerUnsetDetail } from '@/lib/orderbook-indexer/ohlcv';
import { useNetwork } from '@/lib/network-provider';
import { executeCancelPoolOrder } from '@/lib/tx/cancel-order';
import { executePlaceLimitOrder } from '@/lib/tx/place-limit-order';
import { executePlaceMarketOrder } from '@/lib/tx/place-market-order';
import { executeWalletSwap } from '@/lib/tx/swap-from-wallet';
import { recordWalletSwapDigest } from '@/lib/trade/wallet-swap-digests';
import { useTradeFunds } from '@/hooks/useTradeFunds';
import { poolTickerForKey, spotAssetSymbolDisplay } from '@/lib/trade/trade-pool-catalog';
import { generateClientOrderId } from '@/lib/trade/order-placement-utils';
import { ORDERBOOK_DEFAULT_LEVELS_PER_SIDE } from '@/lib/trade/orderbook-types';
import { tradePanelTabsClass, tradeRailWellClass } from '@/lib/trade-shell-styles';
import { cn } from '@/lib/utils';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

const DESKTOP_QUERY = '(min-width: 1024px)';
const RAIL_WIDTH = 'clamp(16.5rem, 18vw, 22rem)';
const ORDER_FORM_WIDTH = 'calc(clamp(17rem, 19vw, 23rem) + 1rem)';
const panelTabListClass = 'h-10 gap-0 pb-0';
const drawerTransition = 'motion-safe:transition-[width] motion-safe:duration-[120ms] motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]';
/** Open trades height bounds (% of vertical split to the left of the swap column). */
const OPEN_TRADES_MIN_PCT = 4.25;
const OPEN_TRADES_MAX_PCT = 32;

// The two panels can remount independently on resize, collapse or route refresh.
function usePanelTab(key: string, options: readonly string[]) {
  const [tab, setTab] = useState(() => {
    try {
      const saved = sessionStorage.getItem(key);
      if (saved && options.includes(saved)) return saved;
    } catch {
      // Storage may be disabled.
    }
    return options[0];
  });
  const select = (next: string) => {
    if (!options.includes(next)) return;
    setTab(next);
    try {
      sessionStorage.setItem(key, next);
    } catch {
      // Keep the in-memory selection.
    }
  };
  return [tab, select] as const;
}

function OpenTradesSection({
  className,
  poolName,
  refreshNonce = 0,
}: {
  className?: string;
  poolName: string;
  /** Incremented by the parent after a trade/deposit to trigger refresh. */
  refreshNonce?: number;
}) {
  const { currentNetwork } = useNetwork();
  const tradeOb = orderbookTradingNetwork(currentNetwork);
  const {
    isAuthenticated,
    isLoading: authLoading,
    displayAddress,
    signIn,
    keypair,
  } = useMySocialAuth();
  const [segment, setSegment] = usePanelTab('sofiswap.activity', ['open-orders', 'my-trades', 'trade-history']);
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null);

  const openOrdersTabActive = segment === 'open-orders';
  const tradeHistoryTabActive = segment === 'trade-history';
  const myTradesTabActive = segment === 'my-trades';

  const tradingSetup = useTradingSetupStatus({
    isAuthenticated,
    displayAddress,
    authLoading,
    network: currentNetwork,
    enabled: isAuthenticated && !authLoading,
  });

  const {
    rows: openOrderRows,
    error: openOrdersError,
    isLoading: openOrdersLoading,
    refresh: refreshOpenOrders,
  } = useAccountOpenOrders({
    poolName,
    obNet: tradeOb,
    primaryBalanceManagerId: tradingSetup.primaryBalanceManagerId,
    enabled:
      openOrdersTabActive &&
      isAuthenticated &&
      !authLoading &&
      Boolean(tradeOb) &&
      Boolean(tradingSetup.primaryBalanceManagerId),
  });

  const {
    data: poolTrades,
    error: poolTradesError,
    isLoading: poolTradesLoading,
    refresh: refreshPoolTrades,
  } = usePoolTrades({
    poolName,
    enabled: Boolean(poolName.trim()),
  });

  const {
    data: myTradeRows,
    error: myTradesError,
    isLoading: myTradesLoading,
    refresh: refreshMyTrades,
  } = useAccountTradeHistory({
    poolName,
    balanceManagerId: tradingSetup.primaryBalanceManagerId,
    owner: displayAddress,
    enabled:
      myTradesTabActive &&
      isAuthenticated &&
      !authLoading &&
      Boolean(tradingSetup.primaryBalanceManagerId || displayAddress),
  });

  // Trigger refresh when the parent signals a trade/deposit completed.
  useEffect(() => {
    if (refreshNonce <= 0) return;
    refreshOpenOrders();
    refreshPoolTrades();
    refreshMyTrades();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshNonce]);

  const tradeTapeEmptyDetail = useMemo(() => {
    if (!getOrderbookIndexerRestBase(currentNetwork)) {
      return tradeTapeIndexerUnsetDetail();
    }
    if (process.env.NODE_ENV === 'development') {
      return 'If this stays empty, ensure the indexer has a pools row for this market name and order_fills is populated.';
    }
    return undefined;
  }, [currentNetwork]);

  const tradeHistoryCount = poolTrades.length;
  const myTradesCount = myTradeRows.length;

  const tabs = useMemo((): UnderlineTabItem[] => {
    const tradeHistorySuffix =
      tradeHistoryCount > 0 ? (
        <span className="text-[13px] font-medium tabular-nums text-muted-foreground">
          ({tradeHistoryCount})
        </span>
      ) : undefined;
    const myTradesSuffix =
      myTradesCount > 0 ? (
        <span className="text-[13px] font-medium tabular-nums text-muted-foreground">
          ({myTradesCount})
        </span>
      ) : undefined;

    return [
      { id: 'open-orders', label: 'Open Orders' },
      {
        id: 'my-trades',
        label: 'My Trades',
        suffix: myTradesSuffix,
      },
      {
        // Every fill in this market, not just the trader's.
        id: 'trade-history',
        label: 'Market Trades',
        suffix: tradeHistorySuffix,
      },
    ];
  }, [tradeHistoryCount, myTradesCount]);

  const onGetStarted = useTradeSignIn(signIn);

  /** Sign-in CTA only for guests; hide while auth is still resolving to avoid flashing the wrong state. */
  const showSignInOnEmpty = !authLoading && !isAuthenticated;

  const onCancelOrder = useCallback(
    async (orderId: string) => {
      const tradeOb = orderbookTradingNetwork(currentNetwork);
      if (!tradeOb) {
        toast.error('Cancel unavailable', {
          description: 'Order cancel is not available on this network.',
        });
        return;
      }
      if (!displayAddress || !keypair) {
        toast.error('Signing unavailable', {
          description: 'Connect a wallet that can sign transactions.',
        });
        return;
      }
      const managerId = tradingSetup.primaryBalanceManagerId;
      if (!managerId) {
        toast.error('Trading setup incomplete', {
          description: 'Balance manager not found for this wallet.',
        });
        return;
      }
      setCancelingOrderId(orderId);
      try {
        await executeCancelPoolOrder({
          network: currentNetwork,
          obNet: tradeOb,
          poolKey: poolName.trim(),
          orderId,
          balanceManagerObjectId: managerId,
          sender: displayAddress,
          signer: keypair,
        });
        toast.success('Order canceled');
        refreshOpenOrders();
        refreshPoolTrades();
      } catch (e) {
        toast.error('Could not cancel order', {
          description: e instanceof Error ? e.message : String(e),
        });
      } finally {
        setCancelingOrderId(null);
      }
    },
    [
      displayAddress,
      keypair,
      tradingSetup.primaryBalanceManagerId,
      currentNetwork,
      poolName,
      refreshOpenOrders,
      refreshPoolTrades,
    ]
  );

  const renderEmptyState = () => (
    <TradeActivityEmptyState
      message={segment === 'my-trades' ? 'No trades yet' : 'No open orders'}
      showGetStarted={showSignInOnEmpty}
      onGetStarted={onGetStarted}
    />
  );

  return (
    <section
      className={cn(
        'flex min-h-0 min-w-0 flex-col overflow-hidden border-t border-trade-shell',
        tradeRailWellClass,
        className
      )}
      aria-label="Open orders and trade history"
    >
      <div className={cn('shrink-0 overflow-x-auto overflow-y-hidden', tradePanelTabsClass)}>
        <Tabs
          tabs={tabs}
          activeTab={segment}
          onTabChange={setSegment}
          aria-label="Panel view"
          listClassName="h-9 gap-0 pb-0"
          tabStripInsetClassName="px-0"
          triggerClassName="h-full px-2 sm:px-4 py-0 font-medium [&>span]:text-xs sm:[&>span]:text-sm"
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        {segment === 'open-orders' ? (
          openOrdersTabActive &&
          isAuthenticated &&
          !authLoading &&
          tradeOb &&
          tradingSetup.isLoading ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                variant="muted"
                headline="Loading wallet setup…"
                message=""
              />
            </TradePanelCenteredStateFrame>
          ) : openOrdersTabActive && isAuthenticated && !authLoading && tradeOb && tradingSetup.error ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                headline="Trading setup unavailable"
                message={tradingSetup.error}
                headlineClassName="text-primary"
              />
            </TradePanelCenteredStateFrame>
          ) : openOrdersLoading && openOrderRows.length === 0 ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                variant="muted"
                headline="Loading open orders…"
                message=""
              />
            </TradePanelCenteredStateFrame>
          ) : openOrdersError ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                headline="Unable to load open orders"
                message={openOrdersError}
                onRetry={refreshOpenOrders}
              />
            </TradePanelCenteredStateFrame>
          ) : openOrderRows.length > 0 ? (
            <TradeOpenOrdersTable
              rows={openOrderRows}
              onCancelOrder={
                tradeOb && keypair && tradingSetup.primaryBalanceManagerId ? onCancelOrder : undefined
              }
              cancelingOrderId={cancelingOrderId}
            />
          ) : (
            renderEmptyState()
          )
        ) : null}

        {segment === 'trade-history' ? (
          tradeHistoryTabActive && poolTradesLoading && poolTrades.length === 0 ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                variant="muted"
                headline="Loading trade history…"
                message=""
              />
            </TradePanelCenteredStateFrame>
          ) : (
            <TradeHistoryPanel
              className="min-h-0"
              poolName={poolName}
              trades={poolTrades}
              isLoading={poolTradesLoading}
              error={poolTradesError}
              emptyDetail={tradeTapeEmptyDetail}
            />
          )
        ) : null}

        {segment === 'my-trades' ? (
          myTradesTabActive && !isAuthenticated && !authLoading ? (
            renderEmptyState()
          ) : myTradesTabActive && authLoading ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                variant="muted"
                headline="Loading wallet…"
                message=""
              />
            </TradePanelCenteredStateFrame>
          ) : myTradesTabActive && !tradingSetup.primaryBalanceManagerId && !tradingSetup.isLoading ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                variant="muted"
                headline="No balance manager yet"
                message="Complete trading setup to see your trade history."
              />
            </TradePanelCenteredStateFrame>
          ) : myTradesTabActive && myTradesLoading && myTradeRows.length === 0 ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                variant="muted"
                headline="Loading your trades…"
                message=""
              />
            </TradePanelCenteredStateFrame>
          ) : myTradesTabActive && myTradesError ? (
            <TradePanelCenteredStateFrame>
              <TradePanelCenteredState
                headline="Unable to load your trades"
                message={myTradesError}
                onRetry={refreshMyTrades}
              />
            </TradePanelCenteredStateFrame>
          ) : myTradesTabActive && myTradeRows.length > 0 ? (
            <TradeUserTradeHistoryTable rows={myTradeRows} />
          ) : myTradesTabActive ? (
            renderEmptyState()
          ) : null
        ) : null}
      </div>
    </section>
  );
}


const orderBookRailTabs: UnderlineTabItem[] = [
  { id: 'orderbook', label: 'Orderbook' },
  { id: 'book-history', label: 'History' },
];

function OrderBookSection({
  className,
  poolName,
}: {
  className?: string;
  poolName: string;
}) {
  const { currentNetwork } = useNetwork();
  const [segment, setSegment] = usePanelTab('sofiswap.book', ['orderbook', 'book-history']);

  const { baseSymbol, quoteSymbol } = useMemo(() => {
    const { base, quote } = poolTickerForKey(currentNetwork, poolName);
    return {
      baseSymbol: spotAssetSymbolDisplay(base),
      quoteSymbol: spotAssetSymbolDisplay(quote),
    };
  }, [currentNetwork, poolName]);

  const {
    data: orderBook,
    error: orderBookError,
    isLoading: orderBookLoading,
  } = usePoolOrderBook({ poolName, enabled: segment === 'orderbook' });

  return (
    <div
      className={cn(
        'flex min-h-0 min-w-0 flex-col overflow-hidden border-t border-trade-shell md:border-t-0',
        tradeRailWellClass,
        className
      )}
      aria-label="Orderbook"
    >
      <div className={cn('flex shrink-0 items-center', tradePanelTabsClass)}>
        <Tabs
          tabs={orderBookRailTabs}
          activeTab={segment}
          onTabChange={setSegment}
          aria-label="Orderbook panel"
          className="min-w-0 flex-1"
          listClassName={panelTabListClass}
          tabStripInsetClassName="px-0"
          triggerClassName="h-full px-3 py-1 text-[13px] font-semibold"
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {segment === 'orderbook' ? (
          <TradeOrderBookPanel
            baseSymbol={baseSymbol}
            quoteSymbol={quoteSymbol}
            snapshot={orderBook}
            isLoading={orderBookLoading}
            error={orderBookError}
            maxLevelsPerSide={ORDERBOOK_DEFAULT_LEVELS_PER_SIDE}
          />
        ) : (
          <BookHistoryPanel
            poolName={poolName}
            baseSymbol={baseSymbol}
            quoteSymbol={quoteSymbol}
          />
        )}
      </div>
    </div>
  );
}

type SwapSideSegment = 'buy' | 'sell';
type SwapOrderTypeSegment = 'market' | 'limit';

const swapOrderTypeTabs = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
] as const;

function SwappingInputsSection({
  className,
  style,
  poolName,
  onTradeComplete,
}: {
  className?: string;
  style?: CSSProperties;
  poolName: string;
  /** Called after a successful trade so the parent can refresh sibling panels. */
  onTradeComplete?: () => void;
}) {
  const { currentNetwork } = useNetwork();
  const tradeOb = orderbookTradingNetwork(currentNetwork);
  const [side, setSide] = useState<SwapSideSegment>('buy');
  const [orderType, setOrderType] = useState<SwapOrderTypeSegment>('market');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const orderSubmitLock = useRef(false);

  const {
    isAuthenticated,
    isLoading: authLoading,
    displayAddress,
    keypair,
  } = useMySocialAuth();

  const tradingSetup = useTradingSetupStatus({
    isAuthenticated,
    displayAddress,
    authLoading,
    network: currentNetwork,
    enabled: isAuthenticated && !authLoading,
  });

  const managerId = tradingSetup.primaryBalanceManagerId;
  const obNet = tradeOb;
  const balanceEnabled =
    isAuthenticated && !authLoading && Boolean(obNet) && Boolean(managerId) && Boolean(displayAddress);

  const {
    data: orderBook,
    error: orderBookError,
    refresh: refreshOrderBook,
  } = usePoolOrderBook({ poolName, enabled: Boolean(poolName.trim()) });

  const {
    data: onchainMeta,
    error: onchainMetaError,
    refresh: refreshOnchainMeta,
  } = usePoolOnchainMeta({
    poolName,
    obNet: tradeOb,
    enabled: Boolean(tradeOb) && Boolean(poolName.trim()),
  });

  const {
    baseBalance,
    quoteBalance,
    error: balancesError,
    refresh: refreshBalances,
  } = usePoolBalanceManagerBalances({
    network: currentNetwork,
    obNet: tradeOb,
    poolName,
    primaryBalanceManagerId: managerId,
    displayAddress,
    enabled: balanceEnabled,
  });

  // Wallet balances for this pair: market orders can be paid straight from the wallet.
  const walletFunds = useTradeFunds(currentNetwork, poolName, displayAddress, managerId, Boolean(displayAddress));
  const walletBaseBalance = walletFunds.data?.base.wallet ?? null;
  const walletQuoteBalance = walletFunds.data?.quote.wallet ?? null;
  const refreshWallet = walletFunds.revalidate;

  const midPrice = orderBook?.midPrice ?? null;
  const bestBid = orderBook?.bids[0]?.price ?? null;
  const bestAsk = orderBook?.asks.length ? orderBook.asks[orderBook.asks.length - 1]!.price : null;
  const bookParams = onchainMeta?.bookParams ?? null;
  const takerFee = onchainMeta?.tradeParams.takerFee ?? null;

  /**
   * Each of these nulls its data on failure, which independently disables order entry. They
   * used to be discarded, so a dev-inspect hiccup greyed out Buy/Sell with "Available —" and
   * dead percentage buttons and no explanation of why.
   */
  const orderEntryError = balancesError ?? onchainMetaError ?? orderBookError ?? null;

  const refreshLocalAfterTrade = useCallback(() => {
    refreshOrderBook();
    refreshOnchainMeta();
    refreshBalances();
    refreshWallet();
  }, [refreshOrderBook, refreshOnchainMeta, refreshBalances, refreshWallet]);

  const onSubmitOrder = useCallback(
    async (input: {
      side: SwapSideSegment;
      orderType: SwapOrderTypeSegment;
      amount: number;
      limitPrice?: number;
      spendAmount: number;
    }) => {
      if (orderSubmitLock.current) return;
      if (!displayAddress || !keypair) {
        toast.error('Signing unavailable', {
          description: 'Connect a wallet that can sign transactions.',
        });
        return;
      }
      // Market orders the trading balance can't cover are swapped straight from the wallet.
      const spend = input.spendAmount;
      const tradingCovers = (input.side === 'buy' ? quoteBalance : baseBalance) ?? 0;
      const walletCovers = (input.side === 'buy' ? walletQuoteBalance : walletBaseBalance) ?? 0;
      const fromWallet = input.orderType === 'market' && !(managerId && tradingCovers >= spend);
      if (fromWallet && walletCovers < spend) {
        toast.error('Not enough balance', {
          description:
            tradingCovers > 0
              ? 'Your wallet and trading balances can’t be combined for one order. Deposit or withdraw first.'
              : 'Add funds to your wallet to place this order.',
        });
        return;
      }
      if (!fromWallet && !managerId) {
        toast.error('Trading setup incomplete', {
          description: 'Balance manager not found for this wallet.',
        });
        return;
      }

      const clientOrderId = generateClientOrderId();
      orderSubmitLock.current = true;
      setIsSubmitting(true);
      try {
        if (fromWallet) {
          const swap = await executeWalletSwap({
            network: currentNetwork,
            obNet: tradeOb,
            poolKey: poolName.trim(),
            side: input.side,
            amount: spend,
            sender: displayAddress,
            signer: keypair,
          });
          // Its fills go through a one-off manager; the digest is how My Trades finds them.
          recordWalletSwapDigest(currentNetwork, displayAddress, swap.digest);
        } else if (input.orderType === 'limit') {
          await executePlaceLimitOrder({
            network: currentNetwork,
            obNet: tradeOb,
            poolKey: poolName.trim(),
            balanceManagerObjectId: managerId!,
            side: input.side,
            price: input.limitPrice!,
            quantity: input.amount,
            clientOrderId,
            sender: displayAddress,
            signer: keypair,
          });
        } else {
          await executePlaceMarketOrder({
            network: currentNetwork,
            obNet: tradeOb,
            poolKey: poolName.trim(),
            balanceManagerObjectId: managerId!,
            side: input.side,
            quantity: input.amount,
            clientOrderId,
            sender: displayAddress,
            signer: keypair,
          });
        }
        toast.success(
          fromWallet
            ? `${input.side === 'buy' ? 'Bought' : 'Sold'} from your wallet`
            : `${input.side === 'buy' ? 'Buy' : 'Sell'} order placed`
        );
        refreshLocalAfterTrade();
        onTradeComplete?.();
      } catch (e) {
        toast.error('Could not place order', {
          description: e instanceof Error ? e.message : String(e),
        });
      } finally {
        orderSubmitLock.current = false;
        setIsSubmitting(false);
      }
    },
    [
      tradeOb,
      displayAddress,
      keypair,
      managerId,
      currentNetwork,
      poolName,
      refreshLocalAfterTrade,
      onTradeComplete,
      baseBalance,
      quoteBalance,
      walletBaseBalance,
      walletQuoteBalance,
    ]
  );

  return (
    <aside
      className={cn(
        'flex min-h-0 min-w-0 flex-col overflow-hidden border-t border-trade-shell bg-background',
        className
      )}
      style={style}
      aria-label="Swapping inputs"
    >
      <div className={cn('flex shrink-0 items-center', tradePanelTabsClass)}>
        <Tabs
          tabs={[...swapOrderTypeTabs]}
          activeTab={orderType}
          onTabChange={(id) => setOrderType(id as SwapOrderTypeSegment)}
          aria-label="Order type"
          className="min-w-0 flex-1"
          listClassName={panelTabListClass}
          tabStripInsetClassName="px-0"
          triggerClassName="h-full px-3 py-1 text-[13px] font-semibold"
        />
      </div>
      <TradeOrderPanel
        poolName={poolName}
        side={side}
        onSideChange={setSide}
        orderType={orderType}
        midPrice={midPrice}
        bestBid={bestBid}
        bestAsk={bestAsk}
        baseBalance={baseBalance}
        quoteBalance={quoteBalance}
        walletBaseBalance={walletBaseBalance}
        walletQuoteBalance={walletQuoteBalance}
        bookParams={bookParams}
        takerFee={takerFee}
        isSubmitting={isSubmitting}
        dataError={orderEntryError}
        onRetryData={refreshLocalAfterTrade}
        onSubmitOrder={onSubmitOrder}
        className="text-left"
      />
    </aside>
  );
}

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    setIsDesktop(mq.matches);
    const onChange = () => setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export function TradeWorkspaceLayout({
  chart,
  poolName = 'MYSO_MYUSD',
  className,
}: {
  chart: (bookToggle: ReactNode) => ReactNode;
  poolName?: string;
  className?: string;
}) {
  const isDesktop = useIsDesktop();
  const [orderBookCollapsed, setOrderBookCollapsed] = useState(false);
  const [drawerClosing, setDrawerClosing] = useState(false);
  const [tradeRefreshNonce, setTradeRefreshNonce] = useState(0);

  const toggleOrderBook = useCallback(() => {
    setDrawerClosing(!orderBookCollapsed && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    setOrderBookCollapsed(!orderBookCollapsed);
  }, [orderBookCollapsed]);

  // Keep the rows visible during exit, then unmount to stop polling.
  // A canceled transition (e.g. switching layouts) may never emit transitionend.
  useEffect(() => {
    if (!drawerClosing) return;
    const timer = window.setTimeout(() => setDrawerClosing(false), 170);
    return () => window.clearTimeout(timer);
  }, [drawerClosing]);

  const handleTradeComplete = useCallback(() => {
    setTradeRefreshNonce((n) => n + 1);
  }, []);

  const handleClass =
    'w-px shrink-0 bg-trade-shell-border after:bg-trade-shell-border focus-visible:ring-offset-background';

  if (!isDesktop) {
    return (
      <div
        className={cn('flex w-full shrink-0 flex-col overflow-x-hidden', className)}
        aria-label="Trading workspace"
      >
        {/* Mobile stack: chart (capped) → order book → swap → activity; parent scrolls. */}
        <div className="flex h-[clamp(25rem,55svh,36rem)] shrink-0 flex-col overflow-hidden border-b border-trade-shell">
          {chart(null)}
        </div>
        <div className="flex h-[min(28vh,16rem)] min-h-[14rem] max-h-[18.5rem] shrink-0 flex-col overflow-hidden">
          <OrderBookSection
            poolName={poolName}
            className="h-full min-h-0 flex-1 border-t-0"
          />
        </div>
        <SwappingInputsSection
          poolName={poolName}
          className="shrink-0"
          onTradeComplete={handleTradeComplete}
        />
        <OpenTradesSection
          poolName={poolName}
          className="h-[min(40vh,19rem)] min-h-[13rem] shrink-0"
          refreshNonce={tradeRefreshNonce}
        />
      </div>
    );
  }

  return (
    <div
      className={cn('flex h-full min-h-0 flex-1 flex-row overflow-hidden', className)}
      aria-label="Trading workspace"
    >
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-trade-shell md:border-r">
        <ResizablePanelGroup
          direction="vertical"
          autoSaveId="sofiswap-trade-chart-v"
          className="h-full min-h-0 flex-1"
        >
          <ResizablePanel
            defaultSize={76}
            minSize={52}
            maxSize={99}
            order={1}
            className="min-h-0 min-w-0"
          >
            <div className="flex h-full min-h-0 min-w-0 overflow-hidden">
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                {chart(
                  <button
                    type="button"
                    onClick={toggleOrderBook}
                    aria-expanded={!orderBookCollapsed}
                    aria-controls="trade-orderbook-panel"
                    aria-label={orderBookCollapsed ? 'Show order book and history panel' : 'Hide order book and history panel'}
                    title={orderBookCollapsed ? 'Show order book' : 'Hide order book'}
                    className="inline-flex h-14 w-14 shrink-0 items-center justify-center border-b border-trade-shell text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    {orderBookCollapsed ? <PanelRightOpen size={16} aria-hidden /> : <PanelRightClose size={16} aria-hidden />}
                  </button>
                )}
              </div>
              <div
                id="trade-orderbook-panel"
                aria-hidden={orderBookCollapsed}
                inert={orderBookCollapsed}
                className={cn('h-full shrink-0 overflow-hidden', drawerTransition)}
                style={{ width: orderBookCollapsed ? 0 : RAIL_WIDTH }}
                onTransitionEnd={(event) => {
                  if (event.target === event.currentTarget && event.propertyName === 'width') setDrawerClosing(false);
                }}
              >
                <div className="h-full border-l border-trade-shell" style={{ width: RAIL_WIDTH }}>
                  {(!orderBookCollapsed || drawerClosing) && (
                    <OrderBookSection className="h-full border-t-0" poolName={poolName} />
                  )}
                </div>
              </div>
            </div>
          </ResizablePanel>
          <ResizableHandle className={handleClass} />
          <ResizablePanel
            id="trade-open-trades-panel"
            order={2}
            defaultSize={24}
            minSize={OPEN_TRADES_MIN_PCT}
            maxSize={OPEN_TRADES_MAX_PCT}
            className="min-h-0 min-w-0"
          >
            <OpenTradesSection
              className="h-full min-h-0 border-t-0"
              poolName={poolName}
              refreshNonce={tradeRefreshNonce}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>

      <SwappingInputsSection
        poolName={poolName}
        className={cn('box-border h-full shrink-0 border-t-0 border-l border-trade-shell', drawerTransition)}
        style={{ width: orderBookCollapsed ? 'clamp(18rem, 24vw, 25rem)' : ORDER_FORM_WIDTH }}
        onTradeComplete={handleTradeComplete}
      />
    </div>
  );
}
