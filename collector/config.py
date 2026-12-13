import os
import json
import logging
from pathlib import Path
from typing import List, Dict, Any
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger("CollectorConfig")

# ------------------------------------------------------------------------------
# Kafka Cluster & Topic Configuration
# ------------------------------------------------------------------------------
KAFKA_BOOTSTRAP_SERVERS = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "127.0.0.1:9092")
KAFKA_TOPIC_METRICS = os.getenv("KAFKA_TOPIC_METRICS", "nms.normalized.metrics")
KAFKA_TOPIC_EVENTS = os.getenv("KAFKA_TOPIC_EVENTS", "nms.normalized.events")
KAFKA_TOPIC_RAW = os.getenv("KAFKA_TOPIC_RAW", "nms.raw.events")
KAFKA_TOPIC_DLQ = os.getenv("KAFKA_TOPIC_DLQ", "nms.dlq.events")
KAFKA_COMPRESSION_TYPE = os.getenv("KAFKA_COMPRESSION_TYPE", "gzip")
PUBLISH_DLQ_TO_KAFKA = os.getenv("PUBLISH_DLQ_TO_KAFKA", "true").lower() in ("1", "true", "yes")

# ------------------------------------------------------------------------------
# SNMP Polling, Concurrency & Trap Configuration
# ------------------------------------------------------------------------------
SNMP_POLL_INTERVAL_SECONDS = int(os.getenv("SNMP_POLL_INTERVAL", "10"))
SNMP_TIMEOUT_SECONDS = float(os.getenv("SNMP_TIMEOUT_SECONDS", "2.0"))
SNMP_RETRIES = int(os.getenv("SNMP_RETRIES", "1"))
SNMP_TRAP_PORT = int(os.getenv("SNMP_TRAP_PORT", "162"))
MAX_CONCURRENT_POLLS = int(os.getenv("MAX_CONCURRENT_POLLS", "25"))

# ------------------------------------------------------------------------------
# Local Resilience & Observability Settings
# ------------------------------------------------------------------------------
SPOOL_FILE = os.getenv("SPOOL_FILE", "spool_buffer.jsonl")
MAX_SPOOL_BYTES = int(os.getenv("MAX_SPOOL_BYTES", str(50 * 1024 * 1024)))
QUARANTINE_LOG_FILE = os.getenv("QUARANTINE_LOG_FILE", "quarantine_dlq.jsonl")

HEALTH_SERVER_HOST = os.getenv("HEALTH_SERVER_HOST", "0.0.0.0")
HEALTH_SERVER_PORT = int(os.getenv("HEALTH_SERVER_PORT", "9101"))
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
LOG_FORMAT = os.getenv("LOG_FORMAT", "text").lower()  # "text" or "json"

BACKEND_API_URL = os.getenv("BACKEND_API_URL", "").strip()
BACKEND_SYNC_INTERVAL = int(os.getenv("BACKEND_SYNC_INTERVAL", "60"))


def load_devices_inventory() -> List[Dict[str, Any]]:
    """
    Loads device inventory in priority order:
    1. DEVICES_JSON env var (JSON array of device dicts)
    2. DEVICES_FILE env var / local devices.json if present
    3. Numbered DEVICE_<N>_* environment variables (DEVICE_1_IP, DEVICE_2_IP, ...)
    """
    devices_json = os.getenv("DEVICES_JSON", "").strip()
    if devices_json:
        try:
            parsed = json.loads(devices_json)
            if isinstance(parsed, list) and parsed:
                return parsed
        except json.JSONDecodeError as exc:
            logger.error(f"Invalid DEVICES_JSON configuration: {exc}")

    devices_file = os.getenv("DEVICES_FILE", "").strip()
    if devices_file and Path(devices_file).is_file():
        try:
            parsed = json.loads(Path(devices_file).read_text(encoding="utf-8"))
            if isinstance(parsed, list) and parsed:
                return parsed
        except Exception as exc:
            logger.error(f"Failed loading DEVICES_FILE '{devices_file}': {exc}")

    devices: List[Dict[str, Any]] = []
    idx = 1
    while True:
        ip = os.getenv(f"DEVICE_{idx}_IP")
        if not ip:
            # Support gaps up to index 2 only if index 1 is missing fallback
            if idx == 1:
                break
            break
        devices.append({
            "device_id": os.getenv(f"DEVICE_{idx}_ID", f"device-{idx:03d}"),
            "ip": ip.strip(),
            "snmp_community": os.getenv(f"DEVICE_{idx}_COMMUNITY", "public"),
            "snmp_port": int(os.getenv(f"DEVICE_{idx}_PORT", "161")),
            "snmp_version": os.getenv(f"DEVICE_{idx}_VERSION", "2c"),
        })
        idx += 1

    if not devices:
        devices = [
            {
                "device_id": "cr01-nyc",
                "ip": "10.240.1.1",
                "snmp_community": "public",
                "snmp_port": 161,
                "snmp_version": "2c",
            },
            {
                "device_id": "sw04-tor",
                "ip": "10.240.4.15",
                "snmp_community": "public",
                "snmp_port": 161,
                "snmp_version": "2c",
            },
        ]
    return devices


DEVICES_INVENTORY: List[Dict[str, Any]] = load_devices_inventory()

# Standard & Enterprise SNMP OIDs
OIDS = {
    # System MIB-II
    "sys_descr": "1.3.6.1.2.1.1.1.0",                  # sysDescr.0
    "sys_uptime": "1.3.6.1.2.1.1.3.0",                 # sysUpTime.0 (TimeTicks)
    "sys_name": "1.3.6.1.2.1.1.5.0",                   # sysName.0

    # CPU Utilization (Vendor + Standard HOST-RESOURCES-MIB)
    "cisco_cpu_5min": "1.3.6.1.4.1.9.9.109.1.1.1.1.5.1",  # cpmCPUTotal5minRev
    "host_cpu_table": "1.3.6.1.2.1.25.3.3.1.2",           # hrProcessorLoad table

    # Interface Tables (IF-MIB & ifXTable)
    "if_descr": "1.3.6.1.2.1.2.2.1.2",                 # ifDescr
    "if_speed_32": "1.3.6.1.2.1.2.2.1.5",              # ifSpeed (bps)
    "if_admin_status": "1.3.6.1.2.1.2.2.1.7",          # 1=UP, 2=DOWN
    "if_oper_status": "1.3.6.1.2.1.2.2.1.8",           # 1=UP, 2=DOWN
    "if_in_octets_32": "1.3.6.1.2.1.2.2.1.10",         # 32-bit ifInOctets
    "if_out_octets_32": "1.3.6.1.2.1.2.2.1.16",        # 32-bit ifOutOctets
    "if_in_octets_hc": "1.3.6.1.2.1.31.1.1.1.6",       # 64-bit ifHCInOctets
    "if_out_octets_hc": "1.3.6.1.2.1.31.1.1.1.10",     # 64-bit ifHCOutOctets
    "if_high_speed": "1.3.6.1.2.1.31.1.1.1.15",        # Speed in Mbps
}
