// Same public quote as the MySocial wallet. Proxy it so browsers don't need cross-origin access.
export async function GET() {
  try {
    const response = await fetch('https://www.mysocial.network/api/token-price/mysocial', {
      next: { revalidate: 15 },
      signal: AbortSignal.timeout(6000),
    });
    if (response.ok) {
      const { priceUsd } = await response.json();
      if (Number.isFinite(priceUsd) && priceUsd > 0) return Response.json({ priceUsd });
    }
  } catch {
    // Keep the native curve usable when the USD feed is offline.
  }
  return Response.json({ priceUsd: null }, { status: 503 });
}
