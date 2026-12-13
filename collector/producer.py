import json
import time
import logging
import threading
from pathlib import Path
from typing import Optional

from config import (
    KAFKA_BOOTSTRAP_SERVERS,
    KAFKA_COMPRESSION_TYPE,
    KAFKA_TOPIC_DLQ,
    SPOOL_FILE,
    MAX_SPOOL_BYTES,
    PUBLISH_DLQ_TO_KAFKA,
)
from models import CanonicalNmsEvent, QuarantineRecord
from metrics import METRICS

logger = logging.getLogger("KafkaProducer")


class NmsKafkaProducer:
    """
    Resilient Kafka Producer with:
      - Automatic reconnection with exponential backoff
      - Gzip compression & acks='all' durability
      - Durable local JSONL disk spooling when Kafka is offline or fails delivery
      - Automatic replay of spooled messages upon broker recovery
    """

    def __init__(
        self,
        bootstrap_servers: str = KAFKA_BOOTSTRAP_SERVERS,
        spool_file: str = SPOOL_FILE,
        max_spool_bytes: int = MAX_SPOOL_BYTES,
    ):
        self.bootstrap_servers = bootstrap_servers
        self.spool_path = Path(spool_file)
        self.max_spool_bytes = max_spool_bytes
        self.producer = None
        self._lock = threading.Lock()
        self._last_connect_attempt = 0.0
        self._reconnect_backoff_sec = 2.0

        self._update_spool_depth()
        self._connect()

    def _connect(self) -> bool:
        now = time.time()
        if now - self._last_connect_attempt < self._reconnect_backoff_sec:
            return False
        self._last_connect_attempt = now

        try:
            from kafka import KafkaProducer
            kwargs = {
                "bootstrap_servers": [s.strip() for s in self.bootstrap_servers.split(",") if s.strip()],
                "client_id": "garuda-python-collector-01",
                "acks": "all",
                "retries": 5,
                "retry_backoff_ms": 500,
                "linger_ms": 20,
                "batch_size": 32768,
                "request_timeout_ms": 5000,
                "max_in_flight_requests_per_connection": 5,
            }
            if KAFKA_COMPRESSION_TYPE and KAFKA_COMPRESSION_TYPE.lower() != "none":
                kwargs["compression_type"] = KAFKA_COMPRESSION_TYPE.lower()

            self.producer = KafkaProducer(**kwargs)
            METRICS.kafka_connected = True
            self._reconnect_backoff_sec = 2.0
            logger.info(f"Connected Kafka Producer to: {self.bootstrap_servers} (compression={KAFKA_COMPRESSION_TYPE})")
            return True
        except Exception as e:
            METRICS.kafka_connected = False
            self.producer = None
            self._reconnect_backoff_sec = min(30.0, self._reconnect_backoff_sec * 1.5)
            logger.warning(f"Kafka unreachable at {self.bootstrap_servers} ({e}). Spooling enabled; retry in {self._reconnect_backoff_sec:.0f}s.")
            return False

    def is_connected(self) -> bool:
        return self.producer is not None and METRICS.kafka_connected

    def _update_spool_depth(self):
        if not self.spool_path.exists():
            METRICS.spool_queue_depth = 0
            return
        try:
            with self.spool_path.open("r", encoding="utf-8") as f:
                METRICS.spool_queue_depth = sum(1 for line in f if line.strip())
        except Exception:
            METRICS.spool_queue_depth = 0

    def _spool_to_disk(self, topic: str, key: str, payload: str):
        """Durably buffers unsent records on disk up to max_spool_bytes."""
        with self._lock:
            try:
                if self.spool_path.exists() and self.spool_path.stat().st_size >= self.max_spool_bytes:
                    logger.error(f"Spool buffer exceeded {self.max_spool_bytes} bytes; dropping oldest protection triggered.")
                    return
                entry = json.dumps({"topic": topic, "key": key, "value": payload})
                with self.spool_path.open("a", encoding="utf-8") as f:
                    f.write(entry + "\n")
                METRICS.events_spooled += 1
                METRICS.spool_queue_depth += 1
            except Exception as e:
                logger.error(f"Failed writing to local spool buffer: {e}")

    def _send_raw(self, topic: str, key: str, payload: str, is_replay: bool = False) -> bool:
        if not self.producer:
            if not self._connect():
                if not is_replay:
                    self._spool_to_disk(topic, key, payload)
                return False

        try:
            future = self.producer.send(
                topic=topic,
                key=key.encode("utf-8"),
                value=payload.encode("utf-8"),
            )

            def on_success(record_metadata):
                METRICS.kafka_connected = True
                if is_replay:
                    METRICS.events_replayed += 1
                else:
                    METRICS.events_published += 1
                logger.debug(
                    f"Delivered -> {record_metadata.topic} [part={record_metadata.partition}] offset={record_metadata.offset}"
                )

            def on_error(excp):
                METRICS.kafka_connected = False
                logger.error(f"Delivery failed for topic '{topic}' key '{key}': {excp}")
                if not is_replay:
                    self._spool_to_disk(topic, key, payload)

            future.add_callback(on_success)
            future.add_errback(on_error)
            return True
        except Exception as e:
            METRICS.kafka_connected = False
            logger.error(f"Exception producing to Kafka ({topic}): {e}")
            try:
                self.producer.close(timeout=0.5)
            except Exception:
                pass
            self.producer = None
            if not is_replay:
                self._spool_to_disk(topic, key, payload)
            return False

    def publish_event(self, topic: str, event: CanonicalNmsEvent) -> bool:
        payload = event.to_json_str()
        key = event.device_id
        logger.info(f"[DISPATCH -> {topic}] Key='{key}' | {event.metric_name}={event.value} {event.unit}")
        return self._send_raw(topic=topic, key=key, payload=payload, is_replay=False)

    def publish_dlq(self, record: QuarantineRecord) -> bool:
        """Publishes quarantined payload metadata to Kafka DLQ topic when enabled."""
        if not PUBLISH_DLQ_TO_KAFKA:
            return False
        key = str(record.rejected_payload.get("raw_device") or record.rejected_payload.get("source_ip") or "unknown")
        return self._send_raw(topic=KAFKA_TOPIC_DLQ, key=key, payload=record.to_json_str(), is_replay=False)

    def replay_spool(self, batch_limit: int = 200) -> int:
        """Replays spooled messages in FIFO order once Kafka connectivity is restored."""
        if not self.spool_path.exists():
            METRICS.spool_queue_depth = 0
            return 0

        if not self.producer and not self._connect():
            return 0

        with self._lock:
            try:
                lines = [ln.strip() for ln in self.spool_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
            except Exception as e:
                logger.error(f"Failed reading spool file: {e}")
                return 0

            if not lines:
                METRICS.spool_queue_depth = 0
                return 0

            sent_count = 0
            remaining = []
            for idx, line in enumerate(lines):
                if idx >= batch_limit:
                    remaining.extend(lines[idx:])
                    break
                try:
                    record = json.loads(line)
                    future = self.producer.send(
                        topic=record["topic"],
                        key=record["key"].encode("utf-8"),
                        value=record["value"].encode("utf-8"),
                    )
                    future.get(timeout=3.0)
                    sent_count += 1
                    METRICS.events_replayed += 1
                    METRICS.kafka_connected = True
                except Exception as e:
                    logger.warning(f"Spool replay paused after {sent_count} msgs: {e}")
                    METRICS.kafka_connected = False
                    remaining.extend(lines[idx:])
                    break

            try:
                if remaining:
                    self.spool_path.write_text("\n".join(remaining) + "\n", encoding="utf-8")
                else:
                    self.spool_path.unlink(missing_ok=True)
                METRICS.spool_queue_depth = len(remaining)
            except Exception as e:
                logger.error(f"Failed updating spool file after replay: {e}")

            if sent_count > 0:
                logger.info(f"[SPOOL REPLAY] Replayed {sent_count} buffered events to Kafka (remaining={len(remaining)}).")
            return sent_count

    def flush(self, timeout: float = 5.0):
        if self.producer:
            try:
                self.producer.flush(timeout=timeout)
            except Exception as e:
                logger.debug(f"Flush warning: {e}")

    def close(self, timeout: float = 5.0):
        if self.producer:
            self.flush(timeout=timeout)
            try:
                self.producer.close(timeout=timeout)
            except Exception:
                pass
            self.producer = None
            METRICS.kafka_connected = False
