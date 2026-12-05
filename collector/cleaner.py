"""
===============================================================================
Data Cleaning & Normalization Pipeline for TelcoPulse NMS
===============================================================================
Role:
  1. Ingests raw SNMP/Syslog values.
  2. Strips vendor-specific quirks, non-printable characters, trailing spaces.
  3. Sanitizes and normalizes metrics (coerces types, bounds checks 0.0 - 100.0%).
  4. Validates canonical JSON contract using Pydantic v2.
  5. Implements Quarantine / Dead-Letter Queue (DLQ) if record is corrupt (Scenario D).
===============================================================================
"""

import re
import json
import logging
from datetime import datetime, timezone
from typing import Tuple, Optional, Any, Dict
from pydantic import ValidationError

from models import CanonicalNmsEvent

logger = logging.getLogger("DataCleaner")

# In-memory IP-to-Hostname canonical resolution map
# (Can be synchronized with PostgreSQL device_inventory table)
IP_TO_CANONICAL_DEVICE = {
    "10.240.1.1": "cr01-nyc",
    "10.240.4.15": "sw04-tor",
    "127.0.0.1": "lab-sim-01"
}

QUARANTINE_LOG_FILE = "quarantine_dlq.jsonl"


class DataCleaningPipeline:
    @staticmethod
    def clean_string(raw_val: Any) -> str:
        """Strips non-printable control characters, null bytes, and trailing spaces."""
        if raw_val is None:
            return ""
        if isinstance(raw_val, bytes):
            try:
                raw_val = raw_val.decode("utf-8", errors="ignore")
            except Exception:
                raw_val = str(raw_val)
        cleaned = str(raw_val).strip()
        # Remove ASCII control characters (0-31 and 127)
        cleaned = re.sub(r"[\x00-\x1f\x7f]", "", cleaned)
        return cleaned

    @staticmethod
    def clean_interface_name(raw_name: Any) -> str:
        """Standardizes abbreviated Cisco/Juniper interface names to canonical format."""
        name = DataCleaningPipeline.clean_string(raw_name)
        # Normalize common abbreviations: e.g. Gi0/1 -> GigabitEthernet0/1, Te0/0/0/1 -> TenGigE0/0/0/1
        name = re.sub(r"^Gi([0-9/]+)", r"GigabitEthernet\1", name, flags=re.IGNORECASE)
        name = re.sub(r"^Te([0-9/]+)", r"TenGigE\1", name, flags=re.IGNORECASE)
        name = re.sub(r"^Fa([0-9/]+)", r"FastEthernet\1", name, flags=re.IGNORECASE)
        return name

    @staticmethod
    def resolve_canonical_device_id(raw_device: str, source_ip: Optional[str] = None) -> str:
        """Converts raw IP address or unmapped hostname to canonical inventory ID."""
        cleaned = DataCleaningPipeline.clean_string(raw_device)
        if source_ip and source_ip in IP_TO_CANONICAL_DEVICE:
            return IP_TO_CANONICAL_DEVICE[source_ip]
        if cleaned in IP_TO_CANONICAL_DEVICE:
            return IP_TO_CANONICAL_DEVICE[cleaned]
        return cleaned if cleaned else "unknown-device"

    @staticmethod
    def sanitize_percentage(raw_val: Any) -> Optional[float]:
        """Safely parses a percentage metric (CPU, Memory, Utilization) and clamps to 0.0 - 100.0%."""
        try:
            val = float(raw_val)
            # Bound checking
            return max(0.0, min(100.0, round(val, 2)))
        except (ValueError, TypeError):
            return None

    @classmethod
    def clean_and_validate(
        cls,
        raw_device: str,
        event_type: str,
        metric_name: str,
        raw_value: Any,
        unit: str,
        source: str = "snmp",
        source_ip: Optional[str] = None,
        extra_metadata: Optional[Dict[str, Any]] = None
    ) -> Tuple[Optional[CanonicalNmsEvent], bool, Optional[str]]:
        """
        Main Pipeline Entrypoint:
        1. Cleans fields.
        2. Validates against Canonical JSON Schema.
        3. If valid -> returns (CanonicalNmsEvent, True, None).
        4. If malformed -> routes to Quarantine DLQ, returns (None, False, error_msg).
        """
        # Step 1: Clean fields
        cleaned_device_id = cls.resolve_canonical_device_id(raw_device, source_ip)
        cleaned_metric_name = cls.clean_string(metric_name).lower()
        cleaned_unit = cls.clean_string(unit).lower()

        # Step 2: Metric-specific type sanitization
        cleaned_value = raw_value
        if cleaned_unit in ("percent", "%"):
            cleaned_value = cls.sanitize_percentage(raw_value)
            if cleaned_value is None:
                err_msg = f"Value '{raw_value}' could not be coerced to a valid percentage float"
                cls._quarantine_record({"raw_device": raw_device, "metric": metric_name, "raw_val": str(raw_value)}, err_msg)
                return None, False, err_msg

        # Metadata hygiene
        metadata = extra_metadata.copy() if extra_metadata else {}
        if source_ip:
            metadata["source_ip"] = source_ip
        if "interface" in metadata:
            metadata["interface"] = cls.clean_interface_name(metadata["interface"])

        # Current UTC ISO-8601 Timestamp
        observed_at_str = datetime.now(timezone.utc).isoformat()

        # Step 3: Pydantic Schema Validation (The Contract Enforcer)
        try:
            canonical_event = CanonicalNmsEvent(
                device_id=cleaned_device_id,
                event_type=event_type,
                metric_name=cleaned_metric_name,
                value=cleaned_value,
                unit=cleaned_unit,
                observed_at=observed_at_str,
                source=source,
                quality="valid",
                metadata=metadata
            )
            return canonical_event, True, None

        except ValidationError as val_err:
            # Step 4: Scenario D (Quarantine Poison Pill / Malformed Data)
            err_msg = f"Pydantic Validation Error: {val_err.errors()}"
            logger.error(f"[QUARANTINE DLQ] Schema violation on device '{raw_device}': {err_msg}")
            
            raw_payload = {
                "raw_device": raw_device,
                "event_type": event_type,
                "metric_name": metric_name,
                "raw_value": str(raw_value),
                "unit": unit,
                "source_ip": source_ip
            }
            cls._quarantine_record(raw_payload, err_msg)
            return None, False, err_msg

    @staticmethod
    def _quarantine_record(raw_payload: Dict[str, Any], reason: str):
        """Appends quarantined payload to a local Dead-Letter Queue (DLQ) file for audit."""
        quarantine_entry = {
            "quarantined_at": datetime.now(timezone.utc).isoformat(),
            "reason": reason,
            "rejected_payload": raw_payload
        }
        try:
            with open(QUARANTINE_LOG_FILE, "a", encoding="utf-8") as f:
                f.write(json.dumps(quarantine_entry) + "\n")
        except Exception as e:
            logger.error(f"Failed to append to quarantine DLQ file: {e}")

