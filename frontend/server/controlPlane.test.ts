import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLedgerBalances,
  createControlPlaneStore,
  normalizePolicyWeights,
  validateProviderInput,
} from './controlPlane';

test('normalizePolicyWeights normalizes arbitrary weights to sum to 100', () => {
  const weights = normalizePolicyWeights({
    p99Latency: 50,
    uptimeConfidence: 50,
    priceEligibility: 50,
    securityPosture: 50,
  });
  assert.deepEqual(weights, {
    p99Latency: 25,
    uptimeConfidence: 25,
    priceEligibility: 25,
    securityPosture: 25,
  });
});

test('validateProviderInput rejects empty names and invalid URLs', () => {
  assert.ok(validateProviderInput({ providerName: '', apiName: 'Test', endpointUrl: 'https://example.com', regions: ['us-east'], slaLatencyMs: 200 }));
  assert.ok(validateProviderInput({ providerName: 'Acme', apiName: 'Test', endpointUrl: 'ftp://example.com', regions: ['us-east'], slaLatencyMs: 200 }));
  assert.equal(
    validateProviderInput({
      providerName: 'Acme',
      apiName: 'Inference API',
      endpointUrl: 'https://api.acme.dev/health',
      regions: ['us-east', 'eu-west'],
      slaLatencyMs: 180,
    }),
    null,
  );
});

test('ingestProbeEvent signs envelope, recomputes leaderboard, and opens incident on 5xx', () => {
  const store = createControlPlaneStore();
  assert.equal(store.getState().leaderboard.length, 0);

  const healthy = store.ingestProbeEvent({
    region: 'us-east',
    dnsMs: 10,
    tcpMs: 15,
    tlsMs: 20,
    ttfbMs: 45,
    httpStatus: 200,
  });
  assert.ok(healthy.envelope);
  assert.equal(healthy.envelope.digestSha256.length, 64);
  assert.equal(healthy.envelope.totalLatencyMs, 90);
  assert.equal(healthy.incident, undefined);

  const afterHealthy = store.getState();
  assert.equal(afterHealthy.leaderboard.length, 1);
  assert.equal(afterHealthy.leaderboard[0].rankIndex, 1);
  assert.equal(afterHealthy.leaderboard[0].isActiveChampion, true);
  assert.equal(afterHealthy.leaderboard[0].uptimePercent, 100);

  const failing = store.ingestProbeEvent({
    region: 'eu-west',
    dnsMs: 12,
    tcpMs: 20,
    tlsMs: 25,
    ttfbMs: 310,
    httpStatus: 503,
    failureReason: 'Upstream gateway timeout',
  });
  assert.ok(failing.envelope);
  assert.ok(failing.incident);
  assert.equal(failing.incident.severity, 'CRITICAL');
  assert.equal(failing.incident.status, 'OPEN');

  const transitioned = store.transitionIncident(
    failing.incident.id,
    'INVESTIGATING',
    'Reviewing signed worker bundle',
  );
  assert.equal(transitioned.incident?.status, 'INVESTIGATING');
  assert.equal(store.getState().auditLogs[0].hashPayload.length, 64);
});

test('append-only ledger computes balances without mutating historical entries and blocks overdrafts', () => {
  const store = createControlPlaneStore();

  const overdraft = store.appendLedgerEntry({
    customerId: 'org_alpha',
    entryType: 'RESERVATION',
    amountUsd: 100,
    reference: 'Should fail',
  });
  assert.ok(overdraft.error);

  const topUp = store.appendLedgerEntry({
    customerId: 'org_alpha',
    entryType: 'TOP_UP',
    amountUsd: 500,
    reference: 'Stripe invoice #1001',
    stripeMeterSynced: true,
  });
  assert.equal(topUp.balances?.availableUsd, 500);

  const reserve = store.appendLedgerEntry({
    customerId: 'org_alpha',
    entryType: 'RESERVATION',
    amountUsd: 120,
    reference: 'Escrow hold Q4',
  });
  assert.equal(reserve.balances?.availableUsd, 380);
  assert.equal(reserve.balances?.reservedUsd, 120);

  const settle = store.appendLedgerEntry({
    customerId: 'org_alpha',
    entryType: 'SETTLEMENT',
    amountUsd: 70,
    reference: 'Window settlement #44',
    stripeMeterSynced: true,
  });
  assert.equal(settle.balances?.reservedUsd, 50);
  assert.equal(settle.balances?.settledUsd, 70);

  const state = store.getState();
  assert.equal(state.ledgerEntries.length, 3);
  assert.deepEqual(computeLedgerBalances(state.ledgerEntries), settle.balances);
});

test('RBAC users enforce valid emails, unique constraints, role transitions, and audit hashes', () => {
  const store = createControlPlaneStore();
  const invalid = store.createUser({ email: 'not-an-email', role: 'Node Operator', tenantName: 'acme' });
  assert.ok(invalid.error);

  const created = store.createUser({
    email: 'ops@acme.io',
    role: 'Node Operator',
    tenantName: 'acme.io',
  });
  assert.ok(created.user);
  assert.equal(created.user.role, 'Node Operator');

  const dup = store.createUser({ email: 'ops@acme.io', role: 'Guest Developer', tenantName: 'acme.io' });
  assert.ok(dup.error);

  const promoted = store.updateUserRole(created.user.id, 'Compliance Auditor');
  assert.equal(promoted.user?.role, 'Compliance Auditor');
  assert.equal(store.getState().auditLogs[0].action, 'USER_ROLE_UPDATED');
});

test('microcent escrow transactions preserve 6-decimal USD precision and status transitions', () => {
  const store = createControlPlaneStore();
  const tx = store.createTransaction({
    buyerEmail: 'agent@acme.io',
    amountUsd: 0.00341,
    gasFeeUsd: 0.000125,
    paymentStatus: 'Escrowed',
  });
  assert.ok(tx.transaction);
  assert.equal(tx.transaction.amountUsd, 0.00341);
  assert.equal(tx.transaction.gasFeeUsd, 0.000125);
  assert.equal(tx.transaction.settledAt, null);

  const settled = store.transitionTransaction(tx.transaction.id, 'Settled');
  assert.equal(settled.transaction?.paymentStatus, 'Settled');
  assert.ok(settled.transaction?.settledAt);
});

test('48-byte LUT guard consumes single-use permits, blocks replay with 409, and logs falsification evidence', () => {
  const store = createControlPlaneStore();

  const first = store.evaluateSpatialLutTransition({
    permitId: 'prm_single_use_01',
    nodeId: 12,
    xMm: 140,
    yMm: -90,
    zMm: 60,
    velMmS: 320,
    accelMmS2: 500,
    fenceRadiusMm: 2.45,
    leaseInvariantValid: true,
  });
  assert.equal(first.statusCode, 200);
  assert.equal(first.evaluation.approved, true);
  assert.equal(first.replayed, false);
  assert.equal(store.getState().auditLogs[0].action, 'SPATIAL_LUT_APPROVED');

  // Replaying the exact same single-use permit must fail closed with 409
  const replay = store.evaluateSpatialLutTransition({
    permitId: 'prm_single_use_01',
    nodeId: 12,
    xMm: 140,
    yMm: -90,
    zMm: 60,
    velMmS: 320,
    accelMmS2: 500,
    fenceRadiusMm: 2.45,
    leaseInvariantValid: true,
  });
  assert.equal(replay.statusCode, 409);
  assert.equal(replay.evaluation.approved, false);
  assert.equal(replay.replayed, true);
  assert.equal(store.getState().auditLogs[0].action, 'SPATIAL_LUT_PERMIT_DENIED');

  // Out-of-bounds spatial vector must fail deterministically (422)
  const oob = store.evaluateSpatialLutTransition({
    permitId: 'prm_single_use_02',
    nodeId: 4,
    xMm: 1850,
    yMm: 0,
    zMm: 0,
    velMmS: 200,
    accelMmS2: 100,
    fenceRadiusMm: 0.1,
    leaseInvariantValid: true,
  });
  assert.equal(oob.statusCode, 422);
  assert.equal(oob.evaluation.code, 'LUT_SPATIAL_BOUNDS_EXCEEDED');

  const suite = store.runSpatialFalsification('all');
  assert.equal(suite.allPassed, true);
  assert.equal(suite.results.length, 4);
  assert.equal(store.getState().auditLogs[0].action, 'FALSIFICATION_SUITE_VERIFIED');
});

