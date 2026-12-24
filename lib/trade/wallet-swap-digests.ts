/**
 * Transaction digests of the wallet swaps made on this browser.
 *
 * A wallet swap fills through a one-off balance manager, so the indexer cannot attribute it to the
 * trader by balance manager id. Its fills do carry the transaction `digest`; remembering the digests
 * lets "My Trades" include them. Per network and wallet, newest first, capped.
 */

const KEY = 'sofiswap.walletSwapDigests';
const MAX_PER_WALLET = 200;

type Book = Record<string, string[]>;

function bookKey(network: string, owner: string) {
  return `${network}:${owner.toLowerCase()}`;
}

function read(): Book {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Book) : {};
  } catch {
    return {};
  }
}

export function recordWalletSwapDigest(network: string, owner: string, digest: string): void {
  if (typeof window === 'undefined' || !digest) return;
  const book = read();
  const key = bookKey(network, owner);
  book[key] = [digest, ...(book[key] ?? []).filter((d) => d !== digest)].slice(0, MAX_PER_WALLET);
  try {
    localStorage.setItem(KEY, JSON.stringify(book));
  } catch {
    /* storage full or blocked: the swap just won't be listed under My Trades */
  }
}

export function walletSwapDigests(network: string, owner: string | null | undefined): Set<string> {
  if (typeof window === 'undefined' || !owner) return new Set();
  return new Set(read()[bookKey(network, owner)] ?? []);
}
