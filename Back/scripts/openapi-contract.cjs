const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");

const spec = JSON.parse(readFileSync(resolve(__dirname, "../../docs/api/openapi-f02.json"), "utf8"));
const required = {
  "/api/v1/auth/login": ["post", "200", "401"],
  "/api/v1/auth/refresh": ["post", "200", "401"],
  "/api/v1/auth/logout": ["post", "204", "401"],
  "/api/v1/auth/me": ["get", "200", "401"],
  "/api/v1/auth/v2/login": ["post", "200", "401"],
  "/api/v1/auth/v2/refresh": ["post", "200", "400", "401"],
  "/api/v1/auth/v2/logout": ["post", "204"],
  "/api/v1/auth/v2/me": ["get", "200", "401"],
  "/api/v1/auth/v2/session/client": ["post", "201", "401", "404", "409"],
  "/api/v1/auth/clients": ["post", "201", "400", "401", "409"],
  "/api/v1/auth/clients/{id}/revoke": ["post", "201", "400", "401", "404"],
};

for (const [path, [method, ...statuses]] of Object.entries(required)) {
  const operation = spec.paths[path]?.[method];
  assert.ok(operation, `Missing ${method.toUpperCase()} ${path}`);
  for (const status of statuses) {
    assert.ok(operation.responses[status], `Missing ${status} on ${path}`);
  }
}
const schemes = spec.components.securitySchemes;
assert.equal(schemes.bearer.type, "http");
assert.equal(schemes.refresh_token.name, "refresh_token");
assert.equal(schemes.refresh_token_v2.name, "refresh_token_v2");
for (const path of ["/api/v1/auth/login", "/api/v1/auth/v2/login"]) {
  assert.deepEqual(spec.paths[path].post.security ?? [], [], `${path} must be public`);
}
for (const path of ["/api/v1/auth/me", "/api/v1/auth/v2/me", "/api/v1/auth/clients"]) {
  const operation = spec.paths[path].get;
  assert.ok(operation.security?.some((security) => "bearer" in security), `${path} requires bearer`);
}
assert.deepEqual(spec.paths["/api/v1/auth/logout"].post.security, [{ bearer: [] }]);
for (const path of ["/api/v1/auth/v2/refresh", "/api/v1/auth/v2/logout"]) {
  assert.deepEqual(spec.paths[path].post.security, [{ refresh_token_v2: [] }, {}]);
}
assert.ok(spec.paths["/api/v1/auth/v2/login"].post.requestBody);
assert.ok(spec.paths["/api/v1/auth/v2/refresh"].post.requestBody);
assert.ok(spec.paths["/api/v1/auth/clients"].post.requestBody);
const v1Response = spec.paths["/api/v1/auth/login"].post.responses["200"].content["application/json"].schema;
const v2Response = spec.paths["/api/v1/auth/v2/login"].post.responses["200"].content["application/json"].schema;
const v2MeResponse = spec.paths["/api/v1/auth/v2/me"].get.responses["200"].content["application/json"].schema;
const bindResponse = spec.paths["/api/v1/auth/v2/session/client"].post.responses["201"].content["application/json"].schema;
const clientResponse = spec.paths["/api/v1/auth/clients"].post.responses["201"].content["application/json"].schema;
assert.ok(v1Response.properties.accessToken);
assert.ok(v1Response.properties.user);
assert.deepEqual(v1Response.properties.user.properties.tenant.required, ["id", "name", "slug"]);
assert.deepEqual(v2Response.properties.contractVersion.enum, [2]);
assert.deepEqual(v2MeResponse.required, ["account", "member", "tenant", "role", "session"]);
assert.deepEqual(v2MeResponse.properties.account.required, ["id", "name", "email", "isActive"]);
assert.deepEqual(v2MeResponse.properties.member.required, ["id", "role", "isActive"]);
assert.deepEqual(v2MeResponse.properties.tenant.required, ["id", "name", "slug", "isActive"]);
assert.deepEqual(v2MeResponse.properties.session.required, ["id", "status", "refreshTransport", "createdAt", "lastSeenAt", "expiresAt", "clientRegistrationId"]);
assert.equal(v2MeResponse.properties.session.properties.clientRegistrationId.nullable, true);
assert.deepEqual(v2MeResponse.properties.session.properties.status.enum, ["ACTIVE"]);
assert.deepEqual(v2Response.properties.context, v2MeResponse);
assert.deepEqual(spec.paths["/api/v1/auth/v2/refresh"].post.responses["200"].content["application/json"].schema.properties.context, v2MeResponse);
assert.ok(v2Response.properties.refreshToken);
assert.deepEqual(bindResponse.required, ["registrationId", "status"]);
assert.equal(bindResponse.properties.registrationId.format, "uuid");
assert.deepEqual(bindResponse.properties.status.enum, ["ACTIVE"]);
assert.ok(clientResponse.properties.registrationId);
for (const path of ["/api/v1/auth/v2/refresh", "/api/v1/auth/v2/logout"]) {
  assert.equal(spec.paths[path].post.requestBody.required, false, `${path} body is optional`);
}
for (const response of [v1Response, v2Response, v2MeResponse, bindResponse, clientResponse]) {
  const serialized = JSON.stringify(response);
  for (const secret of ["passwordHash", "clientIdHash", "rawRefreshToken"]) {
    assert.ok(!serialized.includes(secret), `${secret} must not appear in public response`);
  }
}
assert.ok(spec.info.description.includes("legacy"));
// #81: retired private operation routes cannot appear in the central API.
const retired = /^\/api\/v1\/(accounts-payable|applications|calendar|plots|crops|plot-crop-assignments|purchases|suppliers|reports|warehouses|sync\/operations)(\/|$)/;
assert.deepEqual(Object.keys(spec.paths).filter((path) => retired.test(path)), []);

const inventoryCatalogue = {
  "/api/v1/inventory/products": ["get", "post"],
  "/api/v1/inventory/products/{id}": ["patch"],
  "/api/v1/inventory/products/{id}/deactivate": ["post"],
  "/api/v1/inventory/products/{id}/settings": ["patch"],
};
const inventoryPaths = Object.keys(spec.paths).filter((path) => path.startsWith("/api/v1/inventory/"));
assert.deepEqual(inventoryPaths.sort(), Object.keys(inventoryCatalogue).sort());
for (const [path, methods] of Object.entries(inventoryCatalogue)) {
  assert.deepEqual(Object.keys(spec.paths[path]).sort(), methods, `Unexpected methods on ${path}`);
}
process.stdout.write("F02 OpenAPI contract assertions passed.\n");

// F05 Sync Contract v1 (#17, #106): routes, statuses, bearer and closed shapes.
const f05 = JSON.parse(readFileSync(resolve(__dirname, "../../docs/api/openapi-f05-sync-v1.json"), "utf8"));
const f05Required = {
  "/api/v1/sync/v1/push": ["post", "200", "400", "401", "403", "413", "415", "422", "429", "503"],
  "/api/v1/sync/v1/operations/{operationId}": ["get", "200", "400", "401", "403", "404", "422", "429"],
  "/api/v1/sync/v1/references": ["get", "200", "401", "403", "429"],
  "/api/v1/sync/v1/need-rounds": ["get", "200", "401", "403", "429"],
};
assert.deepEqual(Object.keys(f05.paths).sort(), Object.keys(f05Required).sort());
for (const [path, [method, ...statuses]] of Object.entries(f05Required)) {
  const operation = f05.paths[path]?.[method];
  assert.ok(operation, `Missing ${method.toUpperCase()} ${path}`);
  assert.deepEqual(spec.paths[path][method], operation, `${path} differs from the main snapshot`);
  assert.ok(operation.security?.some((security) => "bearer" in security), `${path} requires bearer`);
  for (const status of statuses) assert.ok(operation.responses[status], `Missing ${status} on ${path}`);
}
const ack = f05.paths["/api/v1/sync/v1/push"].post.responses["200"].content["application/json"].schema;
assert.deepEqual(ack.required, ["contractVersion", "operationId", "outcome", "disposition", "serverAcceptedAt", "code", "reconciliationReference"]);
assert.equal(ack.additionalProperties, false);
const error = f05.paths["/api/v1/sync/v1/push"].post.responses["400"].content["application/json"].schema;
assert.deepEqual(error.required, ["contractVersion", "operationId", "errorCode", "disposition"]);
const envelope = f05.paths["/api/v1/sync/v1/push"].post.requestBody.content["application/json"].schema;
assert.equal(envelope.additionalProperties, false);
assert.deepEqual(envelope.required, ["contractVersion", "operationId", "projectionType", "action", "causal", "payload"]);
const references = f05.paths["/api/v1/sync/v1/references"].get.responses["200"].content["application/json"].schema;
assert.equal(references.additionalProperties, false);
assert.deepEqual(references.required, ["contractVersion", "campaigns", "products"]);
const campaign = references.properties.campaigns.items;
assert.equal(campaign.additionalProperties, false);
assert.deepEqual(campaign.required, ["campaign_ref", "name", "status", "start_date", "end_date", "accepts_contributions"]);
assert.deepEqual(Object.keys(campaign.properties).sort(), [...campaign.required].sort());
const product = references.properties.products.items;
assert.equal(product.additionalProperties, false);
assert.deepEqual(product.required, ["product_ref", "name", "unit", "base_unit", "is_active", "linkable"]);
assert.deepEqual(Object.keys(product.properties).sort(), [...product.required].sort());
process.stdout.write("F05 Sync v1 OpenAPI contract assertions passed.\n");

// F06 collective summary (#21) and F07-REC-01 associations (#108): routes,
// statuses, bearer, closed shapes and no figures per Member. The CSV routes
// (summary.csv, proposals/{proposalId}/csv, trends.csv) were withdrawn on
// 2026-11-12: the Web exports Excel from the JSON, and the exact list of
// paths below keeps them from coming back unnoticed.
const f06 = JSON.parse(readFileSync(resolve(__dirname, "../../docs/api/openapi-f06-collective.json"), "utf8"));
const f06Required = [
  ["/api/v1/collective/campaigns/{campaignId}/summary", "get", "200", "401", "403", "404"],
  ["/api/v1/collective/campaigns/{campaignId}/summary/published", "get", "200", "401", "403", "404"],
  ["/api/v1/collective/product-associations", "get", "200", "401", "403"],
  ["/api/v1/collective/product-associations", "post", "200", "401", "403", "404", "409", "422"],
  ["/api/v1/collective/product-associations/{productId}/close", "post", "200", "401", "403", "404", "422"],
  // F07 #108 catalogue and #26/#27 draft joint purchase proposals.
  ["/api/v1/collective/product-associations/catalog", "get", "200", "401", "403"],
  ["/api/v1/collective/campaigns/{campaignId}/proposals", "post", "201", "401", "403", "404", "409"],
  ["/api/v1/collective/campaigns/{campaignId}/proposals", "get", "200", "401", "403", "404"],
  ["/api/v1/collective/proposals/{proposalId}", "get", "200", "401", "403", "404"],
  // F12-EST-08 (#181): the estimation as a separate reference of a proposal.
  ["/api/v1/collective/proposals/{proposalId}/estimation-reference", "get", "200", "401", "403", "404"],
  // E3: the estimate fixed as a reference of a draft and the products chosen for a call.
  ["/api/v1/collective/proposals/{proposalId}/estimation-link", "get", "200", "401", "403", "404"],
  ["/api/v1/collective/proposals/{proposalId}/estimation-link/prepare", "post", "200", "400", "401", "403", "404", "409"],
  ["/api/v1/collective/proposals/{proposalId}/estimation-link/clear", "post", "200", "400", "401", "403", "404", "409"],
  ["/api/v1/collective/proposals/{proposalId}/selection", "get", "200", "401", "403", "404"],
  ["/api/v1/collective/proposals/{proposalId}/selection", "put", "200", "400", "401", "403", "404", "409", "422"],
  // F07 (2026-10-23): manual seal and trends over sealed versions.
  ["/api/v1/collective/campaigns/{campaignId}/close-preview", "get", "200", "401", "403", "404"],
  ["/api/v1/collective/campaigns/{campaignId}/seal", "get", "200", "401", "403", "404"],
  ["/api/v1/collective/campaigns/{campaignId}/seal", "post", "200", "400", "401", "403", "404", "409", "422"],
  ["/api/v1/collective/trends", "get", "200", "401", "403"],
];
assert.deepEqual(
  Object.keys(f06.paths).sort(),
  [...new Set(f06Required.map(([path]) => path))].sort(),
);
for (const [path, method, ...statuses] of f06Required) {
  const operation = f06.paths[path]?.[method];
  assert.ok(operation, `Missing ${method.toUpperCase()} ${path}`);
  assert.deepEqual(spec.paths[path][method], operation, `${path} differs from the main snapshot`);
  assert.ok(operation.security?.some((security) => "bearer" in security), `${path} requires bearer`);
  for (const status of statuses) assert.ok(operation.responses[status], `Missing ${status} on ${path}`);
}
const summary = f06.paths["/api/v1/collective/campaigns/{campaignId}/summary"].get.responses["200"].content["application/json"].schema;
const publishedSummary = f06.paths["/api/v1/collective/campaigns/{campaignId}/summary/published"].get.responses["200"].content["application/json"].schema;
assert.deepEqual(publishedSummary, summary);
assert.equal(summary.additionalProperties, false);
assert.deepEqual(summary.required, ["contractVersion", "campaign", "seal", "disclosure", "coverage", "cells"]);
assert.equal(summary.properties.disclosure.properties.approved.type, "boolean");
assert.ok(summary.properties.disclosure.properties.mode.enum.includes("APPROVED"));
const cell = summary.properties.cells.items;
assert.equal(cell.additionalProperties, false);
assert.deepEqual(Object.keys(cell.properties).sort(), [...cell.required].sort());
for (const forbidden of ["memberId", "member_ref", "accountId", "clientId", "quantity_base"]) {
  assert.ok(!(forbidden in cell.properties), `Cell must not expose ${forbidden}`);
}
// F07 #27: closed proposal shapes, DRAFT only, declared need, no per-Member data.
const proposal = f06.paths["/api/v1/collective/proposals/{proposalId}"].get.responses["200"].content["application/json"].schema;
assert.equal(proposal.additionalProperties, false);
assert.deepEqual(Object.keys(proposal.properties).sort(), [...proposal.required].sort());
assert.deepEqual(proposal.properties.status.enum, ["DRAFT"]);
assert.deepEqual(proposal.properties.basis.enum, ["DECLARED_NEED"]);
const line = proposal.properties.lines.items;
assert.equal(line.additionalProperties, false);
assert.deepEqual(Object.keys(line.properties).sort(), [...line.required].sort());
// A figure the summary no longer shows is WITHDRAWN or SUPERSEDED, and the
// fingerprint that covers it can be hidden (null).
for (const state of ["WITHDRAWN", "SUPERSEDED", "POLICY_PENDING"]) assert.ok(line.properties.status.enum.includes(state));
assert.equal(proposal.properties.inputs_fingerprint.nullable, true);
for (const forbidden of ["memberId", "member_ref", "accountId", "clientId", "net_need", "declared_stock"]) {
  assert.ok(!(forbidden in line.properties), `Proposal line must not expose ${forbidden}`);
}
const history = f06.paths["/api/v1/collective/campaigns/{campaignId}/proposals"].get.responses["200"].content["application/json"].schema;
assert.ok(!("lines" in history.items.properties) && !("quantity_base" in history.items.properties));
// F12-EST-08 (#181): the reference is closed, identified as the consumption
// estimate, separate from the lines (it repeats no need figure) and carries
// neither the naive baseline, the coverage, the series nor per-Member data.
const reference = f06.paths["/api/v1/collective/proposals/{proposalId}/estimation-reference"].get.responses["200"].content["application/json"].schema;
assert.equal(reference.additionalProperties, false);
assert.deepEqual(Object.keys(reference.properties).sort(), [...reference.required].sort());
assert.deepEqual(reference.properties.label.enum, ["Estimación del consumo"]);
const referenceLine = reference.properties.lines.items;
assert.equal(referenceLine.additionalProperties, false);
assert.deepEqual(Object.keys(referenceLine.properties).sort(), [...referenceLine.required].sort());
const referenced = referenceLine.properties.estimation;
assert.equal(referenced.additionalProperties, false);
assert.equal(referenced.nullable, true);
assert.deepEqual(Object.keys(referenced.properties).sort(), [...referenced.required].sort());
assert.deepEqual(referenced.properties.run_relation.enum, ["BEFORE_PROPOSAL", "AFTER_PROPOSAL"]);
assert.deepEqual(referenceLine.properties.absence.enum, ["NO_RESULT", "POLICY_PENDING"]);
for (const forbidden of ["naive_base", "coverage", "points", "series", "quantity_base", "contributors", "memberId", "member_ref"]) {
  assert.ok(!(forbidden in referenceLine.properties) && !(forbidden in referenced.properties), `Estimation reference must not expose ${forbidden}`);
}
// F07 (2026-10-23): the sealed version is identified everywhere, sealed only
// by DIRECTIVA or ADMINISTRADOR, version 1 only; trends carry no per-Member
// data and mark absence and unsealed campaigns instead of zero.
for (const shape of [summary, proposal]) {
  assert.equal(shape.properties.seal.nullable, true);
  assert.deepEqual(shape.properties.seal.properties.version.enum, [1]);
  assert.deepEqual(shape.properties.seal.properties.sealed_by.properties.role.enum, ["DIRECTIVA", "ADMINISTRADOR"]);
}
assert.ok(cell.properties.status.enum.includes("WITHDRAWN_AFTER_SEAL"));
const sealBody = f06.paths["/api/v1/collective/campaigns/{campaignId}/seal"].post.requestBody.content["application/json"].schema;
const sealDto = sealBody.$ref ? spec.components.schemas[sealBody.$ref.split("/").pop()] : sealBody;
assert.deepEqual([...sealDto.required].sort(), ["confirmed", "review_ref"]);
const sealState = f06.paths["/api/v1/collective/campaigns/{campaignId}/seal"].get.responses["200"].content["application/json"].schema;
assert.equal(sealState.additionalProperties, false);
assert.deepEqual(Object.keys(sealState.properties).sort(), [...sealState.required].sort());
const trends = f06.paths["/api/v1/collective/trends"].get.responses["200"].content["application/json"].schema;
assert.equal(trends.additionalProperties, false);
const point = trends.properties.series.items.properties.points.items;
assert.equal(point.additionalProperties, false);
for (const state of ["NO_DATA", "NOT_SEALED", "WITHDRAWN_AFTER_SEAL"]) assert.ok(point.properties.status.enum.includes(state));
for (const forbidden of ["memberId", "member_ref", "accountId", "clientId", "sum", "average", "delta"]) {
  assert.ok(!(forbidden in point.properties), `Trend point must not expose ${forbidden}`);
}
process.stdout.write("F06 collective OpenAPI contract assertions passed.\n");

// F08 private backups (#39): owner-scoped routes, closed errors, no owner ids.
const f08 = JSON.parse(readFileSync(resolve(__dirname, "../../docs/api/openapi-f08-backups.json"), "utf8"));
const f08Required = [
  ["/api/v1/me/backups", "get", "200", "401", "403", "503"],
  ["/api/v1/me/backups", "post", "201", "400", "401", "403", "409", "413", "415", "422", "503"],
  ["/api/v1/me/backups/{id}/content", "get", "200", "401", "403", "404", "500", "503"],
  ["/api/v1/me/backups/{id}", "delete", "204", "401", "403", "404", "503"],
];
assert.deepEqual(
  Object.keys(f08.paths).sort(),
  [...new Set(f08Required.map(([path]) => path))].sort(),
);
for (const [path, method, ...statuses] of f08Required) {
  const operation = f08.paths[path]?.[method];
  assert.ok(operation, `Missing ${method.toUpperCase()} ${path}`);
  assert.deepEqual(spec.paths[path][method], operation, `${path} differs from the main snapshot`);
  assert.ok(operation.security?.some((security) => "bearer" in security), `${path} requires bearer`);
  for (const status of statuses) assert.ok(operation.responses[status], `Missing ${status} on ${path}`);
}
const backupView = f08.paths["/api/v1/me/backups"].post.responses["201"].content["application/json"].schema;
assert.equal(backupView.additionalProperties, false);
assert.deepEqual(Object.keys(backupView.properties).sort(), [...backupView.required].sort());
for (const forbidden of ["storageKey", "memberId", "tenantId", "fileName", "status"]) {
  assert.ok(!(forbidden in backupView.properties), `Backup view must not expose ${forbidden}`);
}
assert.ok(f08.paths["/api/v1/me/backups"].post.requestBody.content["application/octet-stream"]);
// F08-BKP-06 (#40): with N copies the upload rotates (201) instead of 409;
// 409 now means another upload of the Member is in progress. The old code
// stays in the closed enum so clients that know it do not break.
const uploadConflict = f08.paths["/api/v1/me/backups"].post.responses["409"];
const uploadErrors = uploadConflict.content["application/json"].schema.properties.errorCode.enum;
assert.ok(uploadErrors.includes("BACKUP_UPLOAD_IN_PROGRESS"));
assert.ok(uploadErrors.includes("BACKUP_QUOTA_EXCEEDED"));
assert.match(uploadConflict.description, /BACKUP_UPLOAD_IN_PROGRESS/);
assert.match(f08.paths["/api/v1/me/backups"].post.responses["201"].description, /retiran las más antiguas/);
assert.ok(
  f08.paths["/api/v1/me/backups/{id}/content"].get.responses["200"].content["application/octet-stream"],
);
process.stdout.write("F08 backups OpenAPI contract assertions passed.\n");

const e2 = JSON.parse(readFileSync(resolve(__dirname, "../../docs/api/openapi-e2-joint-purchase-calls.json"), "utf8"));
const calls = "/api/v1/joint-purchase-calls";
const farmerCalls = "/api/v1/me/joint-purchase-calls";
const responseSchema = (route, method, status) =>
  e2.paths[route][method].responses[status].content["application/json"].schema;
const checkPackageFields = (schema, required) => {
  assert.equal(schema.properties.package_label.type, "string");
  assert.equal(schema.properties.package_label.nullable, true);
  assert.equal(schema.properties.package_label.maxLength, 80);
  assert.equal(schema.properties.package_content_base.type, "string");
  assert.equal(schema.properties.package_content_base.nullable, true);
  assert.equal(schema.properties.package_content_base.pattern, "^[1-9][0-9]*$");
  for (const key of ["package_label", "package_content_base"]) {
    assert.equal(schema.required?.includes(key) ?? false, required);
  }
};

checkPackageFields(e2.components.schemas.CallProductRefDto, false);
checkPackageFields(responseSchema(calls + "/{id}", "get", "200").properties.products.items, true);
const participants = responseSchema(calls + "/{id}/participants", "get", "200");
const closing = responseSchema(calls + "/{id}/closing", "get", "200");
checkPackageFields(participants.properties.participants.items.properties.lines.items, true);
checkPackageFields(closing.properties.lines.items, true);
checkPackageFields(closing.properties.participants.items.properties.lines.items, true);
for (const route of [farmerCalls, farmerCalls + "/history"]) {
  checkPackageFields(responseSchema(route, "get", "200").properties.calls.items.properties.products.items, false);
}
assert.match(e2.paths[calls].post.responses["422"].description, /PACKAGE_INVALID/);
assert.match(e2.paths[calls + "/{id}"].patch.responses["422"].description, /PACKAGE_INVALID/);
const orderRoute = farmerCalls + "/{id}/participation";
const quantityError = e2.paths[orderRoute].put.responses["422"];
assert.match(quantityError.description, /PACKAGE_MULTIPLE_INVALID/);
assert.ok(quantityError.content["application/json"].schema.properties.errorCode.enum
  .includes("PACKAGE_MULTIPLE_INVALID"));
process.stdout.write("E2 joint-purchase packaging OpenAPI contract assertions passed.\n");
