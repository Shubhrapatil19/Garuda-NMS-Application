import uuid
from datetime import datetime, timezone
from typing import Literal, Union, Dict, Any, Optional
from pydantic import BaseModel, Field, field_validator

class CanonicalNmsEvent(BaseModel):
    """
    Canonical Data Contract matching Telecom NMS Normalized Event Schema v1.4.0.
    Ensures zero poisoned/malformed records enter the Kafka streaming bus.
    """
    event_id: str = Field(default_factory=lambda: f"evt-{uuid.uuid4().hex[:12]}")
    device_id: str = Field(..., min_length=1, description="Canonical device identifier (e.g. cr01-nyc)")
    event_type: Literal["metric", "trap", "syslog", "heartbeat"]
    metric_name: str = Field(..., min_length=1, description="e.g. cpu_utilization, interface_utilization, link_state")
    value: Union[float, int, str, bool]
    unit: str = Field(..., description="percent, megabits_per_sec, bytes, milliseconds, state")
    observed_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat(),
        description="ISO-8601 UTC timestamp"
    )
    source: Literal["snmp", "syslog", "telemetry", "netflow"] = "snmp"
    quality: Literal["valid", "quarantined", "malformed"] = "valid"
    metadata: Optional[Dict[str, Any]] = Field(default_factory=dict)

    @field_validator("observed_at")
    @classmethod
    def validate_iso_timestamp(cls, v: str) -> str:
        try:
            # Validate that string is a legitimate ISO-8601 timestamp
            datetime.fromisoformat(v.replace("Z", "+00:00"))
            return v
        except Exception as e:
            raise ValueError(f"Timestamp '{v}' is not a valid ISO-8601 format: {e}")

    @field_validator("device_id")
    @classmethod
    def validate_device_id(cls, v: str) -> str:
        if not v or v.lower() in ("null", "none", "unknown", "???-unresolved"):
            raise ValueError("device_id cannot be null, unresolved, or empty")
        return v

    def to_json_str(self) -> str:
        return self.model_dump_json()

