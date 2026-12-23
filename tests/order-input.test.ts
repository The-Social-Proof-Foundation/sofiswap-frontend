import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editOrderInput, groupOrderInput, seedPriceText } from '../lib/trade/order-input';
import { formatTickerPrice } from '../lib/orderbook-indexer/ticker';

test('order fields group digits without changing the submitted value or fractional edits', () => {
  assert.equal(groupOrderInput(''), '');
  assert.equal(groupOrderInput('1234567.'), '1,234,567.');
  assert.deepEqual(editOrderInput('12,345.0001', 4), { value: '12345.0001', display: '12,345.0001', caret: 4 });
  assert.equal(editOrderInput('1234.00', 7).display, '1,234.00');
  assert.equal(editOrderInput('.5', 2).display, '0.5');
});

test('suggested price and pool price retain cents and small token precision', () => {
  assert.equal(seedPriceText(null), '');
  assert.equal(groupOrderInput(seedPriceText(47329.100000000006)), '47,329.10');
  assert.equal(seedPriceText(1e-7), '0.0000001');
  assert.equal(formatTickerPrice(47329.1, true), '47,329.10');
  assert.equal(formatTickerPrice(47329, true), '47,329.00');
  assert.equal(formatTickerPrice(0.004702, true), '0.004702');
});
