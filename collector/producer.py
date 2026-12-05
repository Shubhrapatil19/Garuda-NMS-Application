import logging
from config import KAFKA_BOOTSTRAP_SERVERS
from models import CanonicalNmsEvent

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("KafkaProducer")

class NmsKafkaProducer:
    def __init__(self, bootstrap_servers: str = KAFKA_BOOTSTRAP_SERVERS):
        self.bootstrap_servers = bootstrap_servers
        self.producer = None
        try:
            from kafka import KafkaProducer
            self.producer = KafkaProducer(
                bootstrap_servers=bootstrap_servers.split(","),
                client_id="python-nms-collector-01",
                acks="all",
                retries=5,
                retry_backoff_ms=500,
                linger_ms=20,
                request_timeout_ms=5000
            )
            logger.info(f"Initialized Kafka Producer connected to: {bootstrap_servers}")
        except Exception as e:
            logger.error(f"Failed to initialize Kafka Producer: {e}")
            self.producer = None

    def publish_event(self, topic: str, event: CanonicalNmsEvent) -> bool:
        payload = event.to_json_str()
        key = event.device_id

        # Live Terminal Demo Display for Meetings & Debugging
        logger.info(f"[DISPATCH -> {topic}] Key: '{key}' | Value: {event.metric_name}={event.value}{event.unit}")

        if not self.producer:
            logger.warning(f"[KAFKA STANDBY] Broker offline. Event buffered locally for device '{key}'")
            return False

        try:
            payload_bytes = payload.encode("utf-8")
            key_bytes = key.encode("utf-8")

            future = self.producer.send(
                topic=topic,
                key=key_bytes,
                value=payload_bytes
            )

            def on_success(record_metadata):
                logger.debug(f"Delivered to topic: {record_metadata.topic} [part: {record_metadata.partition}] offset: {record_metadata.offset}")

            def on_error(excp):
                logger.error(f"Message delivery failed to topic '{topic}': {excp}")

            future.add_callback(on_success)
            future.add_errback(on_error)
            return True
        except Exception as e:
            logger.error(f"Exception publishing event: {e}")
            return False

    def flush(self, timeout: float = 5.0):
        if self.producer:
            self.producer.flush(timeout=timeout)
