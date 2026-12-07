import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import {
  CreateBomLineDto,
  UpdateBomLineDto,
} from '@plugins/sales/estimate/dto/bom-line.dto';

const errorsOf = async (body: object) =>
  (await validate(plainToInstance(CreateBomLineDto, body))).map(
    (error) => error.property,
  );

describe('CreateBomLineDto', () => {
  it('accepts a catalog line by itemId alone', async () => {
    expect(await errorsOf({ itemId: 4, quantity: 2 })).toEqual([]);
  });

  it('accepts a free-hand line by name and unit, brand optional', async () => {
    expect(
      await errorsOf({ itemName: 'Cap cable', itemUnit: 'm', quantity: 2 }),
    ).toEqual([]);
    expect(
      await errorsOf({
        itemName: 'Cap cable',
        itemUnit: 'm',
        itemBrand: 'LS',
        quantity: 2,
      }),
    ).toEqual([]);
  });

  it('rejects a line with neither an item nor a name and unit', async () => {
    expect(await errorsOf({ quantity: 2 })).toEqual(
      expect.arrayContaining(['itemName', 'itemUnit']),
    );
  });

  it('rejects a name or unit past the stored length', async () => {
    expect(
      await errorsOf({
        itemName: 'x'.repeat(256),
        itemUnit: 'y'.repeat(21),
        quantity: 1,
      }),
    ).toEqual(expect.arrayContaining(['itemName', 'itemUnit']));
  });

  it('rejects an explicit null itemId instead of treating it as a free-hand line', async () => {
    expect(await errorsOf({ itemId: null, quantity: 2 })).toContain('itemId');
  });

  it('does not require a name or unit when the line names a catalog item', async () => {
    expect(
      await errorsOf({
        itemId: 4,
        itemName: 'x'.repeat(300),
        itemUnit: 'y'.repeat(300),
        quantity: 2,
      }),
    ).toEqual([]);
  });
});

describe('UpdateBomLineDto', () => {
  it('has no item fields, so the item of a line cannot be changed by an edit', () => {
    const fields = Reflect.getMetadata(
      'swagger/apiModelPropertiesArray',
      UpdateBomLineDto.prototype,
    ) as string[];

    expect(fields).toEqual(expect.arrayContaining([':quantity', ':note']));
    for (const field of ['itemId', 'itemName', 'itemUnit', 'itemBrand']) {
      expect(fields).not.toContain(`:${field}`);
    }
  });
});
