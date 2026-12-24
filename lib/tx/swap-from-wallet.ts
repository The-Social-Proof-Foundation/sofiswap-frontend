import type { Signer } from '@socialproof/myso/cryptography';
import type { MySoTransactionBlockResponse } from '@socialproof/myso/jsonRpc';
import { coinWithBalance } from '@socialproof/myso/transactions';

import { checkedOrderbookAmount } from '@/lib/orderbook/amounts';
import type { OrderbookRuntimeNetwork } from '@/lib/orderbook/config';
import { ensureOrderbookEcosystemTreasury } from '@/lib/orderbook/ecosystem-treasury';
import { getOrderbookDepthClient } from '@/lib/orderbook/orderbook-read-client';
import { orderbookPluginOptionsForNetwork } from '@/lib/orderbook/sdk-surface';
import { getMySoJsonRpcClient } from '@/lib/myso-client';
import type { NetworkType } from '@/lib/network-utils';
import { executeTransactionWithSmartGas } from '@/lib/transaction-utils';
import type { OrderSide } from '@/lib/trade/order-placement-utils';

/** Worst acceptable fill versus the quote taken just before signing. */
export const WALLET_SWAP_SLIPPAGE = 0.01;

/**
 * Market swap straight from the wallet, with no trading account involved: the coin being sold
 * comes out of the wallet, and what it buys (plus any unfilled remainder) goes back to it.
 * Fees are taken from the coin being sold, so no MySo needs to be set aside for them.
 *
 * `amount` is in the coin being spent: base for a sell, quote for a buy.
 */
export async function executeWalletSwap(input: {
  network: NetworkType;
  obNet: OrderbookRuntimeNetwork;
  poolKey: string;
  side: OrderSide;
  amount: number;
  sender: string;
  signer: Signer;
}): Promise<MySoTransactionBlockResponse> {
  if (input.network !== input.obNet) throw new Error('The selected market and wallet networks do not match.');
  const config = orderbookPluginOptionsForNetwork(input.obNet);
  const pool = config.pools[input.poolKey];
  if (!pool) throw new Error('This market is no longer available. Refresh the markets.');
  const base = config.coins[pool.baseCoin];
  const quote = config.coins[pool.quoteCoin];
  const myso = config.coins.MYSO;
  if (!base || !quote || !myso) throw new Error('This market is missing coin metadata. Refresh the markets.');

  const selling = input.side === 'sell';
  const spend = selling ? base : quote;
  const spendUnits = checkedOrderbookAmount(input.amount, spend.scalar);

  // Quote the fill against the live book, paying the fee in the coin being sold.
  await ensureOrderbookEcosystemTreasury(input.network, input.obNet);
  const ob = getOrderbookDepthClient(input.obNet).orderbook;
  const quoted = selling
    ? await ob.getQuoteQuantityOutTradingAssetFee(input.poolKey, input.amount)
    : await ob.getBaseQuantityOutTradingAssetFee(input.poolKey, input.amount);
  const expectedOut = selling ? quoted.quoteOut : quoted.baseOut;
  if (!(expectedOut > 0)) throw new Error('Not enough liquidity on the book for this size.');
  const minOut = expectedOut * (1 - WALLET_SWAP_SLIPPAGE);

  const client = getMySoJsonRpcClient(input.network);
  return executeTransactionWithSmartGas({
    network: input.network,
    client,
    signer: input.signer,
    sender: input.sender,
    build: (tx, { sponsored }) => {
      // Sponsored transactions must not split the sponsor's gas coin for payment.
      const payment = coinWithBalance({ type: spend.type, balance: spendUnits, useGasCoin: !sponsored });
      const feeCoin = coinWithBalance({ type: myso.type, balance: 0, useGasCoin: false });
      const params = {
        poolKey: input.poolKey,
        amount: input.amount,
        mysoAmount: 0,
        minOut,
        payWithMySo: false,
        mysoCoin: feeCoin,
      };
      const [baseOut, quoteOut, mysoOut] = selling
        ? ob.orderbook.swapExactBaseForQuote({ ...params, baseCoin: payment })(tx)
        : ob.orderbook.swapExactQuoteForBase({ ...params, quoteCoin: payment })(tx);
      tx.transferObjects([baseOut, quoteOut, mysoOut], input.sender);
    },
  });
}
