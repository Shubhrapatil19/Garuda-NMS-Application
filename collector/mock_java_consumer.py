"""
=============================================================================
Mock Java Backend Consumer for TelcoPulse NMS
=============================================================================
Simulates the Java Spring Boot backend consumer.
Connects to Kafka topics:
  - nms.normalized.metrics
  - nms.normalized.events

Use this to prove that Python is successfully producing to Kafka,
and to inspect the exact JSON payloads that the Java developer will receive!
=============================================================================
"""

import sys
import json
import logging
from config import KAFKA_BOOTSTRAP_SERVERS, KAFKA_TOPIC_METRICS, KAFKA_TOPIC_EVENTS

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] [MockJavaConsumer]: %(message)s")
logger = logging.getLogger("MockJavaConsumer")

def run_consumer():
    topics = [KAFKA_TOPIC_METRICS, KAFKA_TOPIC_EVENTS]

    print("=" * 70)
    print("   TelcoPulse Mock Java Backend Consumer (Verification Tool)")
    print("=" * 70)
    print(f" Connecting to Kafka Broker : {KAFKA_BOOTSTRAP_SERVERS}")
    print(f" Subscribing to Topics     : {topics}")
    print(f" Waiting for messages from Python Collector... (Ctrl+C to stop)")
    print("=" * 70)

    try:
        from kafka import KafkaConsumer
        consumer = KafkaConsumer(
            *topics,
            bootstrap_servers=KAFKA_BOOTSTRAP_SERVERS.split(","),
            group_id="nms-java-core-test-group",
            auto_offset_reset="earliest",
            enable_auto_commit=True
        )
    except Exception as e:
        logger.error(f"Failed to connect to Kafka at {KAFKA_BOOTSTRAP_SERVERS}: {e}")
        print("\n[!] TROUBLESHOOTING:")
        print(f" 1. Is Kafka running on {KAFKA_BOOTSTRAP_SERVERS}?")
        print(" 2. Make sure Kafka is started via kafka_server\\start_kafka.bat")
        sys.exit(1)

    try:
        for msg in consumer:
            topic = msg.topic
            key = msg.key.decode("utf-8") if msg.key else "None"
            value = msg.value.decode("utf-8")

            try:
                data = json.loads(value)
                formatted_json = json.dumps(data, indent=2)
            except Exception:
                formatted_json = value

            print(f"\n[RECEIVED FROM KAFKA] Topic: '{topic}' | Partition: {msg.partition} | Key: '{key}'")
            print("-" * 50)
            print(formatted_json)
            print("-" * 50)

    except KeyboardInterrupt:
        print("\nStopping consumer...")
    finally:
        consumer.close()
        print("Consumer closed.")

if __name__ == "__main__":
    run_consumer()
