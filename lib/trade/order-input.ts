function sanitizeDecimalInput(raw: string): string {
  let s = raw.replace(/[^0-9.]/g, '');
  const i = s.indexOf('.');
  if (i !== -1) {
    s = `${s.slice(0, i + 1)}${s.slice(i + 1).replace(/\./g, '')}`;
  }
  if (s.startsWith('.')) s = `0${s}`;
  return s;
}

// Group only the integer part so edits like "1234." and "1234.00" survive.
export function groupOrderInput(value: string): string {
  const [whole, fraction] = value.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === undefined ? grouped : grouped + '.' + fraction;
}

export function editOrderInput(raw: string, cursor: number) {
  const value = sanitizeDecimalInput(raw);
  const display = groupOrderInput(value);
  const prefix = sanitizeDecimalInput(raw.slice(0, cursor));
  let caret = 0;
  for (let i = 0; i < prefix.length && caret < display.length; caret++) {
    if (display[caret] !== ',') i++;
  }
  return { value, display, caret };
}

const seedFormat = new Intl.NumberFormat('en-US', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 18,
});

export function seedPriceText(value: number | null): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return '';
  // Drop arithmetic noise from the midpoint only, never round user input.
  return seedFormat.format(Number(value.toPrecision(15)));
}
