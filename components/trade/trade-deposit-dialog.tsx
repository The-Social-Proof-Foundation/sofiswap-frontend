'use client';

import { Button } from '@/components/ui/button';
import { ArrowDownToLine, ArrowLeft, ArrowUpRight, ChevronRight } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useMySocialAuth } from '@/hooks/useMySocialAuth';
import { useTradeFunds } from '@/hooks/useTradeFunds';
import { useOrderbookMarketTicker } from '@/hooks/useOrderbookMarketTicker';
import { marketDisplayPrice } from '@/lib/orderbook-indexer/ticker';
import { floorToDecimals, TradeAmountEntry, type AmountUnit } from '@/components/trade/trade-amount-entry';
import { orderbookCoinsForSdkNetwork } from '@/lib/orderbook/sdk-surface';
import { TokenMark, assetName } from '@/components/trade/token-mark';
import { useTradingSetupStatus } from '@/hooks/useTradingSetupStatus';
import { orderbookTradingNetwork } from '@/lib/orderbook/config';
import { useNetwork } from '@/lib/network-provider';
import { poolTickerForKey, spotAssetSymbolDisplay } from '@/lib/trade/trade-pool-catalog';
import { formatUnits } from '@/lib/trade/format-units';
import { executeDepositIntoBalanceManager } from '@/lib/tx/deposit-balance-manager';
import { executeWithdrawFromBalanceManager } from '@/lib/tx/withdraw-balance-manager';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

export type DepositDialogMode = 'deposit' | 'withdraw';

export type TradeDepositDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  poolName: string;
  mode: DepositDialogMode;
  /** Called after a successful deposit/withdraw so parents can refresh balances. */
  onComplete?: () => void;
};

export function TradeDepositDialog({
  open,
  onOpenChange,
  poolName,
  mode,
  onComplete,
}: TradeDepositDialogProps) {
  const { currentNetwork } = useNetwork();
  const tradeOb = orderbookTradingNetwork(currentNetwork);
  const { isAuthenticated, isLoading: authLoading, displayAddress, keypair } = useMySocialAuth();
  const tradingSetup = useTradingSetupStatus({
    isAuthenticated,
    displayAddress,
    authLoading,
    network: currentNetwork,
    enabled: open && isAuthenticated && !authLoading,
  });

  const managerId = tradingSetup.primaryBalanceManagerId;
  const { base, quote } = useMemo(() => poolTickerForKey(currentNetwork, poolName), [currentNetwork, poolName]);
  const baseSymbol = spotAssetSymbolDisplay(base);
  const quoteSymbol = spotAssetSymbolDisplay(quote);

  const [coinKey, setCoinKey] = useState<'base' | 'quote'>('quote');
  const [amount, setAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLock = useRef(false);

  const [unit, setUnit] = useState<AmountUnit>('token');
  // Two steps, like the MySocial send flow: choose the token, then enter the amount.
  const [step, setStep] = useState<'token' | 'amount'>('token');

  // Reset amount when the dialog opens.
  useEffect(() => {
    if (open) {
      setStep('token');
      setAmount('');
      setUnit('token');
    }
  }, [open]);

  const balances = useTradeFunds(currentNetwork, poolName, displayAddress, managerId, open);
  const available = balances.data?.[coinKey][mode === 'deposit' ? 'wallet' : 'trading'];
  const activeCoinKey = coinKey === 'base' ? base : quote;
  const activeSymbol = coinKey === 'base' ? baseSymbol : quoteSymbol;
  const { markets } = useOrderbookMarketTicker(currentNetwork);
  const priceOf = (symbol: string) => {
    if (symbol.toUpperCase() === 'MYUSD') return 1;
    const market = markets.find((m) => m.trading_pairs.toUpperCase() === symbol.toUpperCase() + '_MYUSD');
    return market ? marketDisplayPrice(market) : null;
  };
  const activePrice = priceOf(activeCoinKey);
  // Decimal places the coin supports, from its scale (ETH and BTC: 8, MySo: 9, myUSD: 6).
  const activeScalar = orderbookCoinsForSdkNetwork(currentNetwork)[activeCoinKey]?.scalar ?? 1e9;
  const activeDecimals = Math.max(0, Math.round(Math.log10(activeScalar)));
  const typed = Number(amount);
  // Dollar entry is converted to coin units, rounded down to what the coin supports.
  const amountNum =
    unit === 'usd' ? (activePrice ? Number(floorToDecimals(typed / activePrice, activeDecimals)) : NaN) : typed;
  const canSubmit =
    !isSubmitting &&
    !tradingSetup.isLoading &&
    !tradingSetup.error &&
    Number.isFinite(amountNum) &&
    amountNum > 0 &&
    available != null && amountNum <= available &&
    Boolean(tradeOb) &&
    Boolean(managerId) &&
    Boolean(displayAddress) &&
    Boolean(keypair);

  const handleSubmit = useCallback(async () => {
    if (!canSubmit || submitLock.current) return;
    if (!displayAddress || !keypair || !managerId) {
      toast.error('Wallet not ready', {
        description: 'Sign in and complete trading setup first.',
      });
      return;
    }
    submitLock.current = true;
    setIsSubmitting(true);
    try {
      if (mode === 'deposit') {
        await executeDepositIntoBalanceManager({
          network: currentNetwork,
          obNet: tradeOb,
          balanceManagerObjectId: managerId,
          coinKey: activeCoinKey,
          amount: amountNum,
          sender: displayAddress,
          signer: keypair,
        });
        toast.success(`Deposited ${amountNum} ${activeSymbol}`);
      } else {
        await executeWithdrawFromBalanceManager({
          network: currentNetwork,
          obNet: tradeOb,
          balanceManagerObjectId: managerId,
          coinKey: activeCoinKey,
          amount: amountNum,
          recipient: displayAddress,
          sender: displayAddress,
          signer: keypair,
        });
        toast.success(`Withdrew ${amountNum} ${activeSymbol}`);
      }
      onComplete?.();
      onOpenChange(false);
    } catch (e) {
      toast.error(mode === 'deposit' ? 'Deposit failed' : 'Withdraw failed', {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }, [
    canSubmit,
    tradeOb,
    displayAddress,
    keypair,
    managerId,
    mode,
    currentNetwork,
    activeCoinKey,
    amountNum,
    activeSymbol,
    onComplete,
    onOpenChange,
  ]);

  const isDisabled = isSubmitting || tradingSetup.isLoading || tradingSetup.error != null;

  const pickCoin = (side: 'base' | 'quote') => {
    setCoinKey(side);
    setAmount('');
    setUnit('token');
    setStep('amount');
  };
  const fundsFor = (side: 'base' | 'quote') => balances.data?.[side][mode === 'deposit' ? 'wallet' : 'trading'];
  const fundsLabel = (side: 'base' | 'quote') => {
    const funds = fundsFor(side);
    const label = side === 'base' ? baseSymbol : quoteSymbol;
    const shown =
      funds == null ? (balances.isLoading ? '…' : '—') : /^myusd$/i.test(label)
            ? funds.toLocaleString('en-US', { maximumFractionDigits: 2 })
            : formatUnits(funds);
    return `${shown} ${label}${mode === 'withdraw' ? ' in trading' : ''}`;
  };
  const overLimit = available != null && Number.isFinite(amountNum) && amountNum > available;
  const verb = mode === 'deposit' ? 'Deposit' : 'Withdraw';
  const activeFunds = fundsFor(coinKey);

  const tokenStep = (
    <>
      <DialogHeader className="px-6 pb-2 pt-8 text-center sm:text-center">
        <DialogTitle className="text-2xl font-medium">{verb}</DialogTitle>
        <DialogDescription>
          {mode === 'deposit'
            ? 'Choose a token to move from your wallet to your trading balance'
            : 'Choose a token to move from your trading balance back to your wallet'}
        </DialogDescription>
      </DialogHeader>
      <div className="min-h-[14rem] space-y-2 px-3 pb-16 pt-6">
        <div className="px-3 text-xs text-muted-foreground">Token</div>
        {(['quote', 'base'] as const).map((side) => {
          const symbol = side === 'base' ? base : quote;
          return (
            <button
              key={side}
              type="button"
              onClick={() => pickCoin(side)}
              disabled={isDisabled}
              className="flex w-full items-center gap-3 rounded-xl border border-trade-shell bg-muted/30 px-3 py-2 text-left transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <TokenMark symbol={symbol} className="h-10 w-10 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium leading-5">{assetName(symbol)}</span>
                <span className="block truncate text-xs text-muted-foreground">{fundsLabel(side)}</span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          );
        })}
        {tradingSetup.error ? (
          <p className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {tradingSetup.error}
          </p>
        ) : null}
      </div>
    </>
  );

  const amountStep = (
    <>
      <DialogHeader className="relative px-6 pb-2 pt-8 text-center sm:text-center">
        <button
          type="button"
          onClick={() => setStep('token')}
          disabled={isSubmitting}
          className="absolute left-4 top-[38px] inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          back
        </button>
        <DialogTitle className="text-2xl font-medium">Enter an Amount</DialogTitle>
        <DialogDescription>
          {verb} {activeSymbol} {mode === 'deposit' ? 'to your trading balance' : 'to your wallet'}
        </DialogDescription>
      </DialogHeader>

      <div className="px-6 pb-6">
        <div className="pb-5 pt-5">
          <TradeAmountEntry
            id="deposit-amount"
            value={amount}
            onValueChange={setAmount}
            unit={unit}
            onUnitChange={setUnit}
            symbol={activeSymbol}
            priceUsd={activePrice}
            disabled={isDisabled}
            autoFocus
            decimals={activeDecimals}
            error={overLimit ? `Not enough ${activeSymbol} for this ${mode}` : null}
          />
        </div>

        <div className="mb-5 space-y-2">
          <div className="px-1 text-xs text-muted-foreground">Token</div>
          <div className="flex items-center gap-3 rounded-xl border border-trade-shell bg-muted/30 px-3 py-2 transition-colors hover:bg-muted/60">
            <button
              type="button"
              onClick={() => setStep('token')}
              disabled={isSubmitting}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              aria-label={`Change token, currently ${assetName(activeCoinKey)}`}
            >
              <TokenMark symbol={activeCoinKey} className="h-10 w-10 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium leading-5">{assetName(activeCoinKey)}</span>
                <span className="block truncate text-xs text-muted-foreground">{fundsLabel(coinKey)}</span>
              </span>
            </button>
            <button
              type="button"
              disabled={isDisabled || activeFunds == null || activeFunds <= 0}
              onClick={() => {
                if (activeFunds == null || activeFunds <= 0) return;
                setUnit('token');
                // Round down so MAX never asks for a hair more than the balance.
                setAmount(floorToDecimals(activeFunds, activeDecimals));
              }}
              className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
            >
              MAX
            </button>
            <button
              type="button"
              onClick={() => setStep('token')}
              disabled={isSubmitting}
              aria-label="Change token"
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </div>

        {!balances.isLoading && available == null && !tradingSetup.error && (
          <button type="button" className="mb-4 text-xs text-destructive underline" onClick={balances.revalidate}>
            Balance unavailable. Retry
          </button>
        )}
        {tradingSetup.error ? (
          <p className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {tradingSetup.error}
          </p>
        ) : null}

        <Button
          type="button"
          className="h-12 w-full gap-2 rounded-xl text-base font-bold"
          disabled={!canSubmit}
          onClick={handleSubmit}
        >
          {mode === 'deposit' ? (
            <ArrowDownToLine className="h-[18px] w-[18px]" aria-hidden />
          ) : (
            <ArrowUpRight className="h-[18px] w-[18px]" aria-hidden />
          )}
          {isSubmitting ? 'Submitting…' : `${verb} ${activeSymbol}`}
        </Button>
      </div>
    </>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!submitLock.current) onOpenChange(next); }}>
      <DialogContent
        overlayClassName="bg-black/60 backdrop-blur-sm"
        closeClassName="right-6 top-10"
        className="trade-overlay max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-md gap-0 overflow-y-auto rounded-2xl border-trade-shell bg-popover p-0"
      >
        {step === 'token' ? tokenStep : amountStep}
      </DialogContent>
    </Dialog>
  );
}
