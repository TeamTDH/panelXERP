import {
  formatRevisionCode,
  stripRevisionSuffix,
} from '@plugins/sales/_shared/utils/revision-code.util';

describe('revision code', () => {
  const code = '121226-01/BG';

  it('leaves the first version unsuffixed and counts revisions from one', () => {
    expect(formatRevisionCode(code, 1)).toBe(code);
    expect(formatRevisionCode(code, 2)).toBe(`${code}-R1`);
    expect(formatRevisionCode(code, 4)).toBe(`${code}-R3`);
  });

  it('strips the suffix only after a quotation code ending', () => {
    expect(stripRevisionSuffix(`${code}-R1`)).toBe(code);
    expect(stripRevisionSuffix('bg-r12')).toBe('bg');
    expect(stripRevisionSuffix(code)).toBe(code);
    expect(stripRevisionSuffix('-R1')).toBe('-R1');
    expect(stripRevisionSuffix('Tu MSB-R2')).toBe('Tu MSB-R2');
    expect(stripRevisionSuffix(`${code}-R1 extra`)).toBe(`${code}-R1 extra`);
  });
});
