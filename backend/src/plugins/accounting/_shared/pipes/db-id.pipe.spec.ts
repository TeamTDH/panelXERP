import { BadRequestException } from '@nestjs/common';

import { DbIdPipe } from '@plugins/accounting/_shared/pipes/db-id.pipe';

describe('DbIdPipe', () => {
  const pipe = new DbIdPipe();
  const meta = { type: 'param' as const, data: 'orderId' };

  it.each([
    ['1', 1],
    ['42', 42],
    ['2147483647', 2147483647],
  ])('accepts %s', (raw, id) => {
    expect(pipe.transform(raw, meta)).toBe(id);
  });

  it.each([
    '0',
    '-1',
    '2147483648',
    '99999999999',
    '1.5',
    '1e3',
    'abc',
    '',
    ' 7',
    '0x10',
  ])('refuses %j with a 400 naming the parameter', (raw) => {
    expect(() => pipe.transform(raw, meta)).toThrow(BadRequestException);
    expect(() => pipe.transform(raw, meta)).toThrow(/orderId/);
  });
});
