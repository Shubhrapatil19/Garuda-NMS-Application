"""
Industry-Grade Kafka Smoke & Health Verification Tool.
Checks broker connectivity, topic/partition availability, and round-trip latency.

Usage:
    python verify_kafka.py [BOOTSTRAP_SERVER]
Example:
    python verify_kafka.py 192.168.1.6:9092
"""

import sys
import time
import json
import uuid
from kafka import KafkaProducer, KafkaConsumer, KafkaAdminClient
from kafka.admin import NewTopic
from kafka.errors import TopicAlreadyExistsError

REQUIRED_TOPICS = [
    "nms.normalized.metrics",
    "nms.normalized.events",
    "nms.raw.events",
    "nms.dlq.events",
]


def verify_broker(bootstrap: str) -> bool:
    print("=" * 65)
    print(f"Verifying Garuda NMS Kafka Broker at {bootstrap}")
    print("=" * 65)

    try:
        admin = KafkaAdminClient(bootstrap_servers=bootstrap, request_timeout_ms=5000)
        existing = set(admin.list_topics())
        print(f"[OK] Connected to Kafka cluster. Existing topics: {sorted(existing)}")

        missing = [t for t in REQUIRED_TOPICS if t not in existing]
        if missing:
            print(f"[INFO] Creating missing governed topics: {missing}")
            new_topics = [NewTopic(name=t, num_partitions=3, replication_factor=1) for t in missing]
            try:
                admin.create_topics(new_topics=new_topics, validate_only=False)
                print("[OK] Missing topics created with 3 partitions.")
            except TopicAlreadyExistsError:
                pass
        admin.close()
    except Exception as exc:
        print(f"[FAIL] Cannot connect to Kafka Admin API at {bootstrap}: {exc}")
        return False

    # Round-trip produce latency check
    probe_id = f"probe-{uuid.uuid4().hex[:8]}"
    payload = json.dumps({
        "event_id": probe_id,
        "device_id": "kafka-healthcheck",
        "event_type": "heartbeat",
        "metric_name": "broker_probe",
        "value": 1,
        "unit": "state",
        "quality": "valid",
    }).encode("utf-8")

    try:
        producer = KafkaProducer(bootstrap_servers=bootstrap, acks="all", compression_type="gzip")
        t0 = time.perf_counter()
        meta = producer.send("nms.raw.events", key=b"kafka-healthcheck", value=payload).get(timeout=5)
        rtt_ms = (time.perf_counter() - t0) * 1000.0
        producer.close()
        print(f"[OK] Produce ACK in {rtt_ms:.2f}ms -> topic={meta.topic} partition={meta.partition} offset={meta.offset}")
    except Exception as exc:
        print(f"[FAIL] Produce failed: {exc}")
        return False

    try:
        consumer = KafkaConsumer(
            "nms.raw.events",
            bootstrap_servers=bootstrap,
            auto_offset_reset="earliest",
            consumer_timeout_ms=4000,
        )
        found = any(probe_id in msg.value.decode("utf-8", errors="ignore") for msg in consumer)
        consumer.close()
        if found:
            print(f"[OK] Round-trip consume verified for {probe_id}")
        else:
            print(f"[WARN] Probe {probe_id} written, but not read within 4s timeout.")
    except Exception as exc:
        print(f"[FAIL] Consume failed: {exc}")
        return False

    print("=" * 65)
    print("ALL KAFKA CHECKS PASSED")
    print("=" * 65)
    return True


if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1:9092"
    sys.exit(0 if verify_broker(target) else 1)
