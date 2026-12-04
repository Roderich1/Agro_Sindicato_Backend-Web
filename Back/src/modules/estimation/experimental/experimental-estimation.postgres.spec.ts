import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { PrismaService } from "@/shared/infrastructure/persistence/prisma/prisma.service";
import * as bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
// @ts-expect-error supertest has no declaration in the baseline test setup.
import request = require("supertest");
import { CollectiveConfig } from "../../collective/application/collective-config";
import { createIsolatedDatabase, createSyncV1App, type Fixture, seedFixture } from "../../sync-v1/test-support/sync-v1-test-app";
import { sealedConsumptionCampaigns, type SyntheticSource } from "../test-support/synthetic-sources";

const postgresUrl = process.env["F12_EST_PG_TEST_URL"];
const describePostgres = postgresUrl ? describe : describe.skip;
const ROOT = "/api/v1/estimation-experimental";

describePostgres("Random Forest experimental HTTP and PostgreSQL", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let config: ConfigService;
  let fixture: Fixture;
  let originalEnv: NodeJS.ProcessEnv;
  let sources: SyntheticSource[];
  let missing: string;
  let suppressed: { campaignId: string; sealId: string };
  const tokens = new Map<keyof Fixture["members"], string>();

  const http = () => request(app.getHttpServer());
  const inventory = (id: string) => `${ROOT}/campaigns/${id}`;
  const paths = () => [`${ROOT}/synthetic`, inventory(fixture.campaigns.openA)];
  const auth = (person: keyof Fixture["members"]) => ({ Authorization: `Bearer ${tokens.get(person)}` });

  beforeAll(async () => {
    originalEnv = { ...process.env };
    delete process.env["ESTIMATION_EXPERIMENT"];
    delete process.env["RAILWAY_ENVIRONMENT_ID"];
    process.env["ESTIMATION_WORKER"] = "disabled";
    const url = await createIsolatedDatabase(postgresUrl!, "experimental_estimation");
    ({ app, prisma } = await createSyncV1App(url));
    config = app.get(ConfigService);
    fixture = await seedFixture(prisma);
    const password = randomUUID();
    const passwordHash = await bcrypt.hash(password, 4);
    for (const person of ["adminA", "directorA", "farmerA"] as const) {
      const member = await prisma.member.findUniqueOrThrow({ where: { id: fixture.members[person] } });
      const user = await prisma.user.update({ where: { id: member.userId }, data: { passwordHash } });
      const login = await http().post("/api/v1/auth/login").send({ email: user.email, password });
      expect(login.status).toBe(200);
      tokens.set(person, login.body.accessToken);
    }

    const director = await prisma.member.findUniqueOrThrow({ where: { id: fixture.members.directorA } });
    const tenantId = fixture.tenantA;
    const { liquidA, solidA } = fixture.products;
    sources = await sealedConsumptionCampaigns(prisma, {
      tenantId, sealedByUserId: director.userId, canonicalProductId: liquidA, baseUnit: "ML",
      firstYear: 2020, quantities: [987654321n, 0n, 5000n, 7000n], namePrefix: "Cierre sintético",
      policy: "F07-POL-02", coverage: { status: "IDENTIFIED", membersInPublishedFigures: 3 },
    });
    await prisma.collectiveSealEntry.updateMany({
      where: { sealId: sources[0]!.sealId }, data: { visibilityWithdrawnAt: new Date() },
    });
    missing = (await prisma.agriculturalCampaign.create({ data: {
      tenantId, name: "Cierre sin registro", startDate: new Date("2018-09-01"), status: "CERRADA", isActive: false,
    } })).id;
    const hidden = await prisma.agriculturalCampaign.create({ data: {
      tenantId, name: "Cierre oculto", startDate: new Date("2019-09-01"), status: "CERRADA", isActive: false,
    } });
    const seal = await prisma.collectiveSeal.create({ data: {
      tenantId, campaignId: hidden.id, sealedAt: new Date(), sealedByUserId: director.userId, sealedByRole: "DIRECTIVA",
      policy: "F07-POL-02", disclosureMode: "APPROVED", linkedMembers: 2, membersWithContribution: 0,
      suppressedCells: true, openDisputes: true, reviewRef: "a".repeat(64),
      entries: { create: [liquidA, solidA].map((canonicalProductId) => ({
        projectionType: "CONSUMPTION_TOTAL", canonicalProductId, baseUnit: "ML", status: "SUPPRESSED_REVISION",
      })) },
      consumptionCoverage: { create: { status: "IDENTIFIED", linkedMembers: 2, membersInPublishedFigures: 0 } },
    } });
    suppressed = { campaignId: hidden.id, sealId: seal.id };
    const season = await prisma.comparabilitySeason.create({ data: {
      tenantId, key: "INVIERNO", definition: "Temporada sintética", durationDays: 90,
      createdByUserId: director.userId, createdByRole: "DIRECTIVA",
    } });
    await prisma.campaignSeasonClassification.createMany({ data:
      [missing, hidden.id, ...sources.map((source) => source.campaignId), fixture.campaigns.openA]
        .map((campaignId) => ({
          tenantId, campaignId, version: 1, seasonId: season.id, classifiedByUserId: director.userId, classifiedByRole: "DIRECTIVA",
        })),
    });
  }, 180_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      if (originalEnv) process.env = originalEnv;
    }
  });

  async function withFlags(mode: string, flag: string, railway: string | undefined, check: () => Promise<void>) {
    const saved = { ...process.env };
    const previousMode = config.get("NODE_ENV");
    const previousFlag = config.get("ESTIMATION_EXPERIMENT");
    try {
      config.set("NODE_ENV", mode);
      config.set("ESTIMATION_EXPERIMENT", flag);
      if (railway) process.env["RAILWAY_ENVIRONMENT_ID"] = railway;
      else delete process.env["RAILWAY_ENVIRONMENT_ID"];
      await check();
    } finally {
      config.set("NODE_ENV", previousMode);
      config.set("ESTIMATION_EXPERIMENT", previousFlag);
      process.env = saved;
    }
  }

  it("boots with both endpoints disabled when the feature flag is absent", async () => {
    for (const path of paths()) {
      const reply = await http().get(path).set(auth("adminA")).expect(404);
      expect(reply.body.message).toBe("EXPERIMENT_DISABLED");
    }
  });

  it.each([
    ["test", "disabled", undefined, 404],
    ["production", "enabled", undefined, 404],
    ["development", "enabled", "synthetic-railway-id", 404],
    ["development", "enabled", undefined, 200],
    ["test", "enabled", undefined, 200],
  ])("gates both endpoints for %s/%s (Railway: %s)", async (mode, flag, railway, status) => {
    await withFlags(mode, flag, railway, async () => {
      for (const path of paths()) {
        const reply = await http().get(path).set(auth("adminA")).expect(status);
        if (status === 404) expect(reply.body.message).toBe("EXPERIMENT_DISABLED");
      }
    });
  });

  it("enforces live sessions and roles, derives the tenant from the session and validates campaign IDs", async () => {
    await withFlags("test", "enabled", undefined, async () => {
      for (const path of paths()) {
        await http().get(path).expect(401);
        await http().get(path).set(auth("farmerA")).expect(403);
        for (const role of ["adminA", "directorA"] as const) {
          await http().get(path).set(auth(role)).expect("Cache-Control", "private, no-store").expect(200);
        }
      }
      await http().get(inventory("invalid-uuid")).set(auth("directorA")).expect(400);
      for (const campaignId of [randomUUID(), fixture.campaigns.openB]) {
        const denied = await http().get(inventory(campaignId)).set(auth("adminA"))
          .query({ tenantId: fixture.tenantB }).set("X-Tenant-Id", fixture.tenantB).expect(404);
        expect(denied.body.message).toBe("TARGET_CAMPAIGN_NOT_FOUND");
      }
      const own = await http().get(inventory(fixture.campaigns.openA)).set(auth("adminA"))
        .query({ tenantId: fixture.tenantB }).expect(200);
      expect(own.body.target.id).toBe(fixture.campaigns.openA);
      expect(JSON.stringify(own.body)).not.toContain(fixture.products.liquidB);
    });
  });

  it("returns only authorized figures, preserves zero and labeled baselines, and does not write to PostgreSQL", async () => {
    const snapshot = () => Promise.all([
      prisma.consumptionSeries.findMany(), prisma.seriesPoint.findMany(), prisma.estimationJob.findMany(),
      prisma.estimationRun.findMany(), prisma.estimationResult.findMany(), prisma.jointPurchaseProposal.findMany(),
      prisma.jointPurchaseProposalEstimationLink.findMany(), prisma.jointPurchaseCall.findMany(),
      prisma.jointPurchaseParticipation.findMany(), prisma.purchase.findMany(), prisma.inventoryLot.findMany(),
      prisma.product.findMany({ orderBy: { id: "asc" } }), prisma.collectiveRelease.findMany({ orderBy: { id: "asc" } }),
    ]);
    const before = await snapshot();
    await withFlags("test", "enabled", undefined, async () => {
      expect(app.get(CollectiveConfig).policy).toBe("F07-POL-02");
      const result = await http().get(inventory(fixture.campaigns.openA)).set(auth("directorA")).expect(200);
      expect(result.body.products).toEqual(expect.arrayContaining([
        expect.objectContaining({ productRef: fixture.products.solidA, comparison: null, reason: "MIXED_UNITS" }),
        expect.objectContaining({ productRef: fixture.products.otherUnitA, comparison: null, reason: "PRODUCT_NOT_ESTIMABLE" }),
        expect.objectContaining({ productRef: fixture.products.liquidA, baseUnit: "ML", comparison: expect.objectContaining({
          reason: "TOO_FEW_LAG_WINDOWS", trainingExamples: 1, predictions: { forest: null, ses: expect.any(Number), naive: 7000 },
          sources: [
            expect.objectContaining({ ref: missing, status: "NO_RECORD", quantity: null }),
            expect.objectContaining({ ref: suppressed.campaignId, sealRef: suppressed.sealId, status: "HIDDEN", quantity: null, releaseRef: null, withdrawn: false }),
            expect.objectContaining({ ref: sources[0]!.campaignId, status: "HIDDEN", quantity: null, releaseRef: null, withdrawn: true }),
            expect.objectContaining({ ref: sources[1]!.campaignId, status: "VERIFIED_CONSUMPTION", quantity: "0", releaseRef: sources[1]!.releaseId }),
            expect.objectContaining({ ref: sources[2]!.campaignId, quantity: "5000" }),
            expect.objectContaining({ ref: sources[3]!.campaignId, quantity: "7000" }),
          ],
        }) }),
      ]));
      expect(result.text).not.toContain("987654321");
      expect(result.text).not.toContain(sources[0]!.releaseId);

      const historical = await http().get(inventory(sources[3]!.campaignId)).set(auth("adminA")).expect(200);
      expect(historical.body.products).toEqual(expect.arrayContaining([expect.objectContaining({
        productRef: fixture.products.liquidA, comparison: expect.objectContaining({
          status: "HISTORICAL_INVENTORY", reason: "NO_AS_OF_SNAPSHOT", predictions: { forest: null, ses: null, naive: null },
        }),
      })]));
      const synthetic = await http().get(`${ROOT}/synthetic`).set(auth("directorA")).expect(200);
      expect(synthetic.body.dataset).toBe("SYNTHETIC_HOLDOUT");
      const scenarios: { metrics: { method: string; n: number }[] }[] = synthetic.body.scenarios;
      expect(scenarios.map(({ metrics }) => metrics.map(({ method }) => method))).toEqual(Array.from({ length: 6 }, () => ["forest", "ses", "naive"]));
      expect(scenarios.reduce((sum, { metrics }) => sum + metrics[0]!.n, 0)).toBe(37);
    });
    expect(await snapshot()).toEqual(before);
  });

  it("withholds institutional inventory when the disclosure policy is pending", async () => {
    const policy = jest.replaceProperty(app.get(CollectiveConfig), "mode", "POLICY_PENDING");
    try {
      await withFlags("test", "enabled", undefined, async () => {
        const reply = await http().get(inventory(fixture.campaigns.openA)).set(auth("directorA")).expect(409);
        expect(reply.body.message).toBe("POLICY_PENDING");
        await http().get(`${ROOT}/synthetic`).set(auth("directorA")).expect(200);
      });
    } finally {
      policy.restore();
    }
  });
});
