import { ValidationPipe } from "@nestjs/common";
import { beforeAll, afterAll } from "@jest/globals";
import { Test } from "@nestjs/testing";
import { JwtService } from "@nestjs/jwt";
import { ThrottlerGuard } from "@nestjs/throttler";
import { UserRole } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { randomUUID, createHash } from "node:crypto";
import cookieParser = require("cookie-parser");
// @ts-expect-error supertest is a runtime-only test dependency in the baseline.
import request = require("supertest");
import { INestApplication } from "@nestjs/common";
import { PrismaService } from "@/shared/infrastructure/persistence/prisma/prisma.service";
import { CurrentAuthContextResolver } from "./current-auth-context.resolver";
import { AuthV2Service } from "./auth-v2.service";
import { RefreshTransportDto } from "../dtos/auth-v2.dto";
import { LoginUseCase } from "../use-cases/login.use-case";
import { RefreshSessionUseCase } from "../use-cases/refresh-session.use-case";
import { GetMeUseCase } from "../use-cases/get-me.use-case";

const postgresUrl = process.env["F02_D_PG_TEST_URL"];
const describePostgres = postgresUrl ? describe : describe.skip;

describePostgres("F02-IAM-04 current authorization context — PostgreSQL 16 + HTTP", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwt: JwtService;
  let resolver: CurrentAuthContextResolver;
  const ids = {
    tenantA: randomUUID(), tenantB: randomUUID(),
    a1: randomUUID(), a2: randomUUID(), director: randomUUID(), admin: randomUUID(), b1: randomUUID(),
    ma1: randomUUID(), ma2: randomUUID(), md: randomUUID(), madmin: randomUUID(), mb1: randomUUID(),
    campaignA: randomUUID(), campaignB: randomUUID(),
    productA: randomUUID(), productB: randomUUID(),
  };
  const password = "F02-Strong-Password-123!";
  const secret = "f02-d-test-jwt-secret-long-enough";

  async function v2(email: string) {
    const result = await app.get(AuthV2Service).login({ email, password, refreshTransport: RefreshTransportDto.BODY });
    return result.accessToken;
  }

  function v1(userId: string, tenantId: string, role: UserRole) {
    return jwt.sign({ sub: userId, email: "stale@example.test", tenantId, role });
  }

  function bearer(token: string) { return { Authorization: `Bearer ${token}` }; }

  beforeAll(async () => {
    process.env["DATABASE_URL"] = postgresUrl;
    process.env["NODE_ENV"] = "test";
    process.env["JWT_SECRET"] = secret;
    process.env["JWT_REFRESH_SECRET"] = "f02-d-test-refresh-secret-long-enough-123";
    const { AppModule } = await import("@/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    app.setGlobalPrefix("api/v1");
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    jwt = app.get(JwtService);
    resolver = app.get(CurrentAuthContextResolver);
    const hash = await bcrypt.hash(password, 4);
    await prisma.tenant.createMany({ data: [
      { id: ids.tenantA, slug: `f02d-a-${ids.tenantA}`, name: "F02D A" },
      { id: ids.tenantB, slug: `f02d-b-${ids.tenantB}`, name: "F02D B" },
    ] });
    await prisma.user.createMany({ data: [
      { id: ids.a1, tenantId: ids.tenantA, name: "A1", email: `a1-${ids.a1}@example.test`, passwordHash: hash, role: "AGRICULTOR" },
      { id: ids.a2, tenantId: ids.tenantA, name: "A2", email: `a2-${ids.a2}@example.test`, passwordHash: hash, role: "AGRICULTOR" },
      { id: ids.director, tenantId: ids.tenantA, name: "Director", email: `d-${ids.director}@example.test`, passwordHash: hash, role: "DIRECTIVA" },
      { id: ids.admin, tenantId: ids.tenantA, name: "Admin", email: `m-${ids.admin}@example.test`, passwordHash: hash, role: "ADMINISTRADOR" },
      { id: ids.b1, tenantId: ids.tenantB, name: "B1", email: `b1-${ids.b1}@example.test`, passwordHash: hash, role: "AGRICULTOR" },
    ] });
    await prisma.member.createMany({ data: [
      { id: ids.ma1, tenantId: ids.tenantA, userId: ids.a1, role: "AGRICULTOR" },
      { id: ids.ma2, tenantId: ids.tenantA, userId: ids.a2, role: "AGRICULTOR" },
      { id: ids.md, tenantId: ids.tenantA, userId: ids.director, role: "DIRECTIVA" },
      { id: ids.madmin, tenantId: ids.tenantA, userId: ids.admin, role: "ADMINISTRADOR" },
      { id: ids.mb1, tenantId: ids.tenantB, userId: ids.b1, role: "AGRICULTOR" },
    ] });
    await prisma.agriculturalCampaign.createMany({ data: [
      { id: ids.campaignA, tenantId: ids.tenantA, name: "A campaign", startDate: new Date("2026-01-01"), status: "ABIERTA", isActive: true },
      { id: ids.campaignB, tenantId: ids.tenantB, name: "B campaign", startDate: new Date("2026-01-01"), status: "ABIERTA", isActive: true },
    ] });
    await prisma.product.createMany({ data: [
      { id: ids.productA, tenantId: ids.tenantA, name: "Product A", unit: "L" },
      { id: ids.productB, tenantId: ids.tenantB, name: "Product B", unit: "L" },
    ] });
  }, 30_000);

  afterAll(async () => { if (app) await app.close(); });

  it("resolves V1 with current Member role and rejects a real tenant mismatch", async () => {
    const token = v1(ids.director, ids.tenantA, "AGRICULTOR");
    expect((await resolver.resolve(jwt.verify(token))).role).toBe("DIRECTIVA");
    await prisma.user.update({ where: { id: ids.director }, data: { tenantId: ids.tenantB } });
    try { expect((await request(app.getHttpServer()).get("/api/v1/campaigns").set(bearer(token))).status).toBe(401); }
    finally { await prisma.user.update({ where: { id: ids.director }, data: { tenantId: ids.tenantA } }); }
  });

  it("blocks stale V2 DIRECTIVA after downgrade and allows current promotion", async () => {
    const token = await v2(`d-${ids.director}@example.test`);
    await prisma.member.update({ where: { id: ids.md }, data: { role: "AGRICULTOR" } });
    try {
      expect((await request(app.getHttpServer()).post("/api/v1/campaigns").set(bearer(token)).send({ name: "blocked", startDate: "2026-01-01" })).status).toBe(403);
    } finally { await prisma.member.update({ where: { id: ids.md }, data: { role: "DIRECTIVA" } }); }
    const farmerToken = await v2(`a1-${ids.a1}@example.test`);
    await prisma.member.update({ where: { id: ids.ma1 }, data: { role: "DIRECTIVA" } });
    try {
      expect((await request(app.getHttpServer()).post("/api/v1/campaigns").set(bearer(farmerToken)).send({ name: `promoted-${randomUUID()}`, startDate: "2026-01-01" })).status).toBe(201);
    } finally { await prisma.member.update({ where: { id: ids.ma1 }, data: { role: "AGRICULTOR" } }); }
  });

  it("uses Member.role for a V1 token issued before a role change", async () => {
    const login = await request(app.getHttpServer()).post("/api/v1/auth/login").send({ email: `d-${ids.director}@example.test`, password });
    expect(login.status).toBe(200);
    await prisma.member.update({ where: { id: ids.md }, data: { role: "AGRICULTOR" } });
    try { expect((await request(app.getHttpServer()).post("/api/v1/campaigns").set(bearer(login.body.accessToken)).send({ name: "blocked-v1", startDate: "2026-01-01" })).status).toBe(403); }
    finally { await prisma.member.update({ where: { id: ids.md }, data: { role: "DIRECTIVA" } }); }
  });

  it("returns current Member.role in V1 login, refresh and me without changing V1 shape", async () => {
    const login = await app.get(LoginUseCase).execute({ email: `a1-${ids.a1}@example.test`, password });
    expect(login.user.role).toBe("AGRICULTOR");
    expect(jwt.verify<{ ver?: number }>(login.accessToken).ver).toBeUndefined();
    await prisma.member.update({ where: { id: ids.ma1 }, data: { role: "DIRECTIVA" } });
    try {
      const refreshed = await app.get(RefreshSessionUseCase).execute(login.rawRefreshToken);
      expect(refreshed.user.role).toBe("DIRECTIVA");
      expect(jwt.verify<{ role: string; ver?: number }>(refreshed.accessToken)).toMatchObject({ role: "DIRECTIVA" });
      expect(jwt.verify<{ ver?: number }>(refreshed.accessToken).ver).toBeUndefined();
      expect((await app.get(GetMeUseCase).execute(ids.a1)).role).toBe("DIRECTIVA");
      expect((await request(app.getHttpServer()).get("/api/v1/auth/me").set(bearer(login.accessToken))).body.role).toBe("DIRECTIVA");
    } finally { await prisma.member.update({ where: { id: ids.ma1 }, data: { role: "AGRICULTOR" } }); }
  });

  it.each(["user", "member", "tenant"] as const)("rejects inactive %s on next protected request", async (kind) => {
    const token = await v2(`a1-${ids.a1}@example.test`);
    const target = kind === "user" ? prisma.user : kind === "member" ? prisma.member : prisma.tenant;
    const id = kind === "user" ? ids.a1 : kind === "member" ? ids.ma1 : ids.tenantA;
    await (target as typeof prisma.user).update({ where: { id }, data: { isActive: false } });
    try { expect((await request(app.getHttpServer()).get("/api/v1/campaigns").set(bearer(token))).status).toBe(401); }
    finally { await (target as typeof prisma.user).update({ where: { id }, data: { isActive: true } }); }
  });

  it.each(["REVOKED", "COMPROMISED"] as const)("rejects %s V2 Session globally", async (status) => {
    const token = await v2(`a1-${ids.a1}@example.test`);
    const claims = jwt.verify<{ sessionId: string }>(token);
    await prisma.authSession.update({ where: { id: claims.sessionId }, data: { status } });
    expect((await request(app.getHttpServer()).get("/api/v1/inventory/products").set(bearer(token))).status).toBe(401);
  });

  it("rejects a revoked bound ClientRegistration on any protected endpoint", async () => {
    const token = await v2(`a1-${ids.a1}@example.test`);
    const registrationId = randomUUID();
    await prisma.clientRegistration.create({ data: { id: registrationId, tenantId: ids.tenantA, memberId: ids.ma1, clientIdHash: createHash("sha256").update(registrationId).digest("hex") } });
    expect((await request(app.getHttpServer()).post("/api/v1/auth/v2/session/client").set(bearer(token)).send({ registrationId })).status).toBe(201);
    await prisma.clientRegistration.update({ where: { id: registrationId }, data: { status: "REVOKED", revokedAt: new Date() } });
    expect((await request(app.getHttpServer()).get("/api/v1/campaigns").set(bearer(token))).status).toBe(401);
  });

  it("hides campaigns and catalog products from another tenant", async () => {
    const director = await v2(`d-${ids.director}@example.test`);
    const auth = bearer(director);
    const http = request(app.getHttpServer());
    expect((await http.patch(`/api/v1/campaigns/${ids.campaignB}`).set(auth).send({ name: "foreign" })).status).toBe(404);
    expect((await http.patch(`/api/v1/inventory/products/${ids.productB}`).set(auth).send({ name: "foreign" })).status).toBe(404);
    expect((await http.patch(`/api/v1/inventory/products/${ids.productB}/settings`).set(auth).send({ minimumStock: 9 })).status).toBe(404);
    const catalog = await http.get("/api/v1/inventory/products").set(auth);
    expect(catalog.status).toBe(200);
    expect(catalog.body.map((product: { id: string }) => product.id)).toEqual([ids.productA]);
    expect(catalog.body[0]).not.toHaveProperty("currentStock");
  });

  it("rejects forged authority fields and non-manager catalog mutations", async () => {
    const director = await v2(`d-${ids.director}@example.test`);
    const farmer = await v2(`a1-${ids.a1}@example.test`);
    for (const field of ["tenantId", "actorUserId", "ownerUserId", "role"]) {
      expect((await request(app.getHttpServer()).post("/api/v1/campaigns").set(bearer(director)).send({ name: "forged", startDate: "2026-01-01", [field]: randomUUID() })).status).toBe(400);
    }
    expect((await request(app.getHttpServer()).post("/api/v1/inventory/products").set(bearer(farmer)).send({ name: "forged", unit: "L" })).status).toBe(403);
  });

  it("limits a farmer to their own audit entries", async () => {
    const farmer = await v2(`a1-${ids.a1}@example.test`);
    const auditA1 = await prisma.auditLog.create({ data: { tenantId: ids.tenantA, actorUserId: ids.a1, ownerUserId: ids.a1, action: "CREAR", entityName: "Test" } });
    const auditA2 = await prisma.auditLog.create({ data: { tenantId: ids.tenantA, actorUserId: ids.a2, ownerUserId: ids.a2, action: "CREAR", entityName: "Test" } });

    const audit = await request(app.getHttpServer()).get(`/api/v1/audit-logs?ownerUserId=${ids.a2}&actorUserId=${ids.a2}`).set(bearer(farmer));
    expect(audit.status).toBe(200);
    expect(JSON.stringify(audit.body)).toContain(auditA1.id);
    expect(JSON.stringify(audit.body)).not.toContain(auditA2.id);
  });

  it("keeps user details scoped to tenant and role", async () => {
    const admin = await v2(`m-${ids.admin}@example.test`);
    const director = await v2(`d-${ids.director}@example.test`);
    const farmer = await v2(`a1-${ids.a1}@example.test`);
    const http = request(app.getHttpServer());
    expect((await http.get(`/api/v1/users/${ids.b1}`).set(bearer(admin))).status).toBe(404);
    const directiva = await http.get("/api/v1/users").set(bearer(director));
    const administracion = await http.get("/api/v1/users").set(bearer(admin));
    expect(directiva.status).toBe(200);
    expect(administracion.status).toBe(200);
    const farmerRow = directiva.body.find((row: { id: string }) => row.id === ids.a1);
    expect(farmerRow).toMatchObject({ id: ids.a1, name: "A1", role: "AGRICULTOR" });
    expect(farmerRow).not.toHaveProperty("email");
    expect(farmerRow).not.toHaveProperty("lastLoginAt");
    expect(administracion.body.find((row: { id: string }) => row.id === ids.a1)).toHaveProperty("email");
    expect((await http.get("/api/v1/users").set(bearer(farmer))).status).toBe(403);
  });

  it("only exposes institutional audit entries to institutional roles", async () => {
    const entityName = "InstitutionalBoundaryTest";
    const createdAt = new Date("2026-11-01T12:00:00Z");
    const publicIds = [randomUUID(), randomUUID(), randomUUID()].sort().reverse();
    await prisma.auditLog.createMany({
      data: [
        ...publicIds.map((id) => ({ id, tenantId: ids.tenantA, entityName, createdAt, action: "OTRO" as const })),
        { tenantId: ids.tenantA, entityName, actorUserId: ids.a2, ownerUserId: ids.a2, createdAt, action: "OTRO" },
        { tenantId: ids.tenantB, entityName, createdAt, action: "OTRO" },
      ],
    });
    for (const email of [`d-${ids.director}@example.test`, `m-${ids.admin}@example.test`]) {
      const auth = bearer(await v2(email));
      const path = `/api/v1/audit-logs?entityName=${entityName}&ownerUserId=${ids.a2}&limit=2`;
      const first = await request(app.getHttpServer()).get(path).set(auth);
      const second = await request(app.getHttpServer()).get(`${path}&offset=2`).set(auth);
      expect([first.status, second.status]).toEqual([200, 200]);
      expect(first.body.map((row: { id: string }) => row.id)).toEqual(publicIds.slice(0, 2));
      expect(second.body.map((row: { id: string }) => row.id)).toEqual(publicIds.slice(2));
    }
  });

  it("maintains the HTTP permissions and response of the product settings endpoint", async () => {
    const director = bearer(await v2(`d-${ids.director}@example.test`));
    const farmer = bearer(await v2(`a1-${ids.a1}@example.test`));
    const http = request(app.getHttpServer());
    const path = `/api/v1/inventory/products/${ids.productA}/settings`;
    const input = { category: "Herbicida", minimumStock: 2.5, expirationWarningDays: 45 };
    expect((await http.patch(path).set(farmer).send(input)).status).toBe(403);
    expect((await http.patch(path).set(director).send({ minimumStock: -1 })).status).toBe(400);
    const updated = await http.patch(path).set(director).send(input);
    expect(updated.status).toBe(200);
    expect(updated.body).toEqual({ id: ids.productA, name: "Product A", unit: "L", ...input, minimumStock: "2.5" });
  });

  it("returns 404 for retired routes with or without a valid session", async () => {
    const credentials = [
      v2(`a1-${ids.a1}@example.test`),
      v2(`d-${ids.director}@example.test`),
      v2(`m-${ids.admin}@example.test`),
    ];
    const tokens = await Promise.all(credentials);
    const http = request(app.getHttpServer());
    const retired = [
      ["get", "/accounts-payable"], ["post", "/applications"], ["get", "/calendar/events"],
      ["get", "/plots"], ["get", "/crops"], ["get", "/suppliers"], ["post", "/purchases/joint"],
      ["get", "/reports/inventory/current"], ["post", "/sync/operations"],
      ["get", "/inventory/lots"], ["get", "/inventory/global-stock"], ["post", "/inventory/adjustments"],
    ] as const;
    for (const [method, path] of retired) {
      for (const token of [undefined, ...tokens]) {
        const response = await http[method](`/api/v1${path}`).set(token ? bearer(token) : {});
        expect({ method, path, status: response.status }).toEqual({ method, path, status: 404 });
      }
    }
  });
});
