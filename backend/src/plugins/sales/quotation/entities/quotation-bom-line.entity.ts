import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

import { numericColumnTransformer } from '@shared/utils/numeric-column.transformer';

/**
 * A material of the panel as the customer reads it on the quotation. Copied from the estimate
 * when the version is created and never touched again: a later estimate revision or a renamed
 * catalog item does not rewrite a quotation already issued. The customer's PDF lists no prices;
 * the cost columns are for the people who price the quotation.
 */
@Entity('sales_quotation_bom_lines')
export class QuotationBomLine {
  @PrimaryGeneratedColumn({ type: 'int' })
  id: number;

  @Column({ type: 'int', name: 'line_id' })
  lineId: number;

  /**
   * The catalog item the line was taken from. Null only on a legacy row the backfill could not
   * link; demand never joins by code, because a code can be reused after its item is deleted.
   */
  @Column({ type: 'int', name: 'item_id', nullable: true })
  itemId: number | null;

  @Column({ type: 'varchar', length: 64, name: 'item_code' })
  itemCode: string;

  @Column({ type: 'varchar', length: 255, name: 'item_name' })
  itemName: string;

  @Column({ type: 'varchar', length: 255, name: 'item_brand', nullable: true })
  itemBrand?: string | null;

  @Column({ type: 'varchar', length: 20, name: 'item_unit' })
  itemUnit: string;

  @Column({
    type: 'numeric',
    precision: 18,
    scale: 3,
    transformer: numericColumnTransformer,
  })
  quantity: number;

  /** Cost of one unit as the estimate priced it; null on a legacy row with no matching estimate line. */
  @Column({
    type: 'numeric',
    precision: 18,
    scale: 2,
    name: 'unit_cost',
    nullable: true,
    transformer: numericColumnTransformer,
  })
  unitCost?: number | null;

  /** `quantity × unitCost` as the estimate computed it. */
  @Column({
    type: 'numeric',
    precision: 18,
    scale: 2,
    nullable: true,
    transformer: numericColumnTransformer,
  })
  amount?: number | null;
}
