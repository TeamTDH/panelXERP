import { readFileSync } from 'fs';
import { join } from 'path';

import JSZip from 'jszip';

import { DEFAULT_LETTERHEAD } from '@plugins/sales/quotation/config/quotation-letterhead.config';
import { formatVnd } from '@plugins/sales/quotation/utils/quotation-document.util';
import {
  bomRowTexts,
  panelRowTexts,
  renderQuotationPdf,
  totalRows,
} from '@plugins/sales/quotation/utils/quotation-pdf.render';
import { renderQuotationXlsx } from '@plugins/sales/quotation/utils/quotation-xlsx.render';

import type { QuotationDocument } from '@plugins/sales/quotation/utils/quotation-document.util';

/** The printable bottom of the A4 page: height 841.89pt less the 30pt margin. */
const PAGE_BOTTOM = 841.89 - 30;

/** One panel whose BOM descriptions run from one line to many, so some land at a page break. */
function longDocument(): QuotationDocument {
  return {
    letterhead: {
      ...DEFAULT_LETTERHEAD,
      bankAccounts: [...DEFAULT_LETTERHEAD.bankAccounts],
    },
    code: '01-25102026/BG',
    customerName: 'Customer',
    quotedOn: '25/10/2026',
    placeAndDate: 'Hà Nội, Ngày 25 tháng 10 năm 2026',
    recipient: { name: '', phone: '', email: '' },
    sender: { name: '', phone: '', email: '' },
    panels: [
      {
        numeral: 'I',
        title: 'MSB-01',
        quantity: 1,
        unitPrice: 1000,
        amount: 1000,
        bomLines: Array.from({ length: 40 }, (_, index) => ({
          description: 'Vỏ tủ điện trong nhà sơn tĩnh điện '.repeat(
            1 + ((index * 7) % 13),
          ),
          code: `C-${index}`,
          brand: 'FUJI',
          unit: 'Cái',
          quantity: 1,
        })),
      },
    ],
    subtotal: 1000,
    discountAmount: 0,
    discountLabel: 'Chiết khấu',
    vatRate: 8,
    vatAmount: 80,
    total: 1080,
    terms: ['Term'],
  };
}

/** The date and file id differ per render; everything else in the uncompressed PDF is fixed. */
const normalizePdf = (body: Buffer) =>
  body
    .toString('latin1')
    .replace(/\(D:[^)]*\)/g, '(D:)')
    .replace(/\/ID \[[^\]]*\]/g, '/ID []');
const golden = (name: string, encoding: BufferEncoding) =>
  readFileSync(join(__dirname, 'fixtures', name), encoding);
const sheetXml = async (body: Buffer, path: string) => {
  const file = (await JSZip.loadAsync(body)).file(path);
  if (!file) throw new Error(`${path} is missing from the workbook`);
  return file.async('string');
};
const pageCount = (body: string) => body.match(/\/Type \/Page\b/g)?.length ?? 0;
/** One `gs` operator per page: the mark is painted, not just declared. */
const opacityStates = (body: string) =>
  body.match(/\/Gs\d+ gs\b/g)?.length ?? 0;

describe('approved output is unchanged', () => {
  it('prints the PDF exactly as before the draft mark existed (normalised)', async () => {
    const body = await renderQuotationPdf(longDocument(), { compress: false });

    expect(normalizePdf(body)).toBe(
      golden('quotation-approved.golden.pdf.txt', 'latin1'),
    );
  });

  it('writes the sheet exactly as before the draft mark existed', async () => {
    const body = await renderQuotationXlsx(longDocument());

    expect(await sheetXml(body, 'xl/worksheets/sheet1.xml')).toBe(
      golden('quotation-approved.golden.sheet1.xml', 'utf8'),
    );
    // The cells hold shared-string indices, so the words themselves are pinned here.
    expect(await sheetXml(body, 'xl/sharedStrings.xml')).toBe(
      golden('quotation-approved.golden.sharedStrings.xml', 'utf8'),
    );
  });
});

describe('price-free layout', () => {
  it('leaves the price cells of a panel row blank and prints no totals', () => {
    const doc = longDocument();
    const [panel] = doc.panels;

    expect(panelRowTexts(panel, false).slice(-2)).toEqual([
      formatVnd(panel.unitPrice),
      formatVnd(panel.amount),
    ]);
    expect(panelRowTexts(panel, true)).toEqual([
      'I',
      'MSB-01',
      '',
      '',
      '',
      '1',
      '',
      '',
    ]);
    expect(totalRows(doc, false).map(([label]) => label)).toEqual([
      'Tổng',
      'Thuế VAT 8%',
      'Tổng sau thuế',
    ]);
    expect(totalRows(doc, true)).toEqual([]);
  });

  it("prints a material's price cells only when the document asks for them", () => {
    const bom = {
      description: 'MCB',
      code: 'C-1',
      brand: 'FUJI',
      unit: 'Cái',
      quantity: 2,
      unitCost: 1000,
      amount: 2000,
    };

    expect(bomRowTexts(bom, false)).toEqual([
      '',
      'MCB',
      'C-1',
      'FUJI',
      'Cái',
      '2',
      '',
      '',
    ]);
    expect(bomRowTexts(bom, true).slice(-2)).toEqual([
      formatVnd(1000),
      formatVnd(2000),
    ]);
    // A line with no stored price stays blank rather than printing 0.
    expect(
      bomRowTexts(
        { ...bom, unitCost: undefined, amount: undefined },
        true,
      ).slice(-2),
    ).toEqual(['', '']);
  });

  it('leaves the totals out when the document hides them but keeps its prices', () => {
    expect(totalRows({ ...longDocument(), hideTotals: true }, false)).toEqual(
      [],
    );
  });

  it('draws the three total rows only when prices are shown', async () => {
    const rects = async (hidePrices: boolean) =>
      (
        await renderQuotationPdf(
          { ...longDocument(), hidePrices },
          { compress: false },
        )
      )
        .toString('latin1')
        .match(/[\d.]+ [\d.]+ [\d.]+ [\d.]+ re\b/g)?.length ?? 0;

    // Each total row is two bordered cells.
    expect((await rects(false)) - (await rects(true))).toBe(6);
  });
});

describe('draft mark', () => {
  it('stamps an opacity state on every PDF page of a draft, and none on an approved one', async () => {
    const draft = (
      await renderQuotationPdf(
        { ...longDocument(), draft: true },
        { compress: false },
      )
    ).toString('latin1');
    const approved = (
      await renderQuotationPdf(longDocument(), { compress: false })
    ).toString('latin1');

    expect(pageCount(draft)).toBeGreaterThan(1);
    expect(opacityStates(draft)).toBe(pageCount(draft));
    expect(opacityStates(approved)).toBe(0);
  });

  it('puts the mark in the sheet of a draft only', async () => {
    const strings = async (draft: boolean) =>
      sheetXml(
        await renderQuotationXlsx({ ...longDocument(), draft }),
        'xl/sharedStrings.xml',
      );

    expect(await strings(true)).toContain('BẢN NHÁP');
    expect(await strings(false)).not.toContain('BẢN NHÁP');
  });
});

describe('renderQuotationPdf', () => {
  it('measures every row from its text, so no border runs past the page bottom', async () => {
    // Uncompressed, the `x y w h re` rectangles of the cell borders can be read back.
    const body = (
      await renderQuotationPdf(longDocument(), { compress: false })
    ).toString('latin1');

    const rects = [
      ...body.matchAll(/(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+) re\b/g),
    ].map(([, , y, , h]) => Number(y) + Number(h));
    expect(rects.length).toBeGreaterThan(100);
    expect(Math.max(...rects)).toBeLessThanOrEqual(PAGE_BOTTOM + 0.01);
    expect(body.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1);
  });
});
