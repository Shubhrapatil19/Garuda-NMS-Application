"""
===============================================================================
Data Cleaning & Normalization Pipeline for Garuda NMS
===============================================================================
Role:
  1. Ingests raw SNMP/Syslog/Trap values.
  2. Strips vendor-specific quirks, non-printable characters, trailing spaces.
  3. Sanitizes and normalizes metrics (rejects NaN/Inf, clamps percentages 0-100%).
  4. Resolves source IPs to canonical device IDs from configured inventory.
  5. Validates canonical JSON contract using Pydantic v2.
  6. Quarantines malformed records to local DLQ + optional Kafka DLQ topic.
===============================================================================
"""

import re
import math
import logging
from datetime import datetime, timezone
from typing import Tuple, Optional, Any, Dict, List, Callable
from pydantic import ValidationError

from config import DEVICES_INVENTORY, QUARANTINE_LOG_FILE
from models import CanonicalNmsEvent, QuarantineRecord
from metrics import METRICS

logger = logging.getLogger("DataCleaner")

# Baseline IP-to-Hostname canonical resolution map, dynamically extended from inventory
IP_TO_CANONICAL_DEVICE: Dict[str, str] = {
    "10.240.1.1": "cr01-nyc",
    "10.240.4.15": "sw04-tor",
    "127.0.0.1": "lab-sim-01",
}


def sync_ip_inventory_map(devices: List[Dict[str, Any]]):
    """Synchronizes IP-to-canonical-device lookup table with active inventory."""
    for dev in devices:
        ip = str(dev.get("ip", "")).strip()
        dev_id = str(dev.get("device_id", "")).strip()
        if ip and dev_id and ip not in IP_TO_CANONICAL_DEVICE:
            IP_TO_CANONICAL_DEVICE[ip] = dev_id


sync_ip_inventory_map(DEVICES_INVENTORY)


class DataCleaningPipeline:
    # Optional hook invoked whenever a payload is quarantined (e.g. publish to Kafka DLQ topic)
    _dlq_callback: Optional[Callable[[QuarantineRecord], None]] = None

    @classmethod
    def set_dlq_callback(cls, callback: Optional[Callable[[QuarantineRecord], None]]):
        cls._dlq_callback = callback

    @staticmethod
    def clean_string(raw_val: Any) -> str:
        """Strips non-printable control characters, null bytes, and trailing spaces."""
        if raw_val is None:
            return ""
        if isinstance(raw_val, bytes):
            raw_val = raw_val.decode("utf-8", errors="ignore")
        cleaned = str(raw_val).strip()
        cleaned = re.sub(r"[\x00-\x1f\x7f]", "", cleaned)
        return cleaned

    @staticmethod
    def clean_interface_name(raw_name: Any) -> str:
        """Standardizes abbreviated Cisco/Juniper interface names to canonical format."""
        name = DataCleaningPipeline.clean_string(raw_name)
        name = re.sub(r"^Gi([0-9/]+)", r"GigabitEthernet\1", name, flags=re.IGNORECASE)
        name = re.sub(r"^Te([0-9/]+)", r"TenGigE\1", name, flags=re.IGNORECASE)
        name = re.sub(r"^Fa([0-9/]+)", r"FastEthernet\1", name, flags=re.IGNORECASE)
        name = re.sub(r"^Hu([0-9/]+)", r"HundredGigE\1", name, flags=re.IGNORECASE)
        return name

    @staticmethod
    def resolve_canonical_device_id(raw_device: str, source_ip: Optional[str] = None) -> str:
        """Converts raw IP address or unmapped hostname to canonical inventory ID."""
        cleaned = DataCleaningPipeline.clean_string(raw_device)
        if cleaned and cleaned not in IP_TO_CANONICAL_DEVICE:
            return cleaned
        if source_ip and source_ip in IP_TO_CANONICAL_DEVICE:
            return IP_TO_CANONICAL_DEVICE[source_ip]
        if cleaned in IP_TO_CANONICAL_DEVICE:
            return IP_TO_CANONICAL_DEVICE[cleaned]
        return cleaned if cleaned else "unknown-device"

    @staticmethod
    def sanitize_percentage(raw_val: Any) -> Optional[float]:
        """Safely parses a percentage metric and clamps to 0.0 - 100.0%, rejecting NaN/Inf."""
        try:
            val = float(raw_val)
            if math.isnan(val) or math.isinf(val):
                return None
            return max(0.0, min(100.0, round(val, 2)))
        except (ValueError, TypeError):
            return None

    @staticmethod
    def sanitize_float(raw_val: Any) -> Optional[float]:
        """Safely parses a numeric metric, rejecting NaN/Inf."""
        try:
            val = float(raw_val)
            if math.isnan(val) or math.isinf(val):
                return None
            return round(val, 4)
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
        extra_metadata: Optional[Dict[str, Any]] = None,
        observed_at: Optional[str] = None,
    ) -> Tuple[Optional[CanonicalNmsEvent], bool, Optional[str]]:
        """
        Main Pipeline Entrypoint:
        1. Cleans fields.
        2. Validates against Canonical JSON Schema.
        3. If valid -> returns (CanonicalNmsEvent, True, None).
        4. If malformed -> routes to Quarantine DLQ, returns (None, False, error_msg).
        """
        METRICS.events_ingested += 1

        cleaned_device_id = cls.resolve_canonical_device_id(raw_device, source_ip)
        cleaned_metric_name = cls.clean_string(metric_name).lower().replace(" ", "_")
        cleaned_unit = cls.clean_string(unit).lower()

        cleaned_value: Any = raw_value
        if cleaned_unit in ("percent", "%"):
            cleaned_unit = "percent"
            cleaned_value = cls.sanitize_percentage(raw_value)
            if cleaned_value is None:
                err_msg = f"Value '{raw_value}' could not be coerced to a valid percentage float"
                cls._quarantine_record(
                    {"raw_device": str(raw_device), "metric": str(metric_name), "raw_val": str(raw_value), "source_ip": source_ip},
                    err_msg,
                )
                return None, False, err_msg
        elif cleaned_unit in ("milliseconds", "ms", "megabits_per_sec", "bytes"):
            cleaned_value = cls.sanitize_float(raw_value)
            if cleaned_value is None:
                err_msg = f"Value '{raw_value}' could not be coerced to a valid numeric float"
                cls._quarantine_record(
                    {"raw_device": str(raw_device), "metric": str(metric_name), "raw_val": str(raw_value), "source_ip": source_ip},
                    err_msg,
                )
                return None, False, err_msg
        elif isinstance(raw_value, bytes):
            cleaned_value = cls.clean_string(raw_value)

        metadata = extra_metadata.copy() if extra_metadata else {}
        if source_ip:
            metadata["source_ip"] = source_ip
        if "interface" in metadata:
            metadata["interface"] = cls.clean_interface_name(metadata["interface"])

        observed_at_str = observed_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")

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
                metadata=metadata,
            )
            METRICS.events_cleaned += 1
            return canonical_event, True, None

        except ValidationError as val_err:
            err_msg = f"Pydantic Validation Error: {val_err.errors()}"
            logger.error(f"[QUARANTINE DLQ] Schema violation on device '{raw_device}': {err_msg}")
            raw_payload = {
                "raw_device": str(raw_device),
                "event_type": str(event_type),
                "metric_name": str(metric_name),
                "raw_value": str(raw_value),
                "unit": str(unit),
                "source_ip": source_ip,
            }
            cls._quarantine_record(raw_payload, err_msg)
            return None, False, err_msg

    @classmethod
    def quarantine_raw_packet(cls, raw_payload: Dict[str, Any], reason: str):
        """Public helper for quarantining unparseable UDP/SNMP packets directly."""
        METRICS.events_ingested += 1
        cls._quarantine_record(raw_payload, reason)

    @classmethod
    def _quarantine_record(cls, raw_payload: Dict[str, Any], reason: str):
        """Appends quarantined payload to local DLQ file and invokes DLQ callback if registered."""
        METRICS.events_quarantined += 1
        record = QuarantineRecord(reason=reason, rejected_payload=raw_payload)
        try:
            with open(QUARANTINE_LOG_FILE, "a", encoding="utf-8") as f:
                f.write(record.to_json_str() + "\n")
        except Exception as e:
            logger.error(f"Failed to append to quarantine DLQ file: {e}")

        if cls._dlq_callback:
            try:
                cls._dlq_callback(record)
            except Exception as e:
                logger.debug(f"DLQ callback error: {e}")
