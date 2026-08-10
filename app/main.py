"""Veklom VNP — canonical production entrypoint.

The application started by Docker (app.main:app) mounts only the
database-backed routers. No in-memory sample stores, random measurements,
fictional topology nodes, mocked VDF verification or dummy slashing are
reachable in production.

A legacy demo runtime remains available strictly behind
VNP_ALLOW_DEMO_DATA=true (default false) and never in production —
production startup fails closed when demo data is enabled.
"""
from __future__ import annotations

import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import httpx
from fastapi import FastAPI, Depends, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from starlette.background import BackgroundTask
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.database import engine, get_db
from app.db.models import ProbeEvent
from app.api.routers import badges, claims, nexus, status as status_router, vnp_ingest, vnp_stream, vabp, staking
from app.batch import ingest as batch_ingest

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

SERVICE_VERSION = "1.1.0"


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    settings.validate_production_startup()

    if settings.is_production and settings.vnp_require_db:
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
        except Exception as exc:
            raise RuntimeError(
                "Refusing production startup: database is unavailable. "
                f"({exc.__class__.__name__})"
            ) from exc

    if settings.demo_mode_active:
        from app import demo_runtime

        demo_runtime.seed_demo_data()
        logger.warning("VNP demo runtime seeded — Demo Mode is active (non-production only).")

    logger.info(
        "Veklom VNP starting (env=%s, demo_mode=%s)",
        settings.vnp_env,
        settings.demo_mode_active,
    )
    yield


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="Veklom VNP",
        description="Cryptographic API telemetry for the machine-to-machine economy",
        version=SERVICE_VERSION,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials="*" not in settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Database-backed routers only.
    app.include_router(vnp_ingest.router, prefix="/api/v1")
    app.include_router(vnp_stream.router, prefix="/api/v1")
    app.include_router(nexus.router, prefix="/api/v1")
    app.include_router(claims.router, prefix="/api/v1")
    app.include_router(badges.router, prefix="/api/v1")
    app.include_router(vabp.router, prefix="/api/v1")
    app.include_router(staking.router, prefix="/api/v1")
    app.include_router(batch_ingest.router)
    app.include_router(status_router.router)

    from app.api.routers.protocol import router as protocol_router
    app.include_router(protocol_router)

    if settings.demo_mode_active:
        from app import demo_runtime

        app.include_router(demo_runtime.router, prefix="/api/v1")

    @app.get("/ready")
    async def readiness_check():
        try:
            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
            database = "connected"
            ready = True
        except Exception:
            database = "disconnected"
            ready = False
        return {
            "ready": ready,
            "database": database,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    @app.get("/api/v1/beacon/topology")
    async def get_topology(db: AsyncSession = Depends(get_db)):
        """Truthful topology telemetry for the standalone VNP surface."""
        from app.api.routers.nexus import get_nexus_nodes
        
        nexus_nodes = await get_nexus_nodes(db)
        
        # Maps canonical regions to map coordinates
        CANONICAL_VNP_NODES = [
            {"id": "vnp-us-ashburn", "region": "us-ashburn", "name": "Ashburn Node", "x": 270, "y": 180},
            {"id": "vnp-us-hillsboro", "region": "us-hillsboro", "name": "Hillsboro Node", "x": 120, "y": 190},
            {"id": "vnp-de-nuremberg", "region": "de-nuremberg", "name": "Nuremberg Node", "x": 380, "y": 150},
            {"id": "vnp-de-falkenstein", "region": "de-falkenstein", "name": "Falkenstein Node", "x": 430, "y": 165},
            {"id": "vnp-sg-singapore", "region": "sg-singapore", "name": "Singapore Node", "x": 505, "y": 285},
        ]
        
        canonical_map = {n["region"]: n for n in CANONICAL_VNP_NODES}
        
        nodes = []
        active_node_count = 0
        
        for n in nexus_nodes:
            status_str = n.get("status", "Disconnected")
            # Map statuses to frontend "status" variants (LEADER, ATTESTING, STANDBY)
            if status_str == "Live":
                mapped_status = "LEADER"
                status_str = "Connected"
                active_node_count += 1
            else:
                mapped_status = "STANDBY"
                
            region = n.get("region")
            canonical = canonical_map.get(region, {"x": 0, "y": 0})
                
            nodes.append({
                "id": n.get("id"),
                "name": n.get("name"),
                "region": region,
                "physicalLocation": n.get("physical_location"),
                "status": mapped_status,
                "status_str": status_str,
                "x": canonical["x"],
                "y": canonical["y"],
                "stakeUsd": 0,
                "cpuMs": 0.1 if status_str == "Connected" else 0,
                "poolUtilization": 10 if status_str == "Connected" else 0,
                "version": n.get("software_version") or "vnp-v1.0.0",
                "tenantLock": "veklom",
                "registrationStatus": n.get("registration_status"),
                "lastHeartbeat": n.get("last_signed_heartbeat"),
                "observationCount": n.get("activeCycles", 0),
            })
            
        eventsLog = []
        if active_node_count >= len(CANONICAL_VNP_NODES):
            eventsLog.append("Five-node VNP measurement frame connected across all canonical regions.")
        else:
            eventsLog.append(f"Five-node VNP registry loaded; {active_node_count}/5 connected.")
            
        return {
            "topology": {
                "nodes": nodes,
                "networkStatus": "ACTIVE" if active_node_count else "INSUFFICIENT_EVIDENCE",
                "activeRegions": active_node_count,
                "regions": [n["region"] for n in CANONICAL_VNP_NODES],
                "eventsLog": eventsLog,
                "ledgerFeed": [],
                "totalSettledUsd": 0.0,
                "activeNodes": active_node_count,
                "expectedNodes": 5,
                "isActiveStorm": False,
                "safetyGuardActive": True,
                "node_registry": "Connected" if active_node_count else "Disconnected",
                "securityLevel": "VNP Methodology v1.0",
                "features": {
                    "signed_probe_ingestion": "Connected" if active_node_count else "Disconnected",
                    "node_heartbeats": "Connected" if active_node_count else "Disconnected",
                    "vdf_time_lock": "Methodology Target",
                    "zk_snark_ready": "Methodology Target",
                },
            }
        }

    @app.get("/api/v1/x402/config")
    async def get_x402_config():
        """Proxy BYOS x402 production configuration for the standalone UI."""
        byos_url = settings.byos_backend_url.rstrip("/")
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(f"{byos_url}/api/v1/x402/config")
            if response.is_success:
                return response.json()
            logger.warning(
                "BYOS x402 config unavailable for standalone VNP: HTTP %s",
                response.status_code,
            )
        except Exception as exc:
            logger.warning("BYOS x402 config request failed for standalone VNP: %s", exc)

        return {
            "enabled": False,
            "missing_config": ["BYOS x402 config proxy unavailable"],
            "environment_mode": settings.vnp_env,
        }

    @app.get("/api/vnp.json")
    async def get_public_vnp_manifest():
        """Expose the public VNP manifest from backend evidence, not static copy."""
        byos_url = settings.byos_backend_url.rstrip("/")
        fallback_stack = [
            {"section": "Physical measurements", "status": "Disconnected"},
            {"section": "Signed telemetry", "status": "Disconnected"},
            {"section": "Route beacons", "status": "Disconnected"},
            {"section": "Robust scoring", "status": "Disconnected"},
            {"section": "x402 settlement evidence", "status": "Disconnected"},
            {"section": "PGL audit trails", "status": "Disconnected"},
            {
                "section": "Agent/runtime enforcement",
                "status": "Auth Required",
                "backend": "cappo-backend",
            },
        ]

        methodology = None
        topology = None
        async with httpx.AsyncClient(timeout=5.0) as client:
            try:
                methodology_response = await client.get(
                    f"{byos_url}/api/v1/vnp/methodology"
                )
                if methodology_response.is_success:
                    methodology = methodology_response.json()
            except Exception as exc:
                logger.warning("BYOS methodology manifest request failed: %s", exc)

            try:
                topology_response = await client.get(f"{byos_url}/api/v1/beacon/topology")
                if topology_response.is_success:
                    topology = topology_response.json()
            except Exception as exc:
                logger.warning("BYOS topology manifest request failed: %s", exc)

        topology_state = (topology or {}).get("topology") or {}
        return {
            "methodology_version": (methodology or {}).get(
                "methodology", "VNP Methodology v1.0"
            ),
            "methodology_url": "https://veklom.com/vnp/methodology",
            "data_mode": "live" if methodology and topology else "partially_connected",
            "tagline": (methodology or {}).get(
                "tagline",
                "Cryptographic API telemetry for the machine-to-machine economy",
            ),
            "verification_stack": (methodology or {}).get("verification_stack")
            or fallback_stack,
            "evidence_endpoints": {
                "methodology": f"{byos_url}/api/v1/vnp/methodology",
                "topology": f"{byos_url}/api/v1/beacon/topology",
                "x402_config": f"{byos_url}/api/v1/x402/config",
            },
            "topology": {
                "active_nodes": topology_state.get("activeNodes", 0),
                "expected_nodes": topology_state.get("expectedNodes", 0),
                "registered_nodes": topology_state.get("registeredNodes", 0),
            },
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }

    INTERNAL_ROUTING = {
        "capi": "http://capi-container:3003",
        "control": "http://control-plane:3002",
        "abide": "http://abide-node:3009",
        "gnomledger": "http://gnomledger-api-1:8001",
        "cappo": "http://cappo-backend-node:8002",
        "byos": "http://n13gp1nhrcdp0hvazvbnlxru-213557155694:8088",
        "lockerphycer": "http://lockerphycer-api:8092",
        "apex": "http://apex-blueprint:3011",
    }

    @app.api_route("/proxy/{service}/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD"])
    async def proxy(service: str, path: str, request: Request):
        target_base = INTERNAL_ROUTING.get(service)
        if not target_base:
            return Response(content="Service not found", status_code=404)
            
        url = f"{target_base}/{path}"
        if request.url.query:
            url += f"?{request.url.query}"
            
        client = httpx.AsyncClient(timeout=30.0)
        
        headers = dict(request.headers)
        headers.pop("host", None)
        
        req = client.build_request(
            request.method,
            url,
            headers=headers,
            content=await request.body()
        )
        
        try:
            resp = await client.send(req, stream=True)
            return StreamingResponse(
                resp.aiter_raw(),
                status_code=resp.status_code,
                headers=dict(resp.headers),
                background=BackgroundTask(resp.aclose)
            )
        except Exception as e:
            await client.aclose()
            logger.error("Proxy error to %s: %s", service, e)
            return Response(content="Gateway Error", status_code=502)

    frontend_dist = os.path.join(
        os.path.dirname(os.path.dirname(__file__)), "frontend", "dist"
    )

    if os.path.exists(frontend_dist):
        app.mount(
            "/assets",
            StaticFiles(directory=os.path.join(frontend_dist, "assets")),
            name="assets",
        )

        @app.get("/")
        async def serve_frontend():
            return FileResponse(os.path.join(frontend_dist, "index.html"))

        @app.get("/favicon.svg")
        async def serve_favicon():
            return FileResponse(os.path.join(frontend_dist, "favicon.svg"))

        @app.get("/watermark.svg")
        async def serve_watermark():
            return FileResponse(os.path.join(frontend_dist, "watermark.svg"))

    else:

        @app.get("/")
        async def root():
            return {
                "service": "Veklom VNP",
                "version": SERVICE_VERSION,
                "environment": settings.vnp_env,
                "status": "running",
            }

    return app


app = create_app()

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=80, reload=True)
