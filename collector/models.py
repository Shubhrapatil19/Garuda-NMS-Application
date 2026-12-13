import math
import uuid
from datetime import datetime, timezone
from typing import Literal, Union, Dict, Any, Optional
from pydantic import BaseModel, Field, field_validator


class CanonicalNmsEvent(BaseModel):
    """
    Canonical Data Contract matching Telecom NMS Normalized Event Schema v1.4.0.
    Ensures zero poisoned/malformed records enter the Kafka streaming bus.
    """
    schema_version: str = Field(default="1.4.0", description="Data contract version")
    event_id: str = Field(default_factory=lambda: f"evt-{uuid.uuid4().hex[:12]}")
    device_id: str = Field(..., min_length=1, description="Canonical device identifier (e.g. cr01-nyc)")
    event_type: Literal["metric", "trap", "syslog", "heartbeat"]
    metric_name: str = Field(..., min_length=1, description="e.g. cpu_utilization, interface_utilization, interface_state")
    value: Union[float, int, str, bool]
    unit: str = Field(..., min_length=1, description="percent, megabits_per_sec, bytes, milliseconds, state")
    observed_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
        description="Strict UTC ISO-8601 timestamp with trailing Z"
    )
    source: Literal["snmp", "syslog", "telemetry", "netflow"] = "snmp"
    quality: Literal["valid", "quarantined", "malformed"] = "valid"
    metadata: Dict[str, Any] = Field(default_factory=dict)

    @field_validator("observed_at")
    @classmethod
    def validate_iso_timestamp(cls, v: str) -> str:
        try:
            dt = datetime.fromisoformat(v.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
        except Exception as e:
            raise ValueError(f"Timestamp '{v}' is not a valid ISO-8601 format: {e}")

    @field_validator("device_id")
    @classmethod
    def validate_device_id(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned or cleaned.lower() in ("null", "none", "unknown", "unknown-device", "???-unresolved"):
            raise ValueError("device_id cannot be null, unresolved, or empty")
        return cleaned

    @field_validator("value")
    @classmethod
    def validate_no_nan_or_inf(cls, v: Union[float, int, str, bool]) -> Union[float, int, str, bool]:
        if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
            raise ValueError("Numeric value cannot be NaN or Infinity")
        return v

    def to_json_str(self) -> str:
        return self.model_dump_json()


class QuarantineRecord(BaseModel):
    """Schema for rejected/malformed payloads routed to DLQ."""
    quarantined_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    )
    reason: str
    rejected_payload: Dict[str, Any]

    def to_json_str(self) -> str:
        return self.model_dump_json()
