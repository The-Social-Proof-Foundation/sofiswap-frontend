const unitsByMagnitude = [
  { min: 1000, fmt: new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }) },
  { min: 1, fmt: new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }) },
  { min: 0, fmt: new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }) },
];

/** Fewer decimals as amounts grow: 10,839.53 MySo, 29.7698 myUSD, 0.00136846 BTC. */
export const formatUnits = (amount: number) =>
  unitsByMagnitude.find(({ min }) => Math.abs(amount) >= min)!.fmt.format(amount);
