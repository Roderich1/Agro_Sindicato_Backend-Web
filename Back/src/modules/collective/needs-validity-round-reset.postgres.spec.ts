import { INestApplication, Logger, ValidationPipe } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { getOptionsToken } from "@nestjs/throttler";
import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import { randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:net";
import cookieParser = require("cookie-parser");
// @ts-expect-error supertest has no declaration in the baseline test setup.
import request = require("supertest");
import { PrismaService } from "@/shared/infrastructure/persistence/prisma/prisma.service";
import { configureBackupsBodyGuard } from "@/modules/backups/api/rest/backups-body";
import { EstimationWorker } from "@/modules/estimation/application/estimation-worker";
import { configureJointPurchaseCallsBody } from "@/modules/joint-purchase-calls/api/rest/calls-body";
import { JointPurchaseAutoCloseWorker } from "@/modules/joint-purchase-calls/application/auto-close.worker";
import { Clock, JOINT_PURCHASE_CLOCK } from "@/modules/joint-purchase-calls/application/clock";
import { configureProductIdentificationBody } from "@/modules/product-identification/api/rest/identification-body";
import { configureSyncV1BodyParser } from "@/modules/sync-v1/api/rest/sync-v1-body";
import { SYNC_V1_CLOCK, SyncV1Clock } from "@/modules/sync-v1/domain/validity";
import {
  createIsolatedDatabase,
  createSession,
  Fixture,
  JWT_SECRET,
  seedFixture,
  TestSession,
  unusablePasswordHash,
} from "@/modules/sync-v1/test-support/sync-v1-test-app";
import { CollectiveConfig } from "./application/collective-config";
import { CollectiveSummaryRefreshWorker } from "./application/collective-summary-refresh.worker";

const postgresUrl =
  process.env["NEEDS_VALIDITY_PG_TEST_URL"] ?? process.env["F07_SEAL_PG_TEST_URL"];
const describePostgres = postgresUrl ? describe : describe.skip;

const PUSH = "/api/v1/sync/v1/push";
const NEED_ROUNDS = "/api/v1/sync/v1/need-rounds";
const CALLS = "/api/v1/joint-purchase-calls";
const ME_CALLS = "/api/v1/me/joint-purchase-calls";

class SharedTestClock implements Clock, SyncV1Clock {
  private currentMs = Date.parse("2026-10-15T14:00:00.000Z");

  now(): Date {
    return new Date(this.currentMs);
  }

  set(iso: string): void {
    this.currentMs = Date.parse(iso);
  }

  advanceMs(ms: number): void {
    this.currentMs += ms;
  }
}

interface Res {
  status: number;
  body: any;
  text: string;
}

describePostgres("Declared-need validity, round reset and estimation comparison on PostgreSQL", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwt: JwtService;
  let clock: SharedTestClock;
  let autoCloseWorker: JointPurchaseAutoCloseWorker;
  let estimationWorker: EstimationWorker;
  let collectiveConfig: CollectiveConfig;
  let f: Fixture;
  let director: TestSession;
  let directorUserId: string;
  let director2: TestSession;
  let director2UserId: string;
  let farmers: TestSession[];
  const heads = new Map<string, string>();

  beforeAll(async () => {
    const databaseUrl = await createIsolatedDatabase(postgresUrl!, "needs_validity");
    process.env["DATABASE_URL"] = databaseUrl;
    process.env["NODE_ENV"] = "test";
    process.env["JWT_SECRET"] = JWT_SECRET;
    process.env["JWT_REFRESH_SECRET"] = randomBytes(32).toString("hex");
    process.env["SYNC_V1_FINGERPRINT_KEY"] = randomBytes(32).toString("base64");
    process.env["SYNC_V1_FINGERPRINT_KEY_VERSION"] = "1";
    process.env["JOINT_PURCHASE_CLOSE_INTERVAL_MS"] = "disabled";
    process.env["ESTIMATION_WORKER"] = "disabled";
    process.env["COLLECTIVE_SEALING"] = "enabled";
    process.env["COLLECTIVE_DISCLOSURE_MODE"] = "provisional-synthetic";

    clock = new SharedTestClock();
    const { AppModule } = await import("@/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getOptionsToken())
      .useValue({ throttlers: [{ ttl: 60000, limit: 20 }], skipIf: () => true })
      .overrideProvider(JOINT_PURCHASE_CLOCK)
      .useValue(clock)
      .overrideProvider(SYNC_V1_CLOCK)
      .useValue(clock)
      .compile();

    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix("api/v1");
    app.use(cookieParser());
    configureSyncV1BodyParser(app);
    configureBackupsBodyGuard(app);
    configureProductIdentificationBody(app);
    configureJointPurchaseCallsBody(app);
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    const server = app.getHttpServer() as Server;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

    prisma = app.get(PrismaService);
    jwt = new JwtService();
    autoCloseWorker = app.get(JointPurchaseAutoCloseWorker);
    estimationWorker = app.get(EstimationWorker);
    collectiveConfig = app.get(CollectiveConfig);
    (collectiveConfig as unknown as { mode: string; policy: string }).mode = "PROVISIONAL_SYNTHETIC";
    (collectiveConfig as unknown as { mode: string; policy: string }).policy = "F07-POL-01";

    f = await seedFixture(prisma);
    director = await createSession(prisma, jwt, f.members.directorA);
    directorUserId = (await prisma.member.findUniqueOrThrow({ where: { id: f.members.directorA } })).userId;

    const createPerson = async (role: "AGRICULTOR" | "DIRECTIVA", label: string) => {
      const userId = randomUUID();
      const memberId = randomUUID();
      await prisma.user.create({
        data: {
          id: userId,
          tenantId: f.tenantA,
          name: `Sintético ${label}`,
          email: `${label}-${userId}@example.test`,
          passwordHash: unusablePasswordHash(),
          role,
          members: { create: { id: memberId, tenantId: f.tenantA, role } },
        },
      });
      return { userId, memberId, session: await createSession(prisma, jwt, memberId) };
    };

    const d2 = await createPerson("DIRECTIVA", "dir2");
    director2 = d2.session;
    director2UserId = d2.userId;

    const f3 = await createPerson("AGRICULTOR", "f3");
    const f4 = await createPerson("AGRICULTOR", "f4");
    const f5 = await createPerson("AGRICULTOR", "f5");
    farmers = [
      await createSession(prisma, jwt, f.members.farmerA),
      await createSession(prisma, jwt, f.members.farmerA2),
      f3.session,
      f4.session,
      f5.session,
    ];
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
  }, 240000);

  afterAll(async () => {
    jest.restoreAllMocks();
    delete process.env["COLLECTIVE_DISCLOSURE_MODE"];
    delete process.env["COLLECTIVE_SEALING"];
    delete process.env["ESTIMATION_WORKER"];
    delete process.env["JOINT_PURCHASE_CLOSE_INTERVAL_MS"];
    await app?.close();
  });

  const http = () => request(app.getHttpServer());
  const auth = (session: TestSession) => ({ Authorization: `Bearer ${session.token}` });

  async function push(
    session: TestSession,
    opts: {
      campaignId: string;
      productId: string;
      type: "DECLARED_NEED" | "CONSUMPTION_TOTAL";
      unit: "ML" | "G";
      quantity?: string;
      action?: "PUBLISH" | "SUPERSEDE" | "CANCEL";
      pred?: string | null;
      reconciliationReference?: string | null;
      validUntil?: string;
      roundVersion?: number;
      operationId?: string;
    },
  ): Promise<{ res: Res; operationId: string }> {
    const key = `${session.memberId}|${opts.campaignId}|${opts.type}|${opts.productId}`;
    const operationId = opts.operationId ?? randomUUID();
    const action = opts.action ?? (heads.has(key) ? "SUPERSEDE" : "PUBLISH");
    const pred = opts.pred === undefined ? heads.get(key) ?? null : opts.pred;
    const payload: Record<string, unknown> = {
      campaign_ref: opts.campaignId,
      product_ref: opts.productId,
      base_unit: opts.unit,
      ...(action === "CANCEL" ? {} : { quantity_base: opts.quantity }),
      ...(opts.validUntil !== undefined ? { valid_until: opts.validUntil } : {}),
      ...(opts.roundVersion !== undefined ? { round_version: opts.roundVersion } : {}),
    };
    const res: Res = await http()
      .post(PUSH)
      .set(auth(session))
      .send({
        contractVersion: 1,
        operationId,
        projectionType: opts.type,
        action,
        causal: {
          predecessorOperationId: pred,
          reconciliationReference: opts.reconciliationReference ?? null,
        },
        payload,
      });
    if (res.status === 200 && res.body.outcome === "APPLIED") {
      if (action === "CANCEL") heads.delete(key);
      else heads.set(key, operationId);
    }
    return { res, operationId };
  }

  async function createAndOpenCall(campaignId: string, productIds: string[], deadlineMsFromClock: number): Promise<string> {
    const draft: Res = await http()
      .post(CALLS)
      .set(auth(director))
      .send({
        campaign_id: campaignId,
        name: `Convocatoria ${randomUUID().slice(0, 6)}`,
        deadline_at: new Date(clock.now().getTime() + deadlineMsFromClock).toISOString(),
        responsible_user_id: director2UserId,
        products: productIds.map((product_ref) => ({ product_ref })),
      });
    expect(draft.status).toBe(201);
    const callId = draft.body.call_id as string;
    const opened: Res = await http().post(`${CALLS}/${callId}/open`).set(auth(director2)).send({ confirmed: true });
    expect(opened.status).toBe(200);
    return callId;
  }

  async function participate(session: TestSession, callId: string, lines: [string, string][], sequence = 1) {
    const res: Res = await http()
      .put(`${ME_CALLS}/${callId}/participation`)
      .set(auth(session))
      .set("X-Joint-Purchase-Contract", "4")
      .send({
        operation_id: randomUUID(),
        sequence,
        consent: { version: "CONV-4", accepted_at: clock.now().toISOString() },
        lines: lines.map(([product_ref, quantity_base]) => ({ product_ref, quantity_base })),
      });
    expect(res.status).toBe(200);
  }

  async function summaryOf(campaignId: string): Promise<Res> {
    return http().get(`/api/v1/collective/campaigns/${campaignId}/summary`).set(auth(director));
  }

  async function reviewAndSeal(campaignId: string): Promise<void> {
    const closeRes: Res = await http().post(`/api/v1/campaigns/${campaignId}/close`).set(auth(director)).send({});
    expect(closeRes.status).toBe(200);
    const state: Res = await http().get(`/api/v1/collective/campaigns/${campaignId}/seal`).set(auth(director));
    expect(state.status).toBe(200);
    if (state.body.state !== "SEALED") {
      expect(state.body.can_seal).toBe(true);
      const sealed: Res = await http()
        .post(`/api/v1/collective/campaigns/${campaignId}/seal`)
        .set(auth(director))
        .send({ confirmed: true, review_ref: state.body.review.review_ref });
      expect(sealed.status).toBe(200);
    }
  }

  it("refreshes published figures without writes from automatic reads", async () => {
    clock.set("2026-10-15T14:00:00.000Z");
    const campaignId = randomUUID();
    await prisma.agriculturalCampaign.create({
      data: { id: campaignId, tenantId: f.tenantA, name: "Resumen automático",
        status: "ABIERTA", isActive: true, startDate: new Date("2026-09-01T00:00:00Z") },
    });
    const productId = f.products.solidA;
    for (const farmer of farmers.slice(0, 3)) {
      expect((await push(farmer, {
        campaignId, productId, type: "DECLARED_NEED", unit: "G",
        quantity: "5000", validUntil: "2026-10-16", roundVersion: 1,
      })).res.body.outcome).toBe("APPLIED");
    }

    const path = `/api/v1/collective/campaigns/${campaignId}/summary/published`;
    const read = () => http().get(path).set(auth(director));
    const stored = () => prisma.collectiveRelease.findMany({
      where: { campaignId },
      select: { id: true, withdrawnAt: true },
    });
    expect((await http().get(path).set(auth(farmers[0]!))).status).toBe(403);
    expect((await http().get(`/api/v1/collective/campaigns/${f.campaigns.openB}/summary/published`).set(auth(director))).status).toBe(404);

    const pending: Res = await read();
    expect(pending.status).toBe(200);
    expect(pending.body.cells).toEqual([expect.objectContaining({ total_base: null, contributors: null })]);
    expect(pending.body.coverage.members_with_contribution).toBe(0);
    expect(await stored()).toEqual([]);

    const worker = app.get(CollectiveSummaryRefreshWorker);
    await worker.runOnce();
    const published = await stored();
    expect(published).toHaveLength(1);
    const current: Res = await read();
    expect(current.body.cells).toEqual([expect.objectContaining({ status: "DISCLOSED", total_base: "15000", contributors: 3 })]);
    await worker.runOnce();
    expect(await stored()).toEqual(published);

    clock.set("2026-10-17T09:00:00.000Z");
    const expired: Res = await read();
    expect(expired.body.cells).toEqual([]);
    expect(await stored()).toEqual(published);

    clock.set("2026-10-16T14:00:00.000Z");
    expect((await push(farmers[0]!, { campaignId, productId, type: "DECLARED_NEED", unit: "G", action: "CANCEL" })).res.body.outcome).toBe("APPLIED");
    expect((await read()).body.cells).toEqual([expect.objectContaining({ total_base: null, contributors: null })]);
    expect(await stored()).toEqual(published);
    await worker.runOnce();
    expect((await stored())[0]?.withdrawnAt).not.toBeNull();

    const call = await createAndOpenCall(campaignId, [productId], 86_400_000);
    expect((await http().post(`${CALLS}/${call}/close`).set(auth(director2)).send({ confirmed: true })).status).toBe(200);
    expect((await read()).body.cells).toEqual([]);
    const round = await prisma.declaredNeedRound.findFirstOrThrow({ where: { campaignId } });
    expect(round.roundVersion).toBe(2);
  });

  it("handles validity expiration by server clock, renewal (no double-count), withdrawal and legacy compatibility", async () => {
    clock.set("2026-10-15T14:00:00.000Z"); // 2026-10-15 10:00 UTC-4
    const campaignId = randomUUID();
    await prisma.agriculturalCampaign.create({
      data: {
        id: campaignId,
        tenantId: f.tenantA,
        name: "Campaña Vigencia",
        status: "ABIERTA",
        isActive: true,
        startDate: new Date("2026-09-01T00:00:00.000Z"),
      },
    });
    const productA = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Sulfato vig", unit: "kg" } })).id;
    const productLegacy = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Coadyuvante legacy", unit: "L" } })).id;

    // Past valid_until is rejected by server clock.
    const past = await push(farmers[0]!, {
      campaignId,
      productId: productA,
      type: "DECLARED_NEED",
      unit: "G",
      quantity: "10000",
      validUntil: "2026-10-14",
      roundVersion: 1,
    });
    expect(past.res.status).toBe(200);
    expect(past.res.body.outcome).toBe("REJECTED");
    expect(past.res.body.code).toBe("VALID_UNTIL_INVALID");

    // 3 farmers declare productA valid until 2026-10-20; farmer[1] also pushes legacy (no valid_until/round_version).
    for (const [idx, qty] of ["10000", "20000", "30000"].entries()) {
      const r = await push(farmers[idx]!, {
        campaignId,
        productId: productA,
        type: "DECLARED_NEED",
        unit: "G",
        quantity: qty,
        validUntil: "2026-10-20",
        roundVersion: 1,
      });
      expect(r.res.status).toBe(200);
      expect(r.res.body.outcome).toBe("APPLIED");
    }

    // Legacy pushes from 3 farmers (no valid_until / round_version -> expiresAt = null, roundVersion = 1).
    for (const [idx, qty] of ["5000", "5000", "5000"].entries()) {
      const r = await push(farmers[idx]!, {
        campaignId,
        productId: productLegacy,
        type: "DECLARED_NEED",
        unit: "ML",
        quantity: qty,
      });
      expect(r.res.body.outcome).toBe("APPLIED");
    }
    const legacyRows = await prisma.syncV1Contribution.findMany({
      where: { tenantId: f.tenantA, campaignId, productId: productLegacy, projectionType: "DECLARED_NEED" },
    });
    expect(legacyRows).toHaveLength(3);
    for (const row of legacyRows) {
      expect(row.validUntilDay).toBeNull();
      expect(row.expiresAt).toBeNull();
      expect(row.roundVersion).toBe(1);
    }

    let sum = await summaryOf(campaignId);
    expect(sum.status).toBe(200);
    expect(sum.body.cells).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ product_ref: productA, projection_type: "DECLARED_NEED", total_base: "60000", status: "DISCLOSED" }),
        expect.objectContaining({ product_ref: productLegacy, projection_type: "DECLARED_NEED", total_base: "15000", status: "DISCLOSED" }),
      ]),
    );

    // Advance past 2026-10-20T23:59:59.999-04:00 (2026-10-21T04:00:00Z).
    // productA expired -> disappears from Resumen; legacy stays active.
    clock.set("2026-10-21T04:05:00.000Z");
    sum = await summaryOf(campaignId);
    expect(sum.body.cells.some((c: any) => c.product_ref === productA && c.projection_type === "DECLARED_NEED")).toBe(false);
    expect(sum.body.cells).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ product_ref: productLegacy, projection_type: "DECLARED_NEED", total_base: "15000" }),
      ]),
    );

    // Renew validity for farmers 0, 1, 2 (SUPERSEDE -> 2026-11-10) -> reappears cleanly without duplicating versions.
    for (const [idx, qty] of ["10000", "20000", "30000"].entries()) {
      const r = await push(farmers[idx]!, {
        campaignId,
        productId: productA,
        type: "DECLARED_NEED",
        unit: "G",
        quantity: qty,
        validUntil: "2026-11-10",
        roundVersion: 1,
      });
      expect(r.res.body.outcome).toBe("APPLIED");
    }
    const f0Versions = await prisma.declaredNeedVersion.findMany({
      where: { tenantId: f.tenantA, campaignId, productId: productA, memberId: farmers[0]!.memberId },
      orderBy: { versionNumber: "asc" },
    });
    expect(f0Versions.map((v) => v.eventKind)).toEqual(["PUBLISHED", "RENEWED"]);

    sum = await summaryOf(campaignId);
    expect(sum.body.cells).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ product_ref: productA, projection_type: "DECLARED_NEED", total_base: "60000" }),
      ]),
    );

    // Farmer 2 withdraws (CANCEL) -> leaves active set, versions preserved, remaining 2 farmers fall under k=3 -> SUPPRESSED_UNDER_THRESHOLD.
    const cancelRes = await push(farmers[2]!, {
      campaignId,
      productId: productA,
      type: "DECLARED_NEED",
      unit: "G",
      action: "CANCEL",
    });
    expect(cancelRes.res.body.outcome).toBe("APPLIED");
    const f2Versions = await prisma.declaredNeedVersion.findMany({
      where: { tenantId: f.tenantA, campaignId, productId: productA, memberId: farmers[2]!.memberId },
      orderBy: { versionNumber: "asc" },
    });
    expect(f2Versions.map((v) => v.eventKind)).toEqual(["PUBLISHED", "RENEWED", "CANCELLED"]);

    // Close & seal campaign -> snapshot preserves only the 2 non-withdrawn current contributions = 30000 g (no double-counting renewal).
    await reviewAndSeal(campaignId);
    const trendsRes: Res = await http()
      .get("/api/v1/collective/trends?projection_type=DECLARED_NEED")
      .set(auth(director));
    expect(trendsRes.status).toBe(200);
    const campTrend = trendsRes.body.campaigns.find((c: any) => c.campaign_ref === campaignId);
    expect(campTrend).toBeDefined();
    // F07-POL-01 k=3 suppresses 2 contributors for productA, discloses 3 contributors for productLegacy.
    expect(campTrend.need_rounds).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ product_ref: productA, round_version: 1, status: "SUPPRESSED_UNDER_THRESHOLD", total_base: null }),
        expect.objectContaining({ product_ref: productLegacy, round_version: 1, status: "DISCLOSED", total_base: "15000" }),
      ]),
    );
    const closedRoundRow = await prisma.declaredNeedRoundSnapshot.findFirstOrThrow({
      where: { tenantId: f.tenantA, campaignId, canonicalProductId: productA, roundVersion: 1 },
    });
    expect(closedRoundRow.contributorCount).toBe(2);
    expect(closedRoundRow.totalBase).toBeNull(); // withheld under F07-POL-01 k=3
  });

  it("resets active needs atomically on manual/auto close (68kg->40kg->0->12kg->0), expands aliases, preserves on cancel, and blocks stale offline round pushes", async () => {
    clock.set("2026-10-15T14:00:00.000Z");
    const campaignId = randomUUID();
    await prisma.agriculturalCampaign.create({
      data: {
        id: campaignId,
        tenantId: f.tenantA,
        name: "Campaña Rondas 68kg",
        status: "ABIERTA",
        isActive: true,
        startDate: new Date("2026-09-01T00:00:00.000Z"),
      },
    });
    const canonicalProduct = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Abamectina canónica", unit: "kg" } })).id;
    const aliasProduct = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Abamectina alias", unit: "kg" } })).id;
    await prisma.productCanonicalAssociation.create({
      data: {
        tenantId: f.tenantA,
        productId: aliasProduct,
        canonicalProductId: canonicalProduct,
        actorUserId: directorUserId,
        reason: "Asociación sintética de prueba",
      },
    });

    // 3 farmers declare 68 kg total (20 + 28 directly + 20 via active alias = 68000 g).
    expect((await push(farmers[0]!, { campaignId, productId: canonicalProduct, type: "DECLARED_NEED", unit: "G", quantity: "20000", validUntil: "2026-11-30", roundVersion: 1 })).res.body.outcome).toBe("APPLIED");
    expect((await push(farmers[1]!, { campaignId, productId: canonicalProduct, type: "DECLARED_NEED", unit: "G", quantity: "28000", validUntil: "2026-11-30", roundVersion: 1 })).res.body.outcome).toBe("APPLIED");
    expect((await push(farmers[2]!, { campaignId, productId: aliasProduct, type: "DECLARED_NEED", unit: "G", quantity: "20000", validUntil: "2026-11-30", roundVersion: 1 })).res.body.outcome).toBe("APPLIED");

    let sum = await summaryOf(campaignId);
    expect(sum.body.cells).toEqual([
      expect.objectContaining({ product_ref: canonicalProduct, projection_type: "DECLARED_NEED", total_base: "68000", status: "DISCLOSED" }),
    ]);

    // Cancelled call does NOT reset declared needs.
    const cancelledCallId = await createAndOpenCall(campaignId, [canonicalProduct], 3 * 24 * 3600 * 1000);
    const cancelRes: Res = await http()
      .post(`${CALLS}/${cancelledCallId}/cancel`)
      .set(auth(director2))
      .send({ confirmed: true, reason: "Prueba de cancelación" });
    expect(cancelRes.status).toBe(200);
    sum = await summaryOf(campaignId);
    expect(sum.body.cells).toEqual([
      expect.objectContaining({ product_ref: canonicalProduct, total_base: "68000" }),
    ]);

    // Open call 1 -> 3 farmers request 40 kg total (15 + 15 + 10 = 40000 g).
    const call1 = await createAndOpenCall(campaignId, [canonicalProduct], 5 * 24 * 3600 * 1000);
    await participate(farmers[0]!, call1, [[canonicalProduct, "15000"]]);
    await participate(farmers[1]!, call1, [[canonicalProduct, "15000"]]);
    await participate(farmers[2]!, call1, [[canonicalProduct, "10000"]]);

    // Manual close -> atomically archives round 1 (including alias contribution), bumps round to 2.
    const close1: Res = await http().post(`${CALLS}/${call1}/close`).set(auth(director2)).send({ confirmed: true });
    expect(close1.status).toBe(200);
    // Retrying manual close is idempotent (does not bump round to 3 or create duplicate snapshot).
    const close1Retry: Res = await http().post(`${CALLS}/${call1}/close`).set(auth(director2)).send({ confirmed: true });
    expect(close1Retry.status).toBe(200);

    const archivedAfterClose1 = await prisma.syncV1Contribution.findMany({
      where: { tenantId: f.tenantA, campaignId, projectionType: "DECLARED_NEED" },
    });
    expect(archivedAfterClose1).toHaveLength(3);
    expect(archivedAfterClose1.every((c) => c.status === "ARCHIVED" && c.archivedByCallId === call1)).toBe(true);

    const roundRow1 = await prisma.declaredNeedRound.findUniqueOrThrow({
      where: { tenantId_campaignId_canonicalProductId_baseUnit: { tenantId: f.tenantA, campaignId, canonicalProductId: canonicalProduct, baseUnit: "G" } },
    });
    expect(roundRow1.roundVersion).toBe(2);
    expect(roundRow1.lastResetCallId).toBe(call1);

    // Product disappears from Resumen because active need is reset to 0 without new declarations.
    sum = await summaryOf(campaignId);
    expect(sum.body.cells).toEqual([]);

    // History keeps 68000 in need_rounds separately from 40000 in call_requests.
    let trendsRes: Res = await http().get("/api/v1/collective/trends?projection_type=DECLARED_NEED").set(auth(director));
    expect(trendsRes.status).toBe(200);
    let campTrend = trendsRes.body.campaigns.find((c: any) => c.campaign_ref === campaignId);
    expect(campTrend.need_rounds).toEqual([
      expect.objectContaining({ product_ref: canonicalProduct, round_version: 1, total_base: "68000", closed_call_ref: call1 }),
    ]);
    expect(campTrend.call_requests).toEqual([
      expect.objectContaining({
        call_ref: call1,
        lines: [expect.objectContaining({ product_ref: canonicalProduct, requested_total_base: "40000", visibility: "VISIBLE" })],
      }),
    ]);

    // Reappearance: 3 farmers declare 12 kg total (4 + 4 + 4 = 12000 g) in round 2 -> reappears in Resumen with 12000.
    // Note: since prior round-1 ops were archived, farmer re-publishes on round 2 (no prior active op -> PUBLISH or SUPERSEDE allowed? Let's use GET /need-rounds and PUBLISH with null pred + fresh validUntil).
    const needRoundsRes: Res = await http().get(NEED_ROUNDS).set(auth(farmers[0]!));
    expect(needRoundsRes.status).toBe(200);
    const canonicalRoundEntry = needRoundsRes.body.rounds.find(
      (r: any) => r.campaign_ref === campaignId && r.product_ref === canonicalProduct,
    );
    expect(canonicalRoundEntry).toMatchObject({ round_version: 2 });

    // Stale offline push (round_version: 1) -> CONFLICT ROUND_STALE with reconciliationReference, leaves round 2 untouched.
    const stalePush = await push(farmers[0]!, {
      campaignId,
      productId: canonicalProduct,
      type: "DECLARED_NEED",
      unit: "G",
      quantity: "99000",
      action: "SUPERSEDE",
      pred: heads.get(`${farmers[0]!.memberId}|${campaignId}|DECLARED_NEED|${canonicalProduct}`) ?? null,
      validUntil: "2026-11-30",
      roundVersion: 1,
    });
    expect(stalePush.res.status).toBe(200);
    expect(stalePush.res.body.outcome).toBe("CONFLICT");
    expect(stalePush.res.body.code).toBe("ROUND_STALE");
    const disputeRef = stalePush.res.body.reconciliationReference as string;
    expect(typeof disputeRef).toBe("string");

    // Farmer 0 confirms & republishes on round 2 using reconciliationReference (4 kg), farmers 1 & 2 declare 4 kg each = 12 kg total.
    expect((await push(farmers[0]!, {
      campaignId, productId: canonicalProduct, type: "DECLARED_NEED", unit: "G",
      quantity: "4000", action: "PUBLISH", pred: null,
      validUntil: "2026-11-30", roundVersion: 2,
    })).res.body.outcome).toBe("APPLIED");
    expect((await push(farmers[1]!, {
      campaignId, productId: canonicalProduct, type: "DECLARED_NEED", unit: "G",
      quantity: "4000", action: "PUBLISH", pred: null, validUntil: "2026-11-30", roundVersion: 2,
    })).res.body.outcome).toBe("APPLIED");
    expect((await push(farmers[2]!, {
      campaignId, productId: canonicalProduct, type: "DECLARED_NEED", unit: "G",
      quantity: "4000", action: "PUBLISH", pred: null, validUntil: "2026-11-30", roundVersion: 2,
    })).res.body.outcome).toBe("APPLIED");

    sum = await summaryOf(campaignId);
    expect(sum.body.cells).toEqual([
      expect.objectContaining({ product_ref: canonicalProduct, total_base: "12000", status: "DISCLOSED" }),
    ]);

    // Second close on same product with 0 kg requested via AUTOMATIC deadline worker close -> archives round 2, round becomes 3.
    const call2 = await createAndOpenCall(campaignId, [canonicalProduct], 24 * 3600 * 1000);
    clock.advanceMs(25 * 3600 * 1000);
    const autoClosed = await autoCloseWorker.runOnce();
    expect(autoClosed).toContain(call2);

    sum = await summaryOf(campaignId);
    expect(sum.body.cells).toEqual([]);

    trendsRes = await http().get("/api/v1/collective/trends?projection_type=DECLARED_NEED").set(auth(director));
    campTrend = trendsRes.body.campaigns.find((c: any) => c.campaign_ref === campaignId);
    expect(campTrend.need_rounds).toEqual([
      expect.objectContaining({ product_ref: canonicalProduct, round_version: 1, total_base: "68000", closed_call_ref: call1 }),
      expect.objectContaining({ product_ref: canonicalProduct, round_version: 2, total_base: "12000", closed_call_ref: call2 }),
    ]);
    expect(campTrend.call_requests).toEqual([
      expect.objectContaining({ call_ref: call1, lines: [expect.objectContaining({ requested_total_base: "40000" })] }),
      expect.objectContaining({ call_ref: call2, lines: [expect.objectContaining({ requested_total_base: "0" })] }),
    ]);

    await reviewAndSeal(campaignId);
    trendsRes = await http().get("/api/v1/collective/trends?projection_type=DECLARED_NEED").set(auth(director));
    campTrend = trendsRes.body.campaigns.find((c: any) => c.campaign_ref === campaignId);
    expect(campTrend.need_totals).toEqual([
      expect.objectContaining({ product_ref: canonicalProduct, status: "DISCLOSED", total_base: "80000" }),
    ]);
  });

  it.each(["legacy_no_version", "stale_after_current"] as const)("keeps the new round intact: %s", async (caseName) => {
    clock.set("2026-10-15T14:00:00.000Z");
    const campaignId = randomUUID();
    await prisma.agriculturalCampaign.create({
      data: {
        id: campaignId, tenantId: f.tenantA, name: caseName,
        status: "ABIERTA", isActive: true, startDate: new Date("2026-09-01T00:00:00.000Z"),
      },
    });
    const { id: productId } = await prisma.product.create({
      data: { tenantId: f.tenantA, name: `Synthetic ${caseName}`, unit: "kg" },
    });
    const call = await createAndOpenCall(campaignId, [productId], 5 * 24 * 3600 * 1000);
    const close = await http().post(`${CALLS}/${call}/close`).set(auth(director2)).send({ confirmed: true });
    expect(close.status).toBe(200);
    const opts = { campaignId, productId, type: "DECLARED_NEED" as const, unit: "G" as const,
      action: "PUBLISH" as const, pred: null };
    if (caseName === "legacy_no_version") {
      const oldClient = await push(farmers[0]!, { ...opts, quantity: "68000" });
      expect(oldClient.res.body).toMatchObject({ outcome: "REJECTED", code: "INVALID_TRANSITION" });
      return;
    }
    const fresh = await push(farmers[0]!, { ...opts, quantity: "12000", roundVersion: 2, validUntil: "2026-11-30" });
    expect(fresh.res.body.outcome).toBe("APPLIED");
    const oldClient = await push(farmers[0]!, { ...opts, quantity: "68000", roundVersion: 1, validUntil: "2026-11-30" });
    expect(oldClient.res.body).toMatchObject({ outcome: "CONFLICT", code: "ROUND_STALE" });
    expect(await prisma.syncV1Contribution.findFirstOrThrow({
      where: { campaignId, productId, memberId: farmers[0]!.memberId },
      select: { status: true, quantityBase: true },
    })).toEqual({ status: "ACTIVE", quantityBase: 12000n });
  });

  it("serializes closure and a concurrent first declaration", async () => {
    clock.set("2026-10-15T14:00:00.000Z");
    const campaignId = randomUUID();
    await prisma.agriculturalCampaign.create({
      data: {
        id: campaignId, tenantId: f.tenantA, name: "Synthetic concurrent close",
        status: "ABIERTA", isActive: true, startDate: new Date("2026-09-01T00:00:00.000Z"),
      },
    });
    const { id: productId } = await prisma.product.create({
      data: { tenantId: f.tenantA, name: "Synthetic concurrent product", unit: "kg" },
    });
    const opts = { campaignId, productId, type: "DECLARED_NEED" as const, unit: "G" as const,
      action: "PUBLISH" as const, pred: null, roundVersion: 1, validUntil: "2026-11-30" };
    expect((await push(farmers[0]!, { ...opts, quantity: "10000" })).res.body.outcome).toBe("APPLIED");
    const call = await createAndOpenCall(campaignId, [productId], 5 * 24 * 3600 * 1000);
    const existing = await prisma.syncV1Contribution.findFirstOrThrow({ where: { campaignId, productId } });
    let closing: PromiseLike<Res> | undefined;
    let publication: ReturnType<typeof push> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "SyncV1Contribution" WHERE "id" = ${existing.id}::uuid FOR UPDATE`;
      closing = http().post(`${CALLS}/${call}/close`).set(auth(director2)).send({ confirmed: true }).then((r: Res) => r);
      const until = Date.now() + 5000;
      let waiting = false;
      while (!waiting && Date.now() < until) {
        await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
        const [row] = await tx.$queryRaw<{ waiting: boolean }[]>`
          SELECT EXISTS (SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database()
              AND wait_event_type = 'Lock'
              AND query LIKE '%FROM "SyncV1Contribution"%'
              AND query LIKE '%FOR UPDATE%') AS waiting`;
        waiting = row?.waiting ?? false;
        if (!waiting) await new Promise((resolve) => setTimeout(resolve, 30));
      }
      expect(waiting).toBe(true);
      publication = push(farmers[1]!, { ...opts, quantity: "12000" });
      // Allow a competing writer to reach the advisory lock while the close holds it.
      await Promise.race([publication, new Promise((resolve) => setTimeout(resolve, 500))]);
    }, { timeout: 12000 });
    expect((await closing)?.status).toBe(200);
    const concurrent = await publication!;
    const late = await prisma.syncV1Contribution.findFirst({
      where: { campaignId, productId, memberId: farmers[1]!.memberId },
      select: { status: true, roundVersion: true, quantityBase: true },
    });
    if (concurrent.res.body.outcome === "APPLIED") {
      expect(late).toEqual({ status: "ARCHIVED", roundVersion: 2, quantityBase: null });
    } else {
      expect(concurrent.res.body.code).toBe("ROUND_STALE");
    }
  }, 20000);

  it("hides historical totals after the withdrawal of an expired declaration", async () => {
    clock.set("2026-10-15T14:00:00.000Z");
    const campaignId = randomUUID();
    await prisma.agriculturalCampaign.create({
      data: {
        id: campaignId, tenantId: f.tenantA, name: "Synthetic withdrawal",
        status: "ABIERTA", isActive: true, startDate: new Date("2026-09-01T00:00:00.000Z"),
      },
    });
    const { id: productId } = await prisma.product.create({
      data: { tenantId: f.tenantA, name: "Synthetic sealed product", unit: "kg" },
    });
    for (const [index, quantity] of ["20000", "23000", "25000"].entries()) {
      const r = await push(farmers[index]!, { campaignId, productId, type: "DECLARED_NEED",
        unit: "G", quantity, roundVersion: 1, validUntil: "2026-10-15" });
      expect(r.res.body.outcome).toBe("APPLIED");
    }
    const getRound = async () => {
      const trends: Res = await http().get("/api/v1/collective/trends?projection_type=DECLARED_NEED").set(auth(director));
      expect(trends.status).toBe(200);
      const campaign = trends.body.campaigns.find((c: any) => c.campaign_ref === campaignId);
      return {
        round: campaign.need_rounds.find((row: any) => row.product_ref === productId),
        total: campaign.need_totals.find((row: any) => row.product_ref === productId),
      };
    };
    clock.set("2026-10-16T04:05:00.000Z");
    await reviewAndSeal(campaignId);
    expect(await getRound()).toMatchObject({
      round: { status: "DISCLOSED", total_base: "68000" },
      total: { status: "DISCLOSED", total_base: "68000" },
    });
    const removed = await push(farmers[1]!, { campaignId, productId, type: "DECLARED_NEED", unit: "G", action: "CANCEL" });
    expect(removed.res.body.outcome).toBe("APPLIED");
    expect(await getRound()).toMatchObject({
      round: { status: "WITHDRAWN_AFTER_SEAL", total_base: null },
      total: { status: "RESTRICTED", total_base: null },
    });
  });

  it("returns consumption_comparison states IN_PROGRESS (75 de 100 kg), CLOSED BELOW/MET/EXCEEDED, RESTRICTED, PENDING, ESTIMATE_ZERO and NOT_COMPARABLE for institutional users only", async () => {
    clock.set("2026-10-15T14:00:00.000Z");
    const prodBelow = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Est Producto Bajo", unit: "kg" } })).id;
    const prodMet = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Est Producto Alcanzado", unit: "kg" } })).id;
    const prodExceeded = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Est Producto Superado", unit: "kg" } })).id;
    const prodZero = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Est Producto Cero", unit: "kg" } })).id;
    const prodRestricted = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Est Producto Restringido", unit: "kg" } })).id;
    const prodNoData = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Est Producto Insuficiente", unit: "kg" } })).id;
    const prodPending = (await prisma.product.create({ data: { tenantId: f.tenantA, name: "Est Producto Pendiente", unit: "kg" } })).id;

    const seasonId = (
      await prisma.comparabilitySeason.create({
        data: {
          tenantId: f.tenantA,
          key: `EST_CMP_${randomUUID().slice(0, 6)}`,
          definition: "Temporada comparación",
          durationDays: 180,
          createdByUserId: directorUserId,
          createdByRole: "DIRECTIVA",
        },
      })
    ).id;

    const classifyCampaign = async (cid: string) => {
      await prisma.campaignSeasonClassification.create({
        data: {
          tenantId: f.tenantA,
          campaignId: cid,
          version: 1,
          seasonId,
          classifiedByUserId: directorUserId,
          classifiedByRole: "DIRECTIVA",
        },
      });
    };

    // Build 3 sealed historical campaigns where prodBelow/Met/Exceeded/Restricted/Pending = 100kg, prodZero = 0kg (exact SES estimate).
    for (const [idx, year] of [2021, 2022, 2023].entries()) {
      const cid = randomUUID();
      await prisma.agriculturalCampaign.create({
        data: {
          id: cid,
          tenantId: f.tenantA,
          name: `Hist Est ${idx}`,
          status: "ABIERTA",
          isActive: true,
          startDate: new Date(`${year}-09-01T00:00:00.000Z`),
        },
      });
      await classifyCampaign(cid);
      for (const pid of [prodBelow, prodMet, prodExceeded, prodRestricted, prodPending]) {
        for (const [fi, q] of ["40000", "30000", "30000"].entries()) {
          expect((await push(farmers[fi]!, { campaignId: cid, productId: pid, type: "CONSUMPTION_TOTAL", unit: "G", quantity: q })).res.body.outcome).toBe("APPLIED");
        }
      }
      for (const fi of [0, 1, 2]) {
        expect((await push(farmers[fi]!, { campaignId: cid, productId: prodZero, type: "CONSUMPTION_TOTAL", unit: "G", quantity: "0" })).res.body.outcome).toBe("APPLIED");
      }
      await reviewAndSeal(cid);
    }

    const targetOpen = randomUUID();
    await prisma.agriculturalCampaign.create({
      data: { id: targetOpen, tenantId: f.tenantA, name: "Objetivo En Curso", status: "ABIERTA", isActive: true, startDate: new Date("2026-09-01T00:00:00.000Z") },
    });
    await classifyCampaign(targetOpen);

    for (const [fi, q] of ["25000", "25000", "25000"].entries()) {
      await push(farmers[fi]!, { campaignId: targetOpen, productId: prodBelow, type: "CONSUMPTION_TOTAL", unit: "G", quantity: q });
    }
    for (const [fi, q] of ["40000", "30000", "30000"].entries()) {
      await push(farmers[fi]!, { campaignId: targetOpen, productId: prodMet, type: "CONSUMPTION_TOTAL", unit: "G", quantity: q });
    }
    for (const [fi, q] of ["40000", "40000", "40000"].entries()) {
      await push(farmers[fi]!, { campaignId: targetOpen, productId: prodExceeded, type: "CONSUMPTION_TOTAL", unit: "G", quantity: q });
    }
    for (const fi of [0, 1]) {
      await push(farmers[fi]!, { campaignId: targetOpen, productId: prodRestricted, type: "CONSUMPTION_TOTAL", unit: "G", quantity: "10000" });
    }
    for (const fi of [0, 1, 2]) {
      await push(farmers[fi]!, { campaignId: targetOpen, productId: prodZero, type: "CONSUMPTION_TOTAL", unit: "G", quantity: "5000" });
    }

    const jobRes: Res = await http()
      .post("/api/v1/estimation/jobs")
      .set(auth(director))
      .send({
        contract_version: 1,
        request_id: randomUUID(),
        target_campaign_ref: targetOpen,
        product_refs: [prodBelow, prodMet, prodExceeded, prodZero, prodRestricted, prodNoData, prodPending],
      });
    expect(jobRes.status).toBe(202);
    const processed = await estimationWorker.processNext();
    expect(processed?.status).toBe("COMPLETED");

    const openRead: Res = await http()
      .get(`/api/v1/estimation/results?target_campaign_ref=${targetOpen}`)
      .set(auth(director));
    expect(openRead.status).toBe(200);
    const byProd = (body: any, ref: string) => body.results.find((r: any) => r.product.product_ref === ref);

    expect(byProd(openRead.body, prodBelow).consumption_comparison).toMatchObject({
      state: "IN_PROGRESS",
      outcome: null,
      consumed_base: "75000",
      estimate_base: "100000.000000",
      progress_percent: "75",
      source: "LIVE_SUMMARY",
    });
    expect(byProd(openRead.body, prodRestricted).consumption_comparison).toMatchObject({ state: "RESTRICTED", consumed_base: null, progress_percent: null });
    expect(byProd(openRead.body, prodPending).consumption_comparison).toMatchObject({ state: "PENDING", consumed_base: null, reason_code: "NO_PUBLISHED_CONSUMPTION" });
    expect(byProd(openRead.body, prodZero).consumption_comparison).toMatchObject({ state: "ESTIMATE_ZERO", consumed_base: "15000", estimate_base: "0", progress_percent: null });
    expect(byProd(openRead.body, prodNoData).consumption_comparison).toMatchObject({ state: "NOT_COMPARABLE", estimate_base: null });

    // Farmers must never receive institutional consumption_comparison.
    const farmerRead: Res = await http()
      .get(`/api/v1/estimation/results?target_campaign_ref=${targetOpen}`)
      .set(auth(farmers[0]!));
    expect(farmerRead.status).toBe(200);
    for (const r of farmerRead.body.results) {
      expect(r).not.toHaveProperty("consumption_comparison");
    }

    // Closed outcomes: BELOW (75 < 100), MET (100 == 100), EXCEEDED (120 > 100).
    await reviewAndSeal(targetOpen);
    const closedRead: Res = await http().get(`/api/v1/estimation/results?target_campaign_ref=${targetOpen}`).set(auth(director));
    expect(closedRead.status).toBe(200);
    expect(byProd(closedRead.body, prodBelow).consumption_comparison).toMatchObject({
      state: "CLOSED",
      outcome: "BELOW",
      consumed_base: "75000",
      progress_percent: "75",
      source: "SEALED_CAMPAIGN",
    });
    expect(byProd(closedRead.body, prodMet).consumption_comparison).toMatchObject({
      state: "CLOSED",
      outcome: "MET",
      consumed_base: "100000",
      progress_percent: "100",
      source: "SEALED_CAMPAIGN",
    });
    expect(byProd(closedRead.body, prodExceeded).consumption_comparison).toMatchObject({
      state: "CLOSED",
      outcome: "EXCEEDED",
      consumed_base: "120000",
      progress_percent: "120",
      source: "SEALED_CAMPAIGN",
    });
  }, 240000);
});
