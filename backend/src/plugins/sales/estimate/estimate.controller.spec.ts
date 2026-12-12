import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { PERMISSIONS_KEY } from '@kernel/core/auth/decorators/auth.decorators';
import { RolesGuard } from '@kernel/core/auth/guards/roles.guard';
import { seededRolePermissions } from '@kernel/core/database/seeds/seed-roles';
import { expectNoMoneyKeys } from '@kernel/shared/testing/money-keys.helper-spec';
import { validationExceptionFactory } from '@kernel/shared/utils/validation-error.util';

import {
  buildEstimateFixture,
  type EstimateFixture,
} from '@plugins/sales/estimate/estimate-fixture.helper-spec';
import { EstimateController } from '@plugins/sales/estimate/estimate.controller';
import { EstimateEditService } from '@plugins/sales/estimate/services/estimate-edit.service';
import { EstimatePricingService } from '@plugins/sales/estimate/services/estimate-pricing.service';
import { EstimateReviewService } from '@plugins/sales/estimate/services/estimate-review.service';
import { EstimateVerifyService } from '@plugins/sales/estimate/services/estimate-verify.service';
import { EstimateService } from '@plugins/sales/estimate/services/estimate.service';
import { RequestStatus } from '@plugins/sales/request/enums/request-status.enum';

import type { App } from 'supertest/types';

/** Stands in for the JWT guard: the actor travels in a header instead of a token. */
class HeaderAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    req.user = JSON.parse(req.headers['x-test-actor']) as unknown;
    return true;
  }
}

/** An actor holding exactly what the seeded role matrix grants the role. */
function actor(userId: number, role: string): string {
  const permissions = seededRolePermissions(role);
  if (!permissions) throw new Error(`Role ${role} is not seeded`);
  return JSON.stringify({ userId, role, permissions });
}

const SALES_A = actor(11, 'sales');
const SALES_B = actor(12, 'sales');
const MANAGER = actor(20, 'salesManager');
const ENGINEER_A = actor(30, 'engineer');
const ENGINEER_B = actor(31, 'engineer');
const LEAD = actor(40, 'engineeringLead');
const PURCHASING = actor(50, 'purchasing');
const DIRECTOR = actor(51, 'director');
const ADMIN = JSON.stringify({
  userId: 1,
  role: 'admin',
  permissions: ['*:*'],
});

interface PanelBody {
  id: number;
  tag: string;
  unitCost: number;
  total: number;
  bomLines: Array<{
    id: number;
    amount: number;
    unitCost: number;
    itemCode: string;
  }>;
  costLines: Array<{ id: number; amount: number }>;
}
interface Body {
  id: number;
  code: string;
  status: string;
  total: number;
  message: string | string[];
  data: Array<{ id: number; total?: number }>;
  revisions: Array<{ total?: number }>;
  panels: PanelBody[];
  current: {
    panels: PanelBody[];
    status: string;
    revision: number;
    total?: number;
  };
  latestRevision: number;
}
const bodyOf = (res: request.Response): Body => res.body as Body;

/** The panels a response carries: a revision view holds them at the top, a detail under `current`. */
const panelsOf = (body: Body): PanelBody[] =>
  body.panels ?? body.current?.panels ?? [];

/** An estimate body served to an actor without the price scope: no money key, no cost lines. */
function expectPriceFree(body: Body): void {
  expectNoMoneyKeys(body);
  // `costLines` is no money key by name, yet every entry of it is a price.
  for (const panel of panelsOf(body)) {
    expect('costLines' in panel).toBe(false);
  }
}

describe('EstimateController', () => {
  let app: INestApplication<App>;
  let fixture: EstimateFixture;
  let requestId: number;
  let itemId: number;

  beforeEach(async () => {
    fixture = buildEstimateFixture({ registerReferenceChecks: false });
    requestId = fixture.requestAt(RequestStatus.ASSIGNED, {
      salesOwnerId: 11,
      assignedEngineerId: 30,
    }).id;
    itemId = fixture.itemOf({ referencePrice: 1000 }).id;

    const moduleRef = await Test.createTestingModule({
      controllers: [EstimateController],
      providers: [
        { provide: EstimateService, useValue: fixture.service },
        { provide: EstimateEditService, useValue: fixture.editor },
        { provide: EstimatePricingService, useValue: fixture.pricing },
        { provide: EstimateVerifyService, useValue: fixture.verify },
        { provide: EstimateReviewService, useValue: fixture.review },
        { provide: APP_GUARD, useClass: HeaderAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    // The same options main.ts boots with, so a stray body field is a 400 here too.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const as = (token: string) => ({ 'x-test-actor': token });
  const server = () => app.getHttpServer();
  const post = (path: string, token: string, body: object = {}) =>
    request(server()).post(`/sales/estimates${path}`).set(as(token)).send(body);
  const patch = (path: string, token: string, body: object) =>
    request(server())
      .patch(`/sales/estimates${path}`)
      .set(as(token))
      .send(body);
  const del = (path: string, token: string) =>
    request(server()).delete(`/sales/estimates${path}`).set(as(token));
  const get = (path: string, token: string) =>
    request(server()).get(`/sales/estimates${path}`).set(as(token));

  const start = async (token = ENGINEER_A) =>
    bodyOf(await post('', token, { requestId }).expect(201));

  /** A submitted estimate with one panel and one BOM line, entered and handed in by engineer A. */
  const submitted = async () => {
    const made = await start();
    const panelId = bodyOf(
      await post(`/${made.id}/panels`, ENGINEER_A, {
        tag: 'P',
        quantity: 2,
      }).expect(201),
    ).panels[0].id;
    const lineId = bodyOf(
      await post(`/${made.id}/panels/${panelId}/bom-lines`, ENGINEER_A, {
        itemId,
        quantity: 3,
      }).expect(201),
    ).panels[0].bomLines[0].id;
    await post(`/${made.id}/submit`, ENGINEER_A).expect(200);
    return { id: made.id, panelId, lineId };
  };

  describe('permissions', () => {
    it.each([
      ['findAll', 'estimate:read'],
      ['listNotInCatalog', 'item:create'],
      ['findOne', 'estimate:read'],
      ['create', 'estimate:create'],
      ['revise', 'estimate:create'],
      ['submit', 'estimate:submit'],
      ['addPanel', 'estimate:update'],
      ['updatePanel', 'estimate:update'],
      ['deletePanel', 'estimate:update'],
      ['addBomLine', 'estimate:update'],
      ['updateBomLine', 'estimate:update'],
      ['bulkSaveBomLines', 'estimate:update'],
      ['saveCellColors', 'estimate:update'],
      ['deleteBomLine', 'estimate:update'],
      ['verifyBomLine', 'estimate:update'],
      ['verifyAll', 'estimate:update'],
      ['setLineReview', 'estimate:update'],
      ['setUnitCost', 'estimate:price'],
      ['completePricing', 'estimate:price'],
      ['addCostLine', 'estimate:price'],
      ['updateCostLine', 'estimate:price'],
      ['deleteCostLine', 'estimate:price'],
    ])('guards EstimateController.%s with %s', (handler, permission) => {
      const method = Object.getOwnPropertyDescriptor(
        EstimateController.prototype,
        handler,
      )?.value as object;
      expect(Reflect.getMetadata(PERMISSIONS_KEY, method)).toEqual([
        permission,
      ]);
    });

    it('answers the not-in-catalog list to purchasing and 403 to sales and engineers', async () => {
      fixture.dataSource.query.mockResolvedValueOnce([
        {
          id: 5,
          item_name: 'Cap cable',
          item_brand: null,
          item_unit: 'm',
          quantity: '3.000',
          estimate_id: 9,
          estimate_code: 'DT_2027_0001',
          request_code: 'YC_2027_0001',
        },
      ]);

      const listed = await get('/not-in-catalog', PURCHASING).expect(200);
      expect(listed.body).toEqual([
        {
          id: 5,
          itemName: 'Cap cable',
          itemBrand: null,
          itemUnit: 'm',
          quantity: 3,
          estimateId: 9,
          estimateCode: 'DT_2027_0001',
          requestCode: 'YC_2027_0001',
        },
      ]);
      for (const token of [SALES_A, ENGINEER_A]) {
        await get('/not-in-catalog', token).expect(403);
      }
    });

    it('answers 403 to an actor lacking estimate:update, and changes nothing', async () => {
      const made = await start();

      // Sales and the sales manager only read estimates; purchasing holds no estimate scope.
      for (const token of [SALES_A, MANAGER, PURCHASING]) {
        await post(`/${made.id}/panels`, token, {
          tag: 'MSB-01',
          quantity: 1,
        }).expect(403);
      }
      await patch(`/${made.id}/panels/1`, SALES_A, { quantity: 2 }).expect(403);
      await del(`/${made.id}/panels/1`, SALES_A).expect(403);
      await post(`/${made.id}/submit`, SALES_A).expect(403);
      await post(`/${made.id}/revise`, MANAGER).expect(403);
      await post('', SALES_A, { requestId }).expect(403);
      await get(`/${made.id}`, PURCHASING).expect(403);
      expect(fixture.panels.rows).toHaveLength(0);
    });

    it('answers 403 to engineer A and the engineering lead on every pricing route, and 200 to the sales owner', async () => {
      const { id, panelId, lineId } = await submitted();
      const cost = { category: 'labor', amount: 100 };

      for (const token of [ENGINEER_A, LEAD]) {
        await patch(`/${id}/bom-lines/${lineId}/unit-cost`, token, {
          unitCost: 5,
        }).expect(403);
        await post(`/${id}/price`, token).expect(403);
        await post(`/${id}/panels/${panelId}/cost-lines`, token, cost).expect(
          403,
        );
        await patch(`/${id}/cost-lines/1`, token, { amount: 1 }).expect(403);
        await del(`/${id}/cost-lines/1`, token).expect(403);
      }
      expect(fixture.costLines.rows).toHaveLength(0);
      expect(fixture.bomLines.rows[0].unitCost).toBe(1000);

      await patch(`/${id}/bom-lines/${lineId}/unit-cost`, SALES_A, {
        unitCost: 5,
      }).expect(200);
      const added = bodyOf(
        await post(`/${id}/panels/${panelId}/cost-lines`, SALES_A, cost).expect(
          201,
        ),
      );
      const costId = added.panels[0].costLines[0].id;
      await patch(`/${id}/cost-lines/${costId}`, SALES_A, {
        amount: 200,
      }).expect(200);
      await del(`/${id}/cost-lines/${costId}`, SALES_A).expect(200);
      await post(`/${id}/price`, SALES_A).expect(200);
    });

    it('prices several lines over HTTP through the real pipe and keeps the single-line route', async () => {
      const { id, lineId } = await submitted();
      const bulk = `/${id}/bom-lines/unit-costs/bulk`;

      for (const token of [ENGINEER_A, LEAD]) {
        await patch(bulk, token, {
          items: [{ lineId, unitCost: 5 }],
        }).expect(403);
      }
      await patch(bulk, SALES_B, {
        items: [{ lineId, unitCost: 5 }],
      }).expect(404);
      expect(fixture.bomLines.rows[0].unitCost).toBe(1000);

      for (const token of [SALES_A, MANAGER, DIRECTOR]) {
        await patch(bulk, token, {
          items: [{ lineId, unitCost: 7 }],
        }).expect(200);
      }
      expect(fixture.bomLines.rows[0].unitCost).toBe(7);
      await patch(`/${id}/bom-lines/${lineId}/unit-cost`, SALES_A, {
        unitCost: 8,
      }).expect(200);
      expect(fixture.bomLines.rows[0].unitCost).toBe(8);
    });

    it('keeps prices out of the answer of the bulk unit-cost route for an actor without reference-price read', async () => {
      const { id, lineId } = await submitted();
      const sales = JSON.parse(SALES_A) as { permissions: string[] };
      const blind = JSON.stringify({
        ...sales,
        userId: 11,
        role: 'sales',
        permissions: sales.permissions.filter(
          (permission) => permission !== 'reference_price:read',
        ),
      });

      const res = await patch(`/${id}/bom-lines/unit-costs/bulk`, blind, {
        items: [{ lineId, unitCost: 7 }],
      }).expect(200);

      expectPriceFree(bodyOf(res));
      expect(fixture.bomLines.rows[0].unitCost).toBe(7);
    });

    it.each([
      ['an empty list', { items: [] }],
      ['no list', {}],
      ['a list that is not an array', { items: {} }],
      ['a blank cost', { items: [{ lineId: 1, unitCost: '' }] }],
      ['a null cost', { items: [{ lineId: 1, unitCost: null }] }],
      ['a boolean cost', { items: [{ lineId: 1, unitCost: true }] }],
      ['an array cost', { items: [{ lineId: 1, unitCost: [] }] }],
      ['a negative cost', { items: [{ lineId: 1, unitCost: -1 }] }],
      ['three decimals', { items: [{ lineId: 1, unitCost: 1.005 }] }],
      ['an exponent-form fraction', { items: [{ lineId: 1, unitCost: 1e-7 }] }],
      ['a cost beyond the cap', { items: [{ lineId: 1, unitCost: 1e11 }] }],
      [
        'a line id that is not an integer',
        { items: [{ lineId: 1.5, unitCost: 1 }] },
      ],
      ['a text line id', { items: [{ lineId: 'x', unitCost: 1 }] }],
      ['a stray field', { items: [{ lineId: 1, unitCost: 1, note: 'x' }] }],
    ])(
      'answers 400 to %s on the bulk unit-cost route and stores nothing',
      async (_name, body) => {
        const { id } = await submitted();

        await patch(`/${id}/bom-lines/unit-costs/bulk`, SALES_A, body).expect(
          400,
        );

        expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
      },
    );

    describe('cost line amounts on the bulk pricing route', () => {
      /** A submitted estimate with one cost line on its panel, priced by sales A. */
      const withCostLine = async () => {
        const made = await submitted();
        const added = bodyOf(
          await post(`/${made.id}/panels/${made.panelId}/cost-lines`, SALES_A, {
            category: 'labor',
            amount: 100,
          }).expect(201),
        );
        return { ...made, costId: added.panels[0].costLines[0].id };
      };
      const bulk = (id: number) => `/${id}/bom-lines/unit-costs/bulk`;

      it('saves cost lines alone or with unit costs through the real pipe', async () => {
        const { id, lineId, costId } = await withCostLine();

        await patch(bulk(id), SALES_A, {
          costLines: [{ lineId: costId, amount: 250 }],
        }).expect(200);
        expect(fixture.costLines.rows[0].amount).toBe(250);

        await patch(bulk(id), MANAGER, {
          items: [{ lineId, unitCost: 9 }],
          costLines: [{ lineId: costId, amount: 0 }],
        }).expect(200);
        expect(fixture.bomLines.rows[0].unitCost).toBe(9);
        expect(fixture.costLines.rows[0].amount).toBe(0);
      });

      it('answers 403 to an engineer, 404 to another sales user and keeps the amount', async () => {
        const { id, costId } = await withCostLine();
        const body = { costLines: [{ lineId: costId, amount: 5 }] };

        await patch(bulk(id), ENGINEER_A, body).expect(403);
        await patch(bulk(id), SALES_B, body).expect(404);

        expect(fixture.costLines.rows[0].amount).toBe(100);
      });

      it.each([
        ['an empty body', {}],
        ['two empty lists', { items: [], costLines: [] }],
        ['null lists', { items: null, costLines: null }],
        ['no cost line', { costLines: [] }],
        ['a blank amount', { costLines: [{ lineId: 1, amount: '' }] }],
        ['a null amount', { costLines: [{ lineId: 1, amount: null }] }],
        ['a boolean amount', { costLines: [{ lineId: 1, amount: true }] }],
        ['an array amount', { costLines: [{ lineId: 1, amount: [] }] }],
        ['a text amount', { costLines: [{ lineId: 1, amount: 'x' }] }],
        ['a negative amount', { costLines: [{ lineId: 1, amount: -1 }] }],
        ['a fractional amount', { costLines: [{ lineId: 1, amount: 1.5 }] }],
        [
          'an amount beyond the cap',
          { costLines: [{ lineId: 1, amount: 1e13 }] },
        ],
        ['a text line id', { costLines: [{ lineId: 'x', amount: 1 }] }],
        ['a stray field', { costLines: [{ lineId: 1, amount: 1, note: 'x' }] }],
      ])('answers 400 to %s and stores nothing', async (_name, body) => {
        const { id } = await withCostLine();

        await patch(bulk(id), SALES_A, body).expect(400);

        expect(fixture.costLines.rows[0].amount).toBe(100);
      });

      it('keeps prices out of an answer that carries cost lines only', async () => {
        const { id, costId } = await withCostLine();
        const sales = JSON.parse(SALES_A) as { permissions: string[] };
        const blind = JSON.stringify({
          ...sales,
          userId: 11,
          role: 'sales',
          permissions: sales.permissions.filter(
            (permission) => permission !== 'reference_price:read',
          ),
        });

        const res = await patch(bulk(id), blind, {
          costLines: [{ lineId: costId, amount: 7 }],
        }).expect(200);

        expectPriceFree(bodyOf(res));
        expect(fixture.costLines.rows[0].amount).toBe(7);
      });
    });

    it('answers 400 to more than 1000 items on the bulk unit-cost route', async () => {
      const { id, lineId } = await submitted();
      const items = Array.from({ length: 1001 }, () => ({
        lineId,
        unitCost: 1,
      }));

      await patch(`/${id}/bom-lines/unit-costs/bulk`, SALES_A, {
        items,
      }).expect(400);
    });

    it('answers 404 to a sales user who does not own the request on the pricing routes', async () => {
      const { id, panelId, lineId } = await submitted();

      await patch(`/${id}/bom-lines/${lineId}/unit-cost`, SALES_B, {
        unitCost: 5,
      }).expect(404);
      await post(`/${id}/panels/${panelId}/cost-lines`, SALES_B, {
        category: 'labor',
        amount: 1,
      }).expect(404);
      await post(`/${id}/price`, SALES_B).expect(404);
      expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
    });

    it('answers 404 to the administrator on a BOM line edit, and 200 to the director and the engineering lead', async () => {
      const made = await start();
      const panelId = bodyOf(
        await post(`/${made.id}/panels`, ENGINEER_A, {
          tag: 'P',
          quantity: 1,
        }).expect(201),
      ).panels[0].id;
      const withLine = bodyOf(
        await post(`/${made.id}/panels/${panelId}/bom-lines`, ENGINEER_A, {
          itemId,
          quantity: 1,
        }).expect(201),
      );
      const lineId = withLine.panels[0].bomLines[0].id;

      await patch(`/${made.id}/bom-lines/${lineId}`, DIRECTOR, {
        quantity: 2,
      }).expect(200);
      await get(`/${made.id}`, DIRECTOR).expect(200);
      // The administrator holds every permission, yet is not a writer of the estimate.
      await patch(`/${made.id}/bom-lines/${lineId}`, ADMIN, {
        quantity: 2,
      }).expect(404);
      await get(`/${made.id}`, ADMIN).expect(200);
      await patch(`/${made.id}/bom-lines/${lineId}`, LEAD, {
        quantity: 2,
      }).expect(200);
    });

    it('answers 404 to the permission-holding engineer B for every write, leaving no trace', async () => {
      const made = await start();

      await post(`/${made.id}/panels`, ENGINEER_B, {
        tag: 'MSB-01',
        quantity: 1,
      }).expect(404);
      await post(`/${made.id}/submit`, ENGINEER_B).expect(404);
      await post(`/${made.id}/revise`, ENGINEER_B).expect(404);
      await get(`/${made.id}`, ENGINEER_B).expect(404);
      expect(fixture.panels.rows).toHaveLength(0);
    });
  });

  describe('verifying AI lines over HTTP', () => {
    /** A draft with one panel and one line an AI run is taken to have chosen. */
    const aiDraft = async () => {
      const made = await start();
      const panelId = bodyOf(
        await post(`/${made.id}/panels`, ENGINEER_A, {
          tag: 'P',
          quantity: 1,
        }).expect(201),
      ).panels[0].id;
      const lineId = bodyOf(
        await post(`/${made.id}/panels/${panelId}/bom-lines`, ENGINEER_A, {
          itemId,
          quantity: 1,
        }).expect(201),
      ).panels[0].bomLines[0].id;
      Object.assign(fixture.bomLines.rows[0], {
        isAiGenerated: true,
        isVerified: false,
      });
      return { id: made.id, lineId };
    };

    it('answers 403 to sales and the manager, 404 to engineer B, and 200 to engineer A, with no money in the body', async () => {
      const { id, lineId } = await aiDraft();

      for (const token of [SALES_A, MANAGER, PURCHASING]) {
        await patch(`/${id}/bom-lines/${lineId}/verify`, token, {}).expect(403);
        await post(`/${id}/verify`, token).expect(403);
      }
      await patch(`/${id}/bom-lines/${lineId}/verify`, ENGINEER_B, {}).expect(
        404,
      );
      await post(`/${id}/verify`, ENGINEER_B).expect(404);
      expect(fixture.bomLines.rows[0]).toMatchObject({ isVerified: false });

      const one = await patch(
        `/${id}/bom-lines/${lineId}/verify`,
        ENGINEER_A,
        {},
      ).expect(200);
      expectPriceFree(bodyOf(one));
      expect(fixture.bomLines.rows[0]).toMatchObject({ isVerified: true });
      expect(
        (bodyOf(one) as unknown as { unverifiedAiCount: number })
          .unverifiedAiCount,
      ).toBe(0);
      expectPriceFree(
        bodyOf(await post(`/${id}/verify`, ENGINEER_A).expect(200)),
      );
    });
  });

  describe('the whole flow over HTTP', () => {
    it('builds, submits, is priced by sales, refuses edits, and revises', async () => {
      const made = await start();
      expect(made).toMatchObject({
        code: expect.stringMatching(/^DT_\d{4}_0001$/) as string,
        status: 'draft',
        current: { revision: 1, status: 'draft' },
      });

      const panelRes = await post(`/${made.id}/panels`, ENGINEER_A, {
        tag: ' MSB-01 ',
        description: 'Main board',
        quantity: 2,
      }).expect(201);
      const panelId = bodyOf(panelRes).panels[0].id;
      expect(bodyOf(panelRes).panels[0].tag).toBe('MSB-01');

      await post(`/${made.id}/panels/${panelId}/bom-lines`, ENGINEER_A, {
        itemId,
        quantity: 12.5,
      }).expect(201);
      // 12.5 × 1,000 × 2 panels, as the sales owner reads them: no cost line yet
      expect(
        bodyOf(await get(`/${made.id}`, SALES_A).expect(200)),
      ).toMatchObject({
        total: 25000,
        current: { panels: [{ unitCost: 12500, total: 25000 }] },
      });
      const lineId = bodyOf(await get(`/${made.id}`, SALES_A).expect(200))
        .current.panels[0].bomLines[0].id;
      // A draft takes no price: sales prices the submitted revision.
      await patch(`/${made.id}/bom-lines/${lineId}/unit-cost`, SALES_A, {
        unitCost: 2000,
      }).expect(409);
      await post(`/${made.id}/price`, SALES_A).expect(409);

      const submitted = await post(`/${made.id}/submit`, ENGINEER_A).expect(
        200,
      );
      expect(bodyOf(submitted)).toMatchObject({ status: 'submitted' });
      expect(fixture.requests.rows[0].status).toBe(RequestStatus.ESTIMATED);
      expect(fixture.notifications.emit).toHaveBeenCalledTimes(1);

      await patch(`/${made.id}/bom-lines/${lineId}/unit-cost`, SALES_A, {
        unitCost: 2000,
      }).expect(200);
      await post(`/${made.id}/panels/${panelId}/cost-lines`, SALES_A, {
        category: 'labor',
        amount: 1200000,
      }).expect(201);
      // (12.5 × 2,000 + 1,200,000) × 2 panels
      expect(
        bodyOf(await get(`/${made.id}`, SALES_A).expect(200)),
      ).toMatchObject({
        total: 2450000,
        current: {
          pricedAt: null,
          panels: [{ unitCost: 1225000, total: 2450000 }],
        },
      });
      const priced = bodyOf(
        await post(`/${made.id}/price`, SALES_A).expect(200),
      );
      expect(priced).toMatchObject({
        status: 'submitted',
        pricedAt: expect.any(String) as string,
      });
      // A priced revision is frozen for sales too.
      await patch(`/${made.id}/bom-lines/${lineId}/unit-cost`, SALES_A, {
        unitCost: 1,
      }).expect(409);
      await post(`/${made.id}/price`, SALES_A).expect(409);

      await post(`/${made.id}/panels`, ENGINEER_A, {
        tag: 'MSB-02',
        quantity: 1,
      }).expect(409);
      await patch(`/${made.id}/bom-lines/${lineId}`, ENGINEER_A, {
        quantity: 1,
      }).expect(409);
      await del(`/${made.id}/panels/${panelId}`, LEAD).expect(409);
      await post(`/${made.id}/submit`, ENGINEER_A).expect(409);

      const revised = await post(`/${made.id}/revise`, ENGINEER_A).expect(200);
      expect(bodyOf(revised)).toMatchObject({
        status: 'draft',
        latestRevision: 2,
        current: { revision: 2, status: 'draft' },
      });
      await post(`/${made.id}/revise`, ENGINEER_A).expect(409);
    });

    it('lets Sales A read their estimate (200) and Sales B not (404); lists follow the scope', async () => {
      const made = await start();

      await get(`/${made.id}`, SALES_A).expect(200);
      await get(`/${made.id}`, SALES_B).expect(404);
      await get(`/${made.id}?revision=3`, SALES_A).expect(404);

      const own = await get('', SALES_A).expect(200);
      expect(bodyOf(own).data.map((row) => row.id)).toEqual([made.id]);
      const others = await get('', SALES_B).expect(200);
      expect(bodyOf(others).data).toEqual([]);
      const engineerB = await get('', ENGINEER_B).expect(200);
      expect(bodyOf(engineerB).data).toEqual([]);
      const filtered = await get(
        `?status=draft&requestId=${requestId}`,
        LEAD,
      ).expect(200);
      expect(bodyOf(filtered).data).toHaveLength(1);
    });
  });

  describe('money visibility', () => {
    /**
     * Runs every estimate route open to one actor. Sales prices the submitted revision in the
     * middle, so the revision the actor then revises already carries unit costs and cost lines.
     */
    async function flowAs(token: string): Promise<Body[]> {
      const bodies: Body[] = [];
      const seen = (res: request.Response) => {
        const body = bodyOf(res);
        bodies.push(body);
        return body;
      };

      const id = seen(await post('', token, { requestId }).expect(201)).id;
      const panelId = seen(
        await post(`/${id}/panels`, token, { tag: 'P1', quantity: 2 }).expect(
          201,
        ),
      ).panels[0].id;
      const lineId = seen(
        await post(`/${id}/panels/${panelId}/bom-lines`, token, {
          itemId,
          quantity: 2,
        }).expect(201),
      ).panels[0].bomLines[0].id;

      const secondId = seen(
        await post(`/${id}/panels`, token, { tag: 'P2', quantity: 1 }).expect(
          201,
        ),
      ).panels[1].id;
      const secondLine = seen(
        await post(`/${id}/panels/${secondId}/bom-lines`, token, {
          itemId,
          quantity: 1,
        }).expect(201),
      ).panels[1].bomLines[0].id;
      seen(await del(`/${id}/bom-lines/${secondLine}`, token).expect(200));
      seen(await del(`/${id}/panels/${secondId}`, token).expect(200));

      seen(
        await patch(`/${id}/panels/${panelId}`, token, {
          description: 'Main',
        }).expect(200),
      );
      seen(
        await patch(`/${id}/bom-lines/${lineId}`, token, {
          quantity: 3,
        }).expect(200),
      );

      // An empty page would pass the no-money check without proving anything.
      expect(
        seen(await get('', token).expect(200)).data.length,
      ).toBeGreaterThan(0);
      seen(await get(`/${id}`, token).expect(200));
      seen(await post(`/${id}/submit`, token).expect(200));

      await patch(`/${id}/bom-lines/${lineId}/unit-cost`, SALES_A, {
        unitCost: 1000,
      }).expect(200);
      await post(`/${id}/panels/${panelId}/cost-lines`, SALES_A, {
        category: 'labor',
        amount: 500000,
      }).expect(201);
      await post(`/${id}/price`, SALES_A).expect(200);

      seen(await post(`/${id}/revise`, token).expect(200));
      seen(await get(`/${id}`, token).expect(200));
      seen(await get(`/${id}?revision=1`, token).expect(200));
      return bodies;
    }

    it.each([
      ['an engineer', ENGINEER_A],
      ['the engineering lead', LEAD],
    ])(
      'sends %s no money key and no cost line on any route',
      async (_label, token) => {
        const bodies = await flowAs(token);

        // create, 2 adds, a second panel and line added then deleted, 2 updates,
        // list, detail, submit, revise, then two details
        expect(bodies).toHaveLength(15);
        for (const body of bodies) expectPriceFree(body);
      },
    );

    it('keeps the figures for sales, the sales manager and the director', async () => {
      const id = (await flowAs(ENGINEER_A))[0].id;

      for (const token of [SALES_A, MANAGER, DIRECTOR]) {
        for (const path of [`/${id}`, `/${id}?revision=1`]) {
          const body = bodyOf(await get(path, token).expect(200));
          const panel = body.current.panels[0];
          expect(panel.costLines[0].amount).toBeGreaterThan(0);
          expect(panel.bomLines[0].unitCost).toBeGreaterThan(0);
          expect(body.total).toBeGreaterThan(0);
          expect(body.current.total).toBeGreaterThan(0);
          expect(body.revisions[0].total).toBeGreaterThan(0);
        }
        const list = bodyOf(await get('', token).expect(200));
        expect(list.data[0].total).toBeGreaterThan(0);
      }
    });

    it('keeps the figures in the body of a draft edit by the director', async () => {
      const made = await start();
      const panelId = bodyOf(
        await post(`/${made.id}/panels`, DIRECTOR, {
          tag: 'P',
          quantity: 1,
        }).expect(201),
      ).panels[0].id;

      const edited = bodyOf(
        await post(`/${made.id}/panels/${panelId}/bom-lines`, DIRECTOR, {
          itemId,
          quantity: 2,
        }).expect(201),
      );

      expect(edited.total).toBeGreaterThan(0);
      expect(edited.panels[0].total).toBeGreaterThan(0);
      expect(edited.panels[0].bomLines[0].unitCost).toBeGreaterThan(0);
      expect(edited.panels[0].costLines).toEqual([]);
    });
  });

  describe('bulk BOM save over HTTP', () => {
    /** A draft with one panel and one line, and what a client holds to save it again. */
    const draftToSave = async () => {
      const made = await start();
      const panel = bodyOf(
        await post(`/${made.id}/panels`, ENGINEER_A, {
          tag: 'P',
          quantity: 1,
        }).expect(201),
      ).panels[0];
      const view = bodyOf(
        await post(`/${made.id}/panels/${panel.id}/bom-lines`, ENGINEER_A, {
          itemId,
          quantity: 1,
        }).expect(201),
      ) as Body & { updatedAt: string };
      return {
        id: made.id,
        panelId: panel.id,
        lineId: view.panels[0].bomLines[0].id,
        baseUpdatedAt: view.updatedAt,
      };
    };

    it('reaches the bulk route, not the single-line one, and saves', async () => {
      const { id, panelId, lineId, baseUpdatedAt } = await draftToSave();

      const res = await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
        baseUpdatedAt,
        update: [{ id: lineId, panelId, quantity: 4 }],
        create: [{ panelId, itemId, quantity: 2 }],
      }).expect(200);

      expect(fixture.bomLines.rows.map((row) => row.quantity)).toEqual([4, 2]);
      expectPriceFree(bodyOf(res));
    });

    it('accepts identity on a bulk update and relinks the line', async () => {
      const { id, panelId, lineId, baseUpdatedAt } = await draftToSave();
      const other = fixture.itemOf({ referencePrice: 30 });

      const res = await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
        baseUpdatedAt,
        update: [{ id: lineId, panelId, itemId: other.id }],
      }).expect(200);

      expect(fixture.bomLines.rows[0].itemId).toBe(other.id);
      expectPriceFree(bodyOf(res));
    });

    it('accepts a name, brand and unit for a free line', async () => {
      const { id, panelId, lineId, baseUpdatedAt } = await draftToSave();
      Object.assign(fixture.bomLines.rows[0], { itemId: null, itemCode: '' });

      await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
        baseUpdatedAt,
        update: [
          {
            id: lineId,
            panelId,
            itemName: 'Cable',
            itemBrand: null,
            itemUnit: 'm',
          },
        ],
      }).expect(200);

      expect(fixture.bomLines.rows[0]).toMatchObject({
        itemName: 'Cable',
        itemBrand: null,
        itemUnit: 'm',
      });
    });

    it.each([
      [
        'an itemName that is not a string',
        { itemName: 5 },
        'update.0.itemName',
      ],
      [
        'an itemName that is too long',
        { itemName: 'x'.repeat(300) },
        'update.0.itemName',
      ],
      [
        'an itemUnit that is too long',
        { itemUnit: 'x'.repeat(60) },
        'update.0.itemUnit',
      ],
      ['a fractional itemId', { itemId: 1.5 }, 'update.0.itemId'],
      ['a null itemId', { itemId: null }, 'update.0.itemId'],
    ])('rejects %s (400) with the field named', async (_label, part, field) => {
      const { id, panelId, lineId, baseUpdatedAt } = await draftToSave();

      const res = await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
        baseUpdatedAt,
        update: [{ id: lineId, panelId, ...part }],
      }).expect(400);

      const { errors } = res.body as { errors: Array<{ field: string }> };
      expect(errors.map((entry) => entry.field)).toContain(field);
    });

    it('still refuses identity on the single-line route', async () => {
      const { id, lineId } = await draftToSave();

      await patch(`/${id}/bom-lines/${lineId}`, ENGINEER_A, {
        itemId: 99,
      }).expect(400);
      await patch(`/${id}/bom-lines/${lineId}`, ENGINEER_A, {
        itemName: 'X',
      }).expect(400);
      expect(fixture.bomLines.rows[0].itemId).toBe(itemId);
    });

    it.each([
      [
        'a unit cost on a created line',
        'create',
        { itemId, quantity: 1, unitCost: 5 },
      ],
      [
        'a unit cost on an updated line',
        'update',
        { id: 1, quantity: 1, unitCost: 5 },
      ],
      [
        'an amount on an updated line',
        'update',
        { id: 1, quantity: 1, amount: 5 },
      ],
    ])('rejects %s (400) and changes nothing', async (_label, kind, line) => {
      const { id, panelId, baseUpdatedAt } = await draftToSave();

      await patch(`/${id}/bom-lines/bulk`, DIRECTOR, {
        baseUpdatedAt,
        update: kind === 'update' ? [{ panelId, ...line }] : [],
        create: kind === 'create' ? [{ panelId, ...line }] : [],
      }).expect(400);

      expect(fixture.bomLines.rows).toHaveLength(1);
      expect(fixture.bomLines.rows[0].quantity).toBe(1);
    });

    it('accepts a body with only deletions or only panel quantities', async () => {
      const { id, panelId, lineId, baseUpdatedAt } = await draftToSave();

      const first = await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
        baseUpdatedAt,
        panels: [{ id: panelId, quantity: 2 }],
      }).expect(200);
      expect(fixture.panels.rows[0].quantity).toBe(2);

      const next = (first.body as { updatedAt: string }).updatedAt;
      const second = await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
        baseUpdatedAt: next,
        delete: [lineId],
      }).expect(200);
      expect(fixture.bomLines.rows).toHaveLength(0);
      expectPriceFree(bodyOf(second));
    });

    it.each([
      ['a delete entry that is not a number', { delete: ['x'] }, 'delete'],
      ['a delete id below one', { delete: [0] }, 'delete'],
      [
        'a panel quantity of zero',
        { panels: [{ id: 1, quantity: 0 }] },
        'panels.0.quantity',
      ],
      [
        'a fractional panel quantity',
        { panels: [{ id: 1, quantity: 1.5 }] },
        'panels.0.quantity',
      ],
      [
        'a huge panel quantity',
        { panels: [{ id: 1, quantity: 1000000 }] },
        'panels.0.quantity',
      ],
      [
        'more than 200 deletions',
        { delete: Array.from({ length: 201 }, (_, n) => n + 1) },
        'delete',
      ],
    ])(
      'rejects %s (400) with the field named, and changes nothing',
      async (_label, part, field) => {
        const { id, baseUpdatedAt } = await draftToSave();

        const res = await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
          baseUpdatedAt,
          ...part,
        }).expect(400);

        // The body names the rejected path in `errors[].field`, which is what the client reads.
        const { errors } = res.body as { errors: Array<{ field: string }> };
        expect(errors.map((entry) => entry.field)).toContain(field);
        expect(fixture.bomLines.rows).toHaveLength(1);
        expect(fixture.panels.rows[0].quantity).toBe(1);
      },
    );

    it('rejects more than 200 changes spread over the arrays (400)', async () => {
      const { id, panelId, baseUpdatedAt } = await draftToSave();

      await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
        baseUpdatedAt,
        update: Array.from({ length: 100 }, (_, n) => ({
          id: n + 1,
          panelId,
          quantity: 1,
        })),
        delete: Array.from({ length: 101 }, (_, n) => n + 500),
      }).expect(400);

      expect(fixture.bomLines.rows).toHaveLength(1);
    });

    it('answers 403 to a reader sending deletions and panel quantities, and changes nothing', async () => {
      const { id, panelId, lineId, baseUpdatedAt } = await draftToSave();

      for (const token of [SALES_A, MANAGER, PURCHASING]) {
        await patch(`/${id}/bom-lines/bulk`, token, {
          baseUpdatedAt,
          delete: [lineId],
          panels: [{ id: panelId, quantity: 5 }],
        }).expect(403);
      }
      expect(fixture.bomLines.rows).toHaveLength(1);
      expect(fixture.panels.rows[0].quantity).toBe(1);
    });

    it('reaches the colors route, not the single-line one, and answers 403 to a reader', async () => {
      const { id, lineId } = await draftToSave();

      const res = await patch(`/${id}/bom-lines/colors`, ENGINEER_A, {
        changes: [{ lineId, column: 'note', color: 'yellow' }],
      }).expect(200);

      expect(fixture.bomLines.rows[0].cellColors).toEqual({ note: 'yellow' });
      expectPriceFree(bodyOf(res));
      for (const token of [SALES_A, MANAGER, PURCHASING]) {
        await patch(`/${id}/bom-lines/colors`, token, {
          changes: [{ lineId, column: 'note', color: 'red' }],
        }).expect(403);
      }
      expect(fixture.bomLines.rows[0].cellColors).toEqual({ note: 'yellow' });
    });

    it.each([
      [
        'a column outside the set',
        { lineId: 1, column: 'unitCost', color: 'red' },
      ],
      [
        'a color outside the palette',
        { lineId: 1, column: 'note', color: '#ff0000' },
      ],
      ['a missing color', { lineId: 1, column: 'note' }],
    ])('rejects %s (400) and changes nothing', async (_label, change) => {
      const { id } = await draftToSave();

      await patch(`/${id}/bom-lines/colors`, ENGINEER_A, {
        changes: [change],
      }).expect(400);

      expect(fixture.bomLines.rows[0].cellColors ?? {}).toEqual({});
    });

    it('answers 403 to an actor lacking estimate:update, and changes nothing', async () => {
      const { id, panelId, lineId, baseUpdatedAt } = await draftToSave();

      for (const token of [SALES_A, MANAGER, PURCHASING]) {
        await patch(`/${id}/bom-lines/bulk`, token, {
          baseUpdatedAt,
          update: [{ id: lineId, panelId, quantity: 9 }],
          create: [],
        }).expect(403);
      }
      expect(fixture.bomLines.rows[0].quantity).toBe(1);
    });

    it('keeps the figures in the body for a price holder and drops them for an engineer', async () => {
      const { id, panelId, lineId, baseUpdatedAt } = await draftToSave();

      const asEngineer = await patch(`/${id}/bom-lines/bulk`, ENGINEER_A, {
        baseUpdatedAt,
        update: [{ id: lineId, panelId, quantity: 2 }],
        create: [],
      }).expect(200);
      expectPriceFree(bodyOf(asEngineer));

      const next = (asEngineer.body as { updatedAt: string }).updatedAt;
      const asDirector = await patch(`/${id}/bom-lines/bulk`, DIRECTOR, {
        baseUpdatedAt: next,
        update: [{ id: lineId, panelId, quantity: 3 }],
        create: [],
      }).expect(200);
      expect(bodyOf(asDirector).panels[0].bomLines[0].amount).toBe(3000);
    });
  });

  describe('validation through the real pipe', () => {
    it.each([
      ['an unknown field', { tag: 'P', quantity: 1, total: 5 }],
      ['a blank tag', { tag: '   ', quantity: 1 }],
      ['a missing tag', { quantity: 1 }],
      ['a zero quantity', { tag: 'P', quantity: 0 }],
      ['a fractional panel quantity', { tag: 'P', quantity: 1.5 }],
      ['a huge panel quantity', { tag: 'P', quantity: 1000000 }],
    ])('rejects a panel with %s (400)', async (_label, body) => {
      const made = await start();

      await post(`/${made.id}/panels`, ENGINEER_A, body).expect(400);
      expect(fixture.panels.rows).toHaveLength(0);
    });

    it.each([
      ['a quantity of 0', { quantity: 0 }],
      ['four decimals of quantity', { quantity: 1.0001 }],
      ['a negative unit cost', { quantity: 1, unitCost: -1 }],
      ['three decimals of unit cost', { quantity: 1, unitCost: 1.005 }],
      ['a client-sent amount', { quantity: 1, amount: 99 }],
      ['a missing item', { quantity: 1, itemId: undefined }],
    ])('rejects a BOM line with %s (400)', async (_label, body) => {
      const made = await start();
      const panel = bodyOf(
        await post(`/${made.id}/panels`, ENGINEER_A, {
          tag: 'P',
          quantity: 1,
        }).expect(201),
      ).panels[0];

      await post(`/${made.id}/panels/${panel.id}/bom-lines`, ENGINEER_A, {
        itemId,
        ...body,
      }).expect(400);
      expect(fixture.bomLines.rows).toHaveLength(0);
    });

    it.each([
      ['an unknown category', { category: 'travel', amount: 1 }],
      ['a negative amount', { category: 'labor', amount: -5 }],
      ['a fractional amount', { category: 'labor', amount: 1000.5 }],
      ['a missing amount', { category: 'labor' }],
    ])('rejects a cost line with %s (400)', async (_label, body) => {
      const { id, panelId } = await submitted();

      await post(`/${id}/panels/${panelId}/cost-lines`, SALES_A, body).expect(
        400,
      );
      expect(fixture.costLines.rows).toHaveLength(0);
    });

    it.each([
      ['a negative unit cost', { unitCost: -1 }],
      ['three decimals', { unitCost: 1.005 }],
      ['a unit cost beyond the cap', { unitCost: 10000000001 }],
      ['a missing unit cost', {}],
      ['a client-sent amount', { unitCost: 5, amount: 99 }],
    ])('rejects a unit cost with %s (400)', async (_label, body) => {
      const { id, lineId } = await submitted();

      await patch(`/${id}/bom-lines/${lineId}/unit-cost`, SALES_A, body).expect(
        400,
      );
      expect(fixture.bomLines.rows[0].unitCost).toBe(1000);
    });

    it('rejects a unit cost on a draft BOM line (400) and prices the line at the reference price without it', async () => {
      const made = await start();
      const panel = bodyOf(
        await post(`/${made.id}/panels`, ENGINEER_A, {
          tag: 'P',
          quantity: 1,
        }).expect(201),
      ).panels[0];
      const path = `/${made.id}/panels/${panel.id}/bom-lines`;

      await post(path, DIRECTOR, { itemId, quantity: 1, unitCost: 5 }).expect(
        400,
      );
      await post(path, ENGINEER_A, { itemId, quantity: 1, unitCost: 5 }).expect(
        400,
      );
      expect(fixture.bomLines.rows).toHaveLength(0);

      const added = bodyOf(
        await post(path, DIRECTOR, { itemId, quantity: 1 }).expect(201),
      );
      expect(added.panels[0].bomLines[0].unitCost).toBe(1000);
      await patch(
        `/${made.id}/bom-lines/${added.panels[0].bomLines[0].id}`,
        DIRECTOR,
        { unitCost: 5 },
      ).expect(400);
    });

    it('does not let a line change its item', async () => {
      const made = await start();
      const panel = bodyOf(
        await post(`/${made.id}/panels`, ENGINEER_A, {
          tag: 'P',
          quantity: 1,
        }).expect(201),
      ).panels[0];
      const withLine = bodyOf(
        await post(`/${made.id}/panels/${panel.id}/bom-lines`, ENGINEER_A, {
          itemId,
          quantity: 1,
        }).expect(201),
      );

      await patch(
        `/${made.id}/bom-lines/${withLine.panels[0].bomLines[0].id}`,
        ENGINEER_A,
        { itemId: itemId + 1 },
      ).expect(400);
    });

    it('rejects a start without a request id (400)', async () => {
      await post('', ENGINEER_A, {}).expect(400);
      await post('', ENGINEER_A, { requestId: 0 }).expect(400);
      await post('', ENGINEER_A, { requestId, status: 'submitted' }).expect(
        400,
      );
    });
  });
});
