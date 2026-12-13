# Garuda NMS — Industry-Grade Python Data Collection Service

Asynchronous SNMP poller, real ASN.1 SNMPv1/v2c trap receiver, data cleaning/normalization pipeline, resilient disk-spooling Kafka producer, and HTTP observability endpoint for Garuda NMS.

## Architecture & Key Capabilities
- **Concurrent Async SNMP Poller (`snmp_engine.py`)**:
  - Bounded semaphore concurrency (`MAX_CONCURRENT_POLLS`)
  - Proper `NoSuchObject`/`NoSuchInstance` filtering with `HOST-RESOURCES-MIB` multi-core CPU fallback
  - Automatic 64-bit `ifHCInOctets`/`ifHCOutOctets` → 32-bit `ifInOctets`/`ifOutOctets` counter fallback with wraparound & `sysUpTime` reboot reset detection
  - Device reachability transitions (`UP` ↔ `DOWN`), SNMP RTT latency metrics (`milliseconds`), and interface state-change deduplication
- **Real ASN.1 Trap Receiver (`trap_receiver.py`)**:
  - Decodes SNMPv2c and SNMPv1 Trap PDUs (`linkDown`, `linkUp`, `coldStart`, `warmStart`, `authenticationFailure`)
  - Quarantines malformed/non-SNMP UDP payloads instead of generating false alarms
- **Schema Contract & Quarantine Pipeline (`models.py`, `cleaner.py`)**:
  - Enforces Canonical Schema v1.4.0 (`observed_at` UTC `Z`, `NaN`/`Inf` rejection, device ID validation, interface name normalization)
  - Routes rejected records to `quarantine_dlq.jsonl` and optionally to Kafka topic `nms.dlq.events`
- **Resilient Kafka Producer (`producer.py`)**:
  - `acks=all`, `gzip` compression, automatic reconnection with exponential backoff
  - Local disk spool (`spool_buffer.jsonl`) when Kafka is unreachable + FIFO replay upon recovery
- **Observability (`metrics.py`)**:
  - Built-in `/health` (JSON), `/metrics` (Prometheus text), and `/metrics/json` on port `9101`
  - Configurable `LOG_FORMAT=text|json`
- **Dynamic Inventory (`config.py`, `main.py`)**:
  - Supports `DEVICES_JSON`, `DEVICES_FILE`, `DEVICE_N_*` env vars, or live sync from Java backend (`BACKEND_API_URL`)

## Setup & Run

```bash
cd collector
python -m venv venv
# Windows: venv\Scripts\activate
# Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with KAFKA_BOOTSTRAP_SERVERS and target device IPs
python main.py
```

## Run Automated Tests

```bash
pytest -v tests/test_collector.py
python test_pipeline.py
```

## Kafka Topics Produced
- `nms.normalized.metrics` — `cpu_utilization`, `interface_utilization`, `snmp_poll_latency`
- `nms.normalized.events` — `interface_state` (`UP`/`DOWN`), `device_status`, `device_reboot`, `auth_failure`
- `nms.dlq.events` — Rejected/malformed payloads (`QuarantineRecord`)
