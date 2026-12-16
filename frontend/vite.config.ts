import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  buildFallbackTopologyResponse,
  buildFallbackX402Config,
  buildProtocolManifest,
  buildPublicVnpManifest,
  fetchJsonWithTimeout,
  normalizeBaseUrl,
  type UpstreamMethodology,
  type UpstreamTopologyEnvelope,
} from './server/vnpBridge.ts'
import { createControlPlaneStore } from './server/controlPlane.ts'

function sendJson(res: ServerResponse, statusCode: number, body: unknown) {
  res.statusCode = statusCode
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  return JSON.parse(raw) as Record<string, unknown>
}

function createVnpMiddleware() {
  const byosUrl = normalizeBaseUrl(
    process.env.VITE_BYOS_BACKEND_URL || process.env.BYOS_BACKEND_URL,
  )
  const vnpEnv = process.env.VNP_ENV || 'development'
  const controlPlane = createControlPlaneStore()

  return async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    const pathname = (req.url || '/').split('?')[0]
    const method = (req.method || 'GET').toUpperCase()

    if (method === 'GET' && pathname === '/api/vnp.json') {
      const [methodology, topology] = await Promise.all([
        fetchJsonWithTimeout<UpstreamMethodology>(`${byosUrl}/api/v1/vnp/methodology`),
        fetchJsonWithTimeout<UpstreamTopologyEnvelope>(`${byosUrl}/api/v1/beacon/topology`),
      ])
      sendJson(
        res,
        200,
        buildPublicVnpManifest({ byosUrl, methodology, topology }),
      )
      return
    }

    if (method === 'GET' && pathname === '/api/v1/beacon/topology') {
      const upstream = await fetchJsonWithTimeout<UpstreamTopologyEnvelope>(
        `${byosUrl}/api/v1/beacon/topology`,
      )
      sendJson(res, 200, upstream ?? buildFallbackTopologyResponse())
      return
    }

    if (method === 'GET' && pathname === '/api/v1/x402/config') {
      const upstream = await fetchJsonWithTimeout<Record<string, unknown>>(
        `${byosUrl}/api/v1/x402/config`,
      )
      sendJson(res, 200, upstream ?? buildFallbackX402Config(vnpEnv))
      return
    }

    if (method === 'GET' && pathname === '/api/v1/control/state') {
      sendJson(res, 200, controlPlane.getState())
      return
    }

    if (method === 'POST' && pathname === '/api/v1/control/providers') {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.registerProvider(body as Parameters<typeof controlPlane.registerProvider>[0])
        if (result.error) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 201, { provider: result.provider, state: controlPlane.getState() })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    if (method === 'POST' && pathname === '/api/v1/ingest/probe') {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.ingestProbeEvent(body as Parameters<typeof controlPlane.ingestProbeEvent>[0])
        if (result.error) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 201, {
          envelope: result.envelope,
          incident: result.incident ?? null,
          state: controlPlane.getState(),
        })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    if (method === 'POST' && pathname === '/api/v1/beacon/policy') {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.updateRoutePolicy(body as Parameters<typeof controlPlane.updateRoutePolicy>[0])
        if (result.error) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 200, { policy: result.policy, state: controlPlane.getState() })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    if (method === 'POST' && pathname === '/api/v1/ledger/entries') {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.appendLedgerEntry(body as Parameters<typeof controlPlane.appendLedgerEntry>[0])
        if (result.error) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 201, {
          entry: result.entry,
          balances: result.balances,
          state: controlPlane.getState(),
        })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    const incidentMatch = method === 'POST' ? pathname.match(/^\/api\/v1\/incidents\/([^/]+)\/transition$/) : null
    if (incidentMatch) {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.transitionIncident(
          incidentMatch[1],
          body.status as 'OPEN' | 'INVESTIGATING' | 'CHALLENGED' | 'RESOLVED',
          String(body.rationale ?? ''),
        )
        if (result.error) {
          sendJson(res, 404, { error: result.error })
          return
        }
        sendJson(res, 200, { incident: result.incident, state: controlPlane.getState() })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    if (method === 'POST' && pathname === '/api/v1/control/users') {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.createUser(body as Parameters<typeof controlPlane.createUser>[0])
        if (result.error) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 201, { user: result.user, state: controlPlane.getState() })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    const userRoleMatch = method === 'POST' ? pathname.match(/^\/api\/v1\/control\/users\/([^/]+)\/role$/) : null
    if (userRoleMatch) {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.updateUserRole(
          userRoleMatch[1],
          body.role as Parameters<typeof controlPlane.updateUserRole>[1],
        )
        if (result.error) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 200, { user: result.user, state: controlPlane.getState() })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    if (method === 'POST' && pathname === '/api/v1/transactions') {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.createTransaction(
          body as Parameters<typeof controlPlane.createTransaction>[0],
        )
        if (result.error) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 201, { transaction: result.transaction, state: controlPlane.getState() })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    const txStatusMatch = method === 'POST' ? pathname.match(/^\/api\/v1\/transactions\/([^/]+)\/status$/) : null
    if (txStatusMatch) {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.transitionTransaction(
          txStatusMatch[1],
          body.status as Parameters<typeof controlPlane.transitionTransaction>[1],
        )
        if (result.error) {
          sendJson(res, 400, { error: result.error })
          return
        }
        sendJson(res, 200, { transaction: result.transaction, state: controlPlane.getState() })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    if (method === 'POST' && pathname === '/api/v1/spatial/lut-evaluate') {
      try {
        const body = await readJsonBody(req)
        const result = controlPlane.evaluateSpatialLutTransition(
          body as Parameters<typeof controlPlane.evaluateSpatialLutTransition>[0],
        )
        sendJson(res, result.statusCode, {
          evaluation: result.evaluation,
          permitId: result.permitId,
          replayed: result.replayed,
          consumedPermitsCount: result.consumedPermitsCount,
          state: controlPlane.getState(),
        })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    if (method === 'POST' && pathname === '/api/v1/spatial/falsification') {
      try {
        const body = await readJsonBody(req)
        const scenario = String(body.scenario ?? 'all')
        const allowed = ['all', 'burst_loss', 'latency_jitter', 'network_partition', 'packet_permutation']
        if (!allowed.includes(scenario)) {
          sendJson(res, 400, { error: 'Unknown falsification scenario.' })
          return
        }
        const result = controlPlane.runSpatialFalsification(
          scenario as Parameters<typeof controlPlane.runSpatialFalsification>[0],
        )
        sendJson(res, 200, {
          results: result.results,
          allPassed: result.allPassed,
          state: controlPlane.getState(),
        })
      } catch {
        sendJson(res, 400, { error: 'Invalid JSON request body.' })
      }
      return
    }

    if (method === 'GET' && pathname === '/health') {
      sendJson(res, 200, {
        status: 'healthy',
        service: 'veklom-vnp',
        timestamp: new Date().toISOString(),
      })
      return
    }

    if (method === 'GET' && pathname === '/ready') {
      sendJson(res, 200, {
        ready: true,
        database: 'disconnected',
        timestamp: new Date().toISOString(),
      })
      return
    }

    if (method === 'GET' && pathname === '/protocol.json') {
      sendJson(res, 200, buildProtocolManifest())
      return
    }

    next()
  }
}

function vnpBridgePlugin(): Plugin {
  const middleware = createVnpMiddleware()
  return {
    name: 'veklom-vnp-bridge',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), vnpBridgePlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    proxy: {
      '/api/v1': {
        target: process.env.VITE_BYOS_BACKEND_URL || 'https://api.veklom.com',
        changeOrigin: true,
      },
      '/v1': {
        target: process.env.VITE_CAPPO_BACKEND_URL || 'https://capi.veklom.com',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
})
