from fastapi import APIRouter
from datetime import datetime, timezone
from typing import Any, Dict

router = APIRouter(tags=["protocol"])

@router.get("/protocol.json")
def get_protocol() -> Dict[str, Any]:
    return {
        "service": "veklom-vnp",
        "repo": "reprewindai-dev/veklom-vnp",
        "role": "micro-stakes-engine",
        "version": "2026.07",
        "base_url": "https://vnp.veklom.com",
        "health": "/health",
        "dependencies": "/health/dependencies",
        "auth_mode": "bearer",
        "capabilities": ["vnp-staking", "sla-bonds", "settlement-evidence", "telemetry-scoring"],
        "links": {
            "cappo": "https://capi.veklom.com/protocol.json",
            "ledger": "https://ledger.veklom.com/protocol.json",
            "interlink": "https://interlink.veklom.com/protocol.json",
            "core": "https://api.veklom.com/protocol.json"
        },
        "status": "ok"
    }

@router.post("/protocol/introspect")
def introspect_protocol(payload: dict) -> dict:
    return {
        "status": "ok",
        "matched_capabilities": ["vnp-staking", "sla-bonds", "settlement-evidence", "telemetry-scoring"],
        "routing_info": {"base_url": "https://vnp.veklom.com"}
    }

@router.get("/health")
def healthcheck() -> dict:
    return {
        "status": "healthy",
        "service": "veklom-vnp",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

@router.get("/health/dependencies")
async def health_dependencies() -> dict:
    return {
        "status": "degraded",
        "reason": "dependency health endpoint not fully wired yet"
    }
