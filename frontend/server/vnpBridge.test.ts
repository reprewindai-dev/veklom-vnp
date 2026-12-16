import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_VERIFICATION_STACK,
  buildFallbackTopologyResponse,
  buildFallbackX402Config,
  buildPublicVnpManifest,
  normalizeBaseUrl,
} from './vnpBridge';

test('normalizeBaseUrl strips trailing slashes and applies default', () => {
  assert.equal(normalizeBaseUrl('https://api.veklom.com///'), 'https://api.veklom.com');
  assert.equal(normalizeBaseUrl(undefined), 'https://api.veklom.com');
});

test('buildPublicVnpManifest preserves conservative fallback statuses when BYOS is unavailable', () => {
  const manifest = buildPublicVnpManifest({
    byosUrl: 'https://api.veklom.com/',
    methodology: null,
    topology: null,
    now: new Date('2026-11-29T00:00:00.000Z'),
  });

  assert.equal(manifest.data_mode, 'partially_connected');
  assert.equal(manifest.methodology_version, 'VNP Methodology v1.0');
  assert.deepEqual(manifest.verification_stack, FALLBACK_VERIFICATION_STACK);
  assert.deepEqual(manifest.topology, {
    active_nodes: 0,
    expected_nodes: 0,
    registered_nodes: 0,
  });
  assert.equal(manifest.generated_at, '2026-11-29T00:00:00.000Z');
});

test('buildPublicVnpManifest reports live mode and upstream counts when BYOS responds', () => {
  const liveStack = [{ section: 'Physical measurements', status: 'Connected' }];
  const manifest = buildPublicVnpManifest({
    byosUrl: 'https://api.veklom.com',
    methodology: {
      methodology: 'VNP Methodology v1.0',
      tagline: 'Live telemetry',
      verification_stack: liveStack,
    },
    topology: {
      topology: {
        activeNodes: 3,
        expectedNodes: 5,
        registeredNodes: 5,
      },
    },
  });

  assert.equal(manifest.data_mode, 'live');
  assert.deepEqual(manifest.verification_stack, liveStack);
  assert.deepEqual(manifest.topology, {
    active_nodes: 3,
    expected_nodes: 5,
    registered_nodes: 5,
  });
});

test('buildFallbackTopologyResponse never fabricates nodes or settlements', () => {
  const payload = buildFallbackTopologyResponse();
  assert.deepEqual(payload.topology.nodes, []);
  assert.equal(payload.topology.activeNodes, 0);
  assert.equal(payload.topology.expectedNodes, 5);
  assert.equal(payload.topology.totalSettledUsd, null);
  assert.equal(payload.topology.settlementEvidenceStatus, 'UNAVAILABLE');
  assert.equal(payload.topology.node_registry, 'Disconnected');
});

test('buildFallbackX402Config fails closed when BYOS config is unavailable', () => {
  const cfg = buildFallbackX402Config('development');
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.environment_mode, 'development');
});
