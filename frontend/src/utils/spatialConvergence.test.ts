import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LUT_CONFIG,
  LUT_GUARD_BYTES,
  SPATIAL_NODE_COUNT,
  WIRE_FRAME_BYTES,
  applyExternalImpulse,
  buildLut48,
  computeUncertaintyFence,
  createSpatialTwinCluster,
  evaluateLut48,
  packSpatialFrame120,
  runFalsificationScenario,
  stepSpatialTwinCluster,
  unpackSpatialFrame120,
} from './spatialConvergence';

test('packSpatialFrame120 and unpackSpatialFrame120 strictly enforce 120-byte wire budget and bitmask parity', () => {
  const frame = new Uint8Array(WIRE_FRAME_BYTES);
  const packed = packSpatialFrame120(
    {
      seq: 42,
      timestampOffsetMs: 700,
      flags: 0x01,
      deltas: [
        { nodeIndex: 119, dxMm: -12.4, dyMm: 8.6, dzMm: 3.1 },
        { nodeIndex: 0, dxMm: 4.5, dyMm: -2.2, dzMm: 0.9 },
        { nodeIndex: 63, dxMm: 1.0, dyMm: 2.0, dzMm: -3.0 },
      ],
    },
    frame,
  );

  assert.equal(packed.byteLength, 120);
  const unpacked = unpackSpatialFrame120(packed, 41);
  assert.equal(unpacked.accepted, true);
  assert.equal(unpacked.seq, 42);
  assert.equal(unpacked.deltaCount, 3);
  assert.deepEqual(unpacked.activeNodeIndices, [0, 63, 119]);
  assert.equal(unpacked.deltas[0].dxMm, 4.5);
  assert.equal(unpacked.deltas[2].nodeIndex, 119);
  assert.equal(unpacked.deltas[2].dxMm, -12.4);

  // Stale / out-of-order frame must be dropped cleanly
  const dropped = unpackSpatialFrame120(packed, 42);
  assert.equal(dropped.accepted, false);
  assert.match(dropped.reason ?? '', /stale\/out-of-order/i);
});

test('computeUncertaintyFence matches calibrated packet loss bands and Safe Degraded Mode trigger', () => {
  const nominal = computeUncertaintyFence(0);
  assert.equal(nominal.fenceRadiusMm, 0.1);
  assert.equal(nominal.status, 'Deterministic Sync');
  assert.equal(nominal.degraded, false);

  const burst = computeUncertaintyFence(3);
  assert.equal(burst.deltaTLossMs, 50);
  assert.equal(burst.fenceRadiusMm, 2.45);
  assert.equal(burst.status, 'Nominal Prediction');

  const severe = computeUncertaintyFence(10);
  assert.equal(severe.fenceRadiusMm, 8.9);
  assert.equal(severe.status, 'Priority Beacon Re-queue');

  const stalled = computeUncertaintyFence(30);
  assert.equal(stalled.deltaTLossMs, 500);
  assert.equal(stalled.fenceRadiusMm, 28.3);
  assert.equal(stalled.status, 'Safe Degraded Mode Active');
  assert.equal(stalled.degraded, true);
});

test('48-byte zero-LLM LUT guard enforces spatial bounds, kinematic limits, permits, and hysteresis deadband', () => {
  const lut = buildLut48(DEFAULT_LUT_CONFIG);
  assert.equal(lut.byteLength, LUT_GUARD_BYTES);

  // Valid nominal state
  const ok = evaluateLut48(lut, {
    xMm: 200,
    yMm: -150,
    zMm: 100,
    velMmS: 450,
    accelMmS2: 1200,
    fenceRadiusMm: 2.45,
    hasValidPermit: true,
    leaseInvariantValid: true,
    previousDegraded: false,
  });
  assert.equal(ok.approved, true);
  assert.equal(ok.degraded, false);
  assert.equal(ok.code, 'LUT_APPROVED');

  // Missing single-use permit
  const noPermit = evaluateLut48(lut, {
    xMm: 0,
    yMm: 0,
    zMm: 0,
    velMmS: 100,
    accelMmS2: 100,
    fenceRadiusMm: 0.1,
    hasValidPermit: false,
    leaseInvariantValid: true,
  });
  assert.equal(noPermit.approved, false);
  assert.equal(noPermit.code, 'LUT_PERMIT_INVALID');

  // Out-of-bounds workspace coordinate
  const oob = evaluateLut48(lut, {
    xMm: 1500,
    yMm: 0,
    zMm: 0,
    velMmS: 100,
    accelMmS2: 100,
    fenceRadiusMm: 0.1,
    hasValidPermit: true,
    leaseInvariantValid: true,
  });
  assert.equal(oob.approved, false);
  assert.equal(oob.code, 'LUT_SPATIAL_BOUNDS_EXCEEDED');

  // Hysteresis deadband: maxFence=28, hysteresis=4 -> exit threshold=24mm
  const stillLocked = evaluateLut48(lut, {
    xMm: 0,
    yMm: 0,
    zMm: 0,
    velMmS: 100,
    accelMmS2: 100,
    fenceRadiusMm: 25.5,
    hasValidPermit: true,
    leaseInvariantValid: true,
    previousDegraded: true,
  });
  assert.equal(stillLocked.approved, false);
  assert.equal(stillLocked.code, 'LUT_FENCE_HYSTERESIS_LOCKED');

  const cleared = evaluateLut48(lut, {
    xMm: 0,
    yMm: 0,
    zMm: 0,
    velMmS: 100,
    accelMmS2: 100,
    fenceRadiusMm: 23.0,
    hasValidPermit: true,
    leaseInvariantValid: true,
    previousDegraded: true,
  });
  assert.equal(cleared.approved, true);
  assert.equal(cleared.degraded, false);
});

test('Kelvin-Voigt 120-node twin packs priority deltas after impulse and stays within 120-byte budget', () => {
  const cluster = createSpatialTwinCluster(999);
  assert.equal(cluster.nodeCount, SPATIAL_NODE_COUNT);
  applyExternalImpulse(cluster, 180);
  const metrics = stepSpatialTwinCluster(cluster, { dropPacket: false });
  assert.equal(cluster.wireFrame.byteLength, 120);
  assert.ok(cluster.activeUpdatesInFrame > 0 && cluster.activeUpdatesInFrame <= 16);
  assert.equal(metrics.status, 'Deterministic Sync');
});

test('all four automated chaos falsification scenarios pass deterministically', () => {
  const ids = ['burst_loss', 'latency_jitter', 'network_partition', 'packet_permutation'] as const;
  for (const id of ids) {
    const res = runFalsificationScenario(id);
    assert.equal(res.passed, true, `Expected falsification scenario ${id} to pass: ${res.summary}`);
    assert.equal(res.maxWireBytes, 120);
  }
});
