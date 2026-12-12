import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { DataScopeService } from '@shared/services/data-scope.service';

import { canReadReferencePrice } from '@plugins/catalog/item/utils/item-price-visibility.util';
import { CrmGateway } from '@plugins/crm/_shared/gateways/crm-gateway';
import { EstimateReadPort } from '@plugins/sales/_shared/ports/estimate-read.port';
import { SalesUserLookup } from '@plugins/sales/_shared/services/sales-user-lookup.service';
import { formatRevisionCode } from '@plugins/sales/_shared/utils/revision-code.util';
import { resolveLetterhead } from '@plugins/sales/quotation/config/quotation-letterhead.config';
import { QuotationVersion } from '@plugins/sales/quotation/entities/quotation-version.entity';
import { Quotation } from '@plugins/sales/quotation/entities/quotation.entity';
import { DiscountType } from '@plugins/sales/quotation/enums/discount-type.enum';
import { QUOTATION_EXPORTABLE_STATUSES } from '@plugins/sales/quotation/enums/quotation-version-status.enum';
import {
  EMPTY_CODE,
  exportFileName,
  toRoman,
  vietnamDateParts,
  type QuotationDocument,
} from '@plugins/sales/quotation/utils/quotation-document.util';
import { renderQuotationPdf } from '@plugins/sales/quotation/utils/quotation-pdf.render';
import { loadVersionTree } from '@plugins/sales/quotation/utils/quotation-version.util';
import { renderQuotationXlsx } from '@plugins/sales/quotation/utils/quotation-xlsx.render';
import { SalesRequest } from '@plugins/sales/request/entities/request.entity';

import type { AuthUserPayload } from '@kernel/core/auth/decorators/auth.decorators';

const QUOTATION_LABEL = 'Quotation';
export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const PDF_CONTENT_TYPE = 'application/pdf';

/** A rendered quotation, ready to download. */
export interface QuotationExportFile {
  fileName: string;
  contentType: string;
  body: Buffer;
}

/**
 * The customer-facing output of a quotation, in the layout of the company's BG sheet, as an
 * .xlsx and as a PDF. Both read the stored figures of the newest version, and only an approved
 * or customer-confirmed one: nothing a customer must not see yet is ever printed.
 */
@Injectable()
export class QuotationPdfService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly dataScope: DataScopeService,
    private readonly crm: CrmGateway,
    private readonly users: SalesUserLookup,
    private readonly estimates: EstimateReadPort,
  ) {}

  async exportXlsx(
    id: number,
    actor: AuthUserPayload,
  ): Promise<QuotationExportFile> {
    const doc = await this.load(id, actor);
    return {
      fileName: exportFileName(doc.code, 'xlsx'),
      contentType: XLSX_CONTENT_TYPE,
      body: await renderQuotationXlsx(doc),
    };
  }

  async exportPdf(
    id: number,
    actor: AuthUserPayload,
  ): Promise<QuotationExportFile> {
    const doc = await this.load(id, actor);
    return {
      fileName: exportFileName(doc.code, 'pdf'),
      contentType: PDF_CONTENT_TYPE,
      body: await renderQuotationPdf(doc),
    };
  }

  /**
   * The newest saved version in the customer layout, marked as a draft, whatever its status.
   * For the page where the quotation is being priced; it is not an export and is never sent.
   */
  async previewXlsx(
    id: number,
    actor: AuthUserPayload,
  ): Promise<QuotationExportFile> {
    const doc = await this.load(id, actor, { preview: true });
    return {
      fileName: exportFileName(doc.code, 'xlsx'),
      contentType: XLSX_CONTENT_TYPE,
      body: await renderQuotationXlsx(doc),
    };
  }

  async previewPdf(
    id: number,
    actor: AuthUserPayload,
  ): Promise<QuotationExportFile> {
    const doc = await this.load(id, actor, { preview: true });
    return {
      fileName: exportFileName(doc.code, 'pdf'),
      contentType: PDF_CONTENT_TYPE,
      body: await renderQuotationPdf(doc),
    };
  }

  /**
   * A layout-only PDF of an estimate still being edited: the customer layout with a draft mark
   * and no price anywhere, so engineers can check how it will read. Any revision status.
   */
  async previewEstimatePdf(
    estimateId: number,
    actor: AuthUserPayload,
  ): Promise<QuotationExportFile> {
    // One snapshot, so the printed panels are all of the same moment.
    const { view, request } = await this.dataSource.transaction(
      'REPEATABLE READ',
      async (manager) => {
        const found = await this.estimates.getLatestRevisionView(
          manager,
          estimateId,
        );
        if (!found) throw new NotFoundException('Estimate not found');
        const visible = this.dataScope.assertVisible(
          actor,
          await manager.getRepository(SalesRequest).findOne({
            where: { id: found.requestId, isDeleted: false },
          }),
          'Estimate',
        );
        return { view: found, request: visible };
      },
    );

    const [customer, contact, sender] = await Promise.all([
      this.crm.getCustomerSummary(request.customerId),
      request.contactId ? this.crm.getContactSummary(request.contactId) : null,
      this.users.contactOf(request.salesOwnerId),
    ]);
    const { dd, mm, yyyy } = vietnamDateParts(new Date());
    // The estimate carries costs, not a quoted price: a reader of reference prices sees the cost
    // of each material and panel, an engineer sees none, and nobody sees totals or VAT.
    const showPrices = canReadReferencePrice(actor);
    const doc: QuotationDocument = {
      letterhead: resolveLetterhead(),
      code: view.code,
      customerName: customer?.name ?? '',
      quotedOn: `${dd}/${mm}/${yyyy}`,
      placeAndDate: `Hà Nội, Ngày ${dd} tháng ${mm} năm ${yyyy}`,
      recipient: {
        name: contact?.name ?? '',
        phone: contact?.phone ?? '',
        email: contact?.email ?? '',
      },
      sender: {
        name: sender?.fullName ?? '',
        phone: sender?.phone ?? '',
        email: sender?.email ?? '',
      },
      panels: view.panels.map((panel, index) => ({
        numeral: toRoman(index + 1),
        title: [panel.tag, panel.description].filter(Boolean).join(' - '),
        quantity: panel.quantity,
        unitPrice: showPrices ? panel.unitCost : 0,
        amount: showPrices ? panel.total : 0,
        bomLines: panel.bomLines.map((bom) => ({
          description: bom.itemName,
          code: bom.itemCode || EMPTY_CODE,
          brand: bom.itemBrand ?? '',
          unit: bom.itemUnit,
          quantity: bom.quantity,
          ...(showPrices ? { unitCost: bom.unitCost, amount: bom.amount } : {}),
        })),
      })),
      subtotal: 0,
      discountAmount: 0,
      discountLabel: '',
      vatRate: 0,
      vatAmount: 0,
      total: 0,
      terms: [],
      draft: true,
      hidePrices: !showPrices,
      hideTotals: true,
      showMaterialPrices: showPrices,
    };
    return {
      fileName: exportFileName(doc.code, 'pdf'),
      contentType: PDF_CONTENT_TYPE,
      body: await renderQuotationPdf(doc),
    };
  }

  /**
   * 404 outside the data scope; an export answers 409 unless the newest version is approved or
   * confirmed, a preview skips that gate and marks the document as a draft.
   */
  private async load(
    id: number,
    actor: AuthUserPayload,
    { preview = false }: { preview?: boolean } = {},
  ): Promise<QuotationDocument> {
    // A preview is read while the pricing is being saved: one snapshot keeps the printed total
    // equal to the printed lines.
    const { quotation, request, version, tree } = preview
      ? await this.dataSource.transaction('REPEATABLE READ', (manager) =>
          this.readRows(manager, id, actor, preview),
        )
      : await this.readRows(this.dataSource.manager, id, actor, preview);

    const [customer, contact, sender] = await Promise.all([
      this.crm.getCustomerSummary(request.customerId),
      request.contactId ? this.crm.getContactSummary(request.contactId) : null,
      this.users.contactOf(request.salesOwnerId),
    ]);
    // The customer export never carries a material's cost; the internal preview does, for
    // whoever may read reference prices (sales and above, not the engineer).
    return this.toDocument(
      { quotation, request, version, tree },
      { customer, contact, sender },
      preview,
      preview && canReadReferencePrice(actor),
    );
  }

  private async readRows(
    manager: EntityManager,
    id: number,
    actor: AuthUserPayload,
    preview: boolean,
  ) {
    const quotation = await manager
      .getRepository(Quotation)
      .findOne({ where: { id, isDeleted: false } });
    if (!quotation) throw new NotFoundException(`${QUOTATION_LABEL} not found`);
    const request = this.dataScope.assertVisible(
      actor,
      await manager.getRepository(SalesRequest).findOne({
        where: { id: quotation.requestId, isDeleted: false },
      }),
      QUOTATION_LABEL,
    );
    const version = await manager.getRepository(QuotationVersion).findOne({
      where: { quotationId: quotation.id, ver: quotation.latestVer },
    });
    if (!version) throw new NotFoundException('Version not found');
    if (!preview && !QUOTATION_EXPORTABLE_STATUSES.includes(version.status)) {
      throw new ConflictException(
        `Version ${version.ver} is ${version.status}; only an approved or confirmed quotation can be exported.`,
      );
    }

    const tree = await loadVersionTree(manager, version.id);
    return { quotation, request, version, tree };
  }

  private toDocument(
    rows: Awaited<ReturnType<QuotationPdfService['readRows']>>,
    parties: {
      customer: Awaited<ReturnType<CrmGateway['getCustomerSummary']>>;
      contact: Awaited<ReturnType<CrmGateway['getContactSummary']>> | null;
      sender: Awaited<ReturnType<SalesUserLookup['contactOf']>>;
    },
    preview: boolean,
    showPrices: boolean,
  ): QuotationDocument {
    const { quotation, version, tree } = rows;
    const { customer, contact, sender } = parties;
    const { dd, mm, yyyy } = vietnamDateParts(
      version.decidedAt ?? version.createdAt,
    );
    return {
      letterhead: resolveLetterhead(),
      code: formatRevisionCode(quotation.code, version.ver),
      customerName: customer?.name ?? '',
      quotedOn: `${dd}/${mm}/${yyyy}`,
      placeAndDate: `Hà Nội, Ngày ${dd} tháng ${mm} năm ${yyyy}`,
      recipient: {
        name: contact?.name ?? '',
        phone: contact?.phone ?? '',
        email: contact?.email ?? '',
      },
      sender: {
        name: sender?.fullName ?? '',
        phone: sender?.phone ?? '',
        email: sender?.email ?? '',
      },
      panels: tree.lines.map(({ line, bomLines }, index) => ({
        numeral: toRoman(index + 1),
        title: [line.tag, line.description].filter(Boolean).join(' - '),
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        amount: line.amount,
        bomLines: bomLines.map((bom) => ({
          description: bom.itemName,
          code: bom.itemCode || EMPTY_CODE,
          brand: bom.itemBrand ?? '',
          unit: bom.itemUnit,
          quantity: bom.quantity,
          ...(showPrices && bom.unitCost != null
            ? { unitCost: bom.unitCost, amount: bom.amount ?? undefined }
            : {}),
        })),
      })),
      subtotal: version.subtotal,
      discountAmount: version.discountAmount,
      discountLabel:
        version.discountType === DiscountType.PERCENT
          ? `Chiết khấu ${version.discountValue}%`
          : 'Chiết khấu',
      vatRate: version.vatRate,
      vatAmount: version.vatAmount,
      total: version.total,
      terms: version.terms,
      draft: preview,
      showMaterialPrices: showPrices,
    };
  }
}
