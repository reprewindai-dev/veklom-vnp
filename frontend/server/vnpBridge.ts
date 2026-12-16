export interface VerificationStackItem {
  section: string;
  status: string;
  backend?: string;
}

export interface UpstreamMethodology {
  methodology?: string;
  tagline?: string;
  verification_stack?: VerificationStackItem[];
}

export interface UpstreamTopologyEnvelope {
  topology?: {
    activeNodes?: number;
    expectedNodes?: number;
    registeredNodes?: number;
    [key: string]: unknown;
  };
}

export const FALLBACK_VERIFICATION_STACK: VerificationStackItem[] = [
  { section: 'Physical measurements', status: 'Disconnected' },
  { section: 'Signed telemetry', status: 'Disconnected' },
  { section: 'Route beacons', status: 'Disconnected' },
  { section: 'Robust scoring', status: 'Disconnected' },
  { section: 'x402 settlement evidence', status: 'Disconnected' },
  { section: 'PGL audit trails', status: 'Disconnected' },
  {
    section: 'Agent/runtime enforcement',
    status: 'Auth Required',
    backend: 'cappo-backend',
  },
];

export function normalizeBaseUrl(rawUrl: string | undefined, fallback = 'https://api.veklom.com'): string {
  const value = (rawUrl || fallback).trim();
  return value.replace(/\/+$/, '');
}

export function buildPublicVnpManifest(options: {
  byosUrl: string;
  methodology: UpstreamMethodology | null;
  topology: UpstreamTopologyEnvelope | null;
  now?: Date;
}) {
  const byosUrl = normalizeBaseUrl(options.byosUrl);
  const { methodology, topology } = options;
  const topologyState = topology?.topology ?? {};
  const generatedAt = (options.now ?? new Date()).toISOString();

  return {
    methodology_version: methodology?.methodology || 'VNP Methodology v1.0',
    methodology_url: 'https://veklom.com/vnp/methodology',
    data_mode: methodology && topology ? 'live' : 'partially_connected',
    tagline:
      methodology?.tagline ||
      'Cryptographic API telemetry for the machine-to-machine economy',
    verification_stack:
      methodology?.verification_stack && methodology.verification_stack.length > 0
        ? methodology.verification_stack
        : FALLBACK_VERIFICATION_STACK,
    evidence_endpoints: {
      methodology: `${byosUrl}/api/v1/vnp/methodology`,
      topology: `${byosUrl}/api/v1/beacon/topology`,
      x402_config: `${byosUrl}/api/v1/x402/config`,
    },
    topology: {
      active_nodes: topologyState.activeNodes ?? 0,
      expected_nodes: topologyState.expectedNodes ?? 0,
      registered_nodes: topologyState.registeredNodes ?? 0,
    },
    generated_at: generatedAt,
  };
}

export function buildFallbackTopologyResponse() {
  return {
    topology: {
      nodes: [],
      networkStatus: 'INSUFFICIENT_EVIDENCE',
      activeRegions: 0,
      regions: [],
      eventsLog: [
        'BYOS topology unavailable; no standalone region observations recorded.',
      ],
      ledgerFeed: [],
      totalSettledUsd: null,
      settlementEvidenceStatus: 'UNAVAILABLE',
      activeNodes: 0,
      expectedNodes: 5,
      registeredNodes: 0,
      isActiveStorm: false,
      safetyGuardActive: true,
      node_registry: 'Disconnected',
      securityLevel: 'VNP Methodology v1.0',
      features: {
        signed_probe_ingestion: 'NO_VERIFIED_OBSERVATIONS',
        node_heartbeats: 'Disconnected',
        vdf_time_lock: 'Methodology Target',
        zk_snark_ready: 'Methodology Target',
      },
    },
  };
}

export function buildFallbackX402Config(environmentMode = 'development') {
  return {
    enabled: false,
    missing_config: ['BYOS x402 config proxy unavailable'],
    environment_mode: environmentMode,
  };
}

export function buildProtocolManifest() {
  return {
    service: 'veklom-vnp',
    repo: 'reprewindai-dev/veklom-vnp',
    role: 'micro-stakes-engine',
    version: '2026.07',
    base_url: 'https://vnp.veklom.com',
    health: '/health',
    dependencies: '/health/dependencies',
    auth_mode: 'bearer',
    capabilities: [
      'vnp-staking',
      'sla-bonds',
      'settlement-evidence',
      'telemetry-scoring',
    ],
    links: {
      cappo: 'https://capi.veklom.com/protocol.json',
      ledger: 'https://ledger.veklom.com/protocol.json',
      interlink: 'https://interlink.veklom.com/protocol.json',
      core: 'https://api.veklom.com/protocol.json',
    },
    status: 'ok',
  };
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 5000,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
