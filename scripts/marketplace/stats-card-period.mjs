// KDP rows are recorded imports, not part of the automatic marketplace refresh.
export function storefrontCardPeriod(provider, generatedAt) {
  return provider === 'amazon'
    ? 'Recorded totals from prior KDP reports; carried forward'
    : `Lifetime figures; refreshed ${generatedAt.slice(0,10)} (UTC)`;
}
