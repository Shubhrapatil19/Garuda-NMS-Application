import json
import sys
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from pyasn1.codec.ber import encoder
from pysnmp.proto.api import v1, v2c

# Ensure python-collector root is importable
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from models import CanonicalNmsEvent
from cleaner import DataCleaningPipeline
from snmp_engine import SnmpCollectorEngine, _is_valid_snmp_value
from trap_receiver import decode_snmp_trap_packet
from producer import NmsKafkaProducer


def test_canonical_event_valid_and_utc_z():
    evt = CanonicalNmsEvent(
        device_id="cr01-nyc",
        event_type="metric",
        metric_name="cpu_utilization",
        value=42.5,
        unit="percent",
    )
    assert evt.observed_at.endswith("Z")
    assert evt.schema_version == "1.4.0"
    parsed = json.loads(evt.to_json_str())
    assert parsed["device_id"] == "cr01-nyc"
    assert parsed["quality"] == "valid"


def test_cleaner_rejects_nan_and_unresolved_device(tmp_path, monkeypatch):
    dlq_file = tmp_path / "dlq.jsonl"
    monkeypatch.setattr("cleaner.QUARANTINE_LOG_FILE", str(dlq_file))

    evt_nan, ok_nan, err_nan = DataCleaningPipeline.clean_and_validate(
        raw_device="cr01-nyc",
        event_type="metric",
        metric_name="cpu_utilization",
        raw_value=float("nan"),
        unit="percent",
    )
    assert not ok_nan
    assert evt_nan is None
    assert "coerced" in err_nan

    evt_bad_dev, ok_bad_dev, _ = DataCleaningPipeline.clean_and_validate(
        raw_device="???-unresolved",
        event_type="metric",
        metric_name="cpu_utilization",
        raw_value=50.0,
        unit="percent",
    )
    assert not ok_bad_dev
    assert evt_bad_dev is None
    assert dlq_file.exists()
    assert len(dlq_file.read_text(encoding="utf-8").splitlines()) == 2


def test_cleaner_normalizes_interface_and_control_chars():
    evt, ok, err = DataCleaningPipeline.clean_and_validate(
        raw_device="10.240.1.1",
        event_type="metric",
        metric_name="Interface Utilization ",
        raw_value="67.891",
        unit="PERCENT",
        source_ip="10.240.1.1",
        extra_metadata={"interface": "Gi0/1\x00\x07"},
    )
    assert ok and err is None
    assert evt.device_id == "cr01-nyc"
    assert evt.metric_name == "interface_utilization"
    assert evt.unit == "percent"
    assert evt.value == 67.89
    assert evt.metadata["interface"] == "GigabitEthernet0/1"


def test_snmp_nosuchobject_detection():
    assert _is_valid_snmp_value(None) is False
    assert _is_valid_snmp_value(v2c.NoSuchObject()) is False
    assert _is_valid_snmp_value(v2c.NoSuchInstance()) is False
    assert _is_valid_snmp_value(v2c.Integer(42)) is True


def test_counter_wrap_and_reboot_detection(monkeypatch):
    mock_producer = MagicMock()
    engine = SnmpCollectorEngine(mock_producer, inventory=[])

    # Baseline poll at t=1000
    monkeypatch.setattr("snmp_engine.time.time", lambda: 1000.0)
    in_u, out_u = engine._compute_rate_and_utilization(
        device_id="cr01-nyc",
        port_index="1",
        current_in_octets=4_294_967_200,  # Near 32-bit max (4,294,967,295)
        current_out_octets=1_000_000,
        current_uptime=50000,
        port_speed_mbps=100.0,
        counter_bits=32,
    )
    assert in_u is None and out_u is None

    # Wrapped 32-bit counter at t=1010 (10s later): delta_in = 96 + 1_249_904 = 1_250_000 bytes = 1 Mbps -> 1% of 100 Mbps
    monkeypatch.setattr("snmp_engine.time.time", lambda: 1010.0)
    in_u, out_u = engine._compute_rate_and_utilization(
        device_id="cr01-nyc",
        port_index="1",
        current_in_octets=1_249_904,
        current_out_octets=2_250_000,  # 1_250_000 bytes -> 1%
        current_uptime=51000,
        port_speed_mbps=100.0,
        counter_bits=32,
    )
    assert in_u == 1.0
    assert out_u == 1.0

    # Reboot detection (uptime drops from 51000 -> 200) resets baseline and returns (None, None)
    monkeypatch.setattr("snmp_engine.time.time", lambda: 1020.0)
    in_u2, out_u2 = engine._compute_rate_and_utilization(
        device_id="cr01-nyc",
        port_index="1",
        current_in_octets=500,
        current_out_octets=500,
        current_uptime=200,
        port_speed_mbps=100.0,
        counter_bits=32,
    )
    assert in_u2 is None and out_u2 is None
    engine.close()


def test_trap_decoder_v2c_and_v1_and_malformed():
    # SNMPv2c linkDown trap
    req = v2c.TrapPDU()
    v2c.apiTrapPDU.set_defaults(req)
    v2c.apiTrapPDU.set_varbinds(req, [
        ("1.3.6.1.2.1.1.3.0", v2c.TimeTicks(12345)),
        ("1.3.6.1.6.3.1.1.4.1.0", v2c.ObjectIdentifier("1.3.6.1.6.3.1.1.5.3")),
        ("1.3.6.1.2.1.2.2.1.1.2", v2c.Integer(2)),
        ("1.3.6.1.2.1.2.2.1.2.2", v2c.OctetString("Gi0/1")),
        ("1.3.6.1.2.1.2.2.1.8.2", v2c.Integer(2)),
    ])
    msg = v2c.Message()
    v2c.apiMessage.set_defaults(msg)
    v2c.apiMessage.set_community(msg, "public")
    v2c.apiMessage.set_pdu(msg, req)

    decoded = decode_snmp_trap_packet(encoder.encode(msg))
    assert decoded["snmp_version"] == "2c"
    assert decoded["metric_name"] == "interface_state"
    assert decoded["value"] == "DOWN"
    assert decoded["interface"] == "Gi0/1"

    # SNMPv1 linkUp trap
    req1 = v1.TrapPDU()
    v1.apiTrapPDU.set_defaults(req1)
    v1.apiTrapPDU.set_generic_trap(req1, 3)  # linkUp
    v1.apiTrapPDU.set_varbinds(req1, [("1.3.6.1.2.1.2.2.1.2.1", v1.OctetString("Te0/0/1"))])
    msg1 = v1.Message()
    v1.apiMessage.set_defaults(msg1)
    v1.apiMessage.set_community(msg1, "public")
    v1.apiMessage.set_pdu(msg1, req1)

    decoded1 = decode_snmp_trap_packet(encoder.encode(msg1))
    assert decoded1["snmp_version"] == "1"
    assert decoded1["metric_name"] == "interface_state"
    assert decoded1["value"] == "UP"
    assert decoded1["interface"] == "Te0/0/1"

    # Malformed bytes
    with pytest.raises(ValueError):
        decode_snmp_trap_packet(b"\xff\x00not-an-snmp-packet")


def test_producer_offline_spool_and_replay(tmp_path):
    spool_file = tmp_path / "spool.jsonl"

    # Force initial connection failure
    prod = NmsKafkaProducer(bootstrap_servers="127.0.0.1:59999", spool_file=str(spool_file))
    prod.producer = None

    evt = CanonicalNmsEvent(
        device_id="cr01-nyc",
        event_type="metric",
        metric_name="cpu_utilization",
        value=72.0,
        unit="percent",
    )
    sent = prod.publish_event("nms.normalized.metrics", evt)
    assert not sent
    assert spool_file.exists()
    assert len(spool_file.read_text(encoding="utf-8").splitlines()) == 1

    # Mock recovered Kafka producer
    fake_kafka = MagicMock()
    fake_future = MagicMock()
    fake_future.get.return_value = MagicMock(topic="nms.normalized.metrics", partition=0, offset=1)
    fake_kafka.send.return_value = fake_future
    prod.producer = fake_kafka

    replayed = prod.replay_spool()
    assert replayed == 1
    assert not spool_file.exists()


def test_health_and_metrics_http_endpoints():
    import asyncio
    import urllib.request
    from metrics import start_health_server, METRICS

    async def _check():
        METRICS.kafka_connected = True
        server = await start_health_server("127.0.0.1", 0)
        port = server.sockets[0].getsockname()[1]

        def _fetch(path: str) -> str:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=3) as resp:
                return resp.read().decode("utf-8")

        health_body = json.loads(await asyncio.to_thread(_fetch, "/health"))
        metrics_body = await asyncio.to_thread(_fetch, "/metrics")
        server.close()
        await server.wait_closed()
        return health_body, metrics_body

    health, prom = asyncio.run(_check())
    assert health["status"] == "UP"
    assert health["service"] == "garuda-python-collector"
    assert "nms_collector_kafka_connected 1" in prom

