# Garuda NMS — Python Data Collection Service

Asynchronous SNMP poller, UDP trap listener, data cleaning/normalization pipeline, and Kafka producer for Garuda NMS.

## Files
- `main.py` — Entrypoint running the async SNMP polling loop and UDP trap listener concurrently.
- `snmp_engine.py` — AsyncIO PySNMP poller (`sysUpTime`, CPU utilization, interface operational status, HC octets, and bandwidth utilization).
- `trap_receiver.py` — UDP port `162` (with fallback to `1162`) SNMP trap listener.
- `cleaner.py` — Data cleaning, IP-to-device resolution, percentage sanitization, Pydantic validation, and Dead-Letter Queue (`quarantine_dlq.jsonl`) routing.
- `models.py` — Canonical Pydantic v2 schema (`CanonicalNmsEvent`).
- `producer.py` — Kafka producer publishing normalized JSON events keyed by `device_id`.
- `config.py` — Environment-driven Kafka topics, device inventory, and standard OIDs.
- `mock_agent.py` / `mock_java_consumer.py` / `test_pipeline.py` / `test_snmp_ping.py` — Local testing and verification utilities.

## Setup & Run

```bash
cd collector
python -m venv venv
# Windows: venv\Scripts\activate
# Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env with your Kafka bootstrap server IP and target device IPs
python main.py
```

## Kafka Topics
- `nms.normalized.metrics` — Periodic CPU and interface utilization metrics.
- `nms.normalized.events` — Discrete state changes and SNMP traps (e.g., interface `DOWN`).
- `nms.raw.events` — Raw unparsed event topic.
