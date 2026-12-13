# Garuda NMS — Apache Kafka Streaming Backbone (KRaft Mode)

Enterprise-aligned Kafka setup decoupling the Python SNMP Collector from the Java Core NMS Backend.

## Governed Topics

| Topic | Partitions | Retention | Partition Key | Purpose |
| :--- | :---: | :---: | :--- | :--- |
| `nms.normalized.metrics` | 3 | 7 days | `device_id` | Continuous metrics (CPU %, interface utilization %, SNMP latency ms) |
| `nms.normalized.events` | 3 | 30 days | `device_id` | Discrete state transitions & SNMP traps (`linkDown`, `linkUp`, `device_status`) |
| `nms.raw.events` | 3 | 3 days | `device_id` | Raw audit events & smoke probes |
| `nms.dlq.events` | 3 | 14 days | `device_id` | Dead-Letter Queue for schema-rejected / poisoned payloads |

> **Why `device_id` as Partition Key?**
> All events for a given router/switch hash to the exact same partition, guaranteeing strict chronological FIFO ordering (e.g., `linkDown` followed by `linkUp` is never reordered).

---

## Option A: Run with Docker Compose (Recommended)

1. Configure your machine's LAN IP so remote Python/Java clients can reach the broker:
   ```bash
   cp .env.example .env
   # Edit .env -> KAFKA_HOST_IP=<YOUR_LAN_IP>
   ```
2. Start Kafka (KRaft), initialize governed topics, and launch Kafka Web UI:
   ```bash
   docker compose up -d
   ```
3. Verify cluster & topics:
   ```bash
   python verify_kafka.py <YOUR_LAN_IP>:9092
   ```
4. Open Kafka Web UI at `http://<YOUR_LAN_IP>:8080`.

---

## Option B: Run Native Apache Kafka 4.x on Windows

1. Install **OpenJDK 17+**.
2. Extract Apache Kafka 4.x (`kafka_2.13-4.4.0.tgz`).
3. Configure `config/server.properties` using `server.properties.example` (`advertised.listeners=PLAINTEXT://<YOUR_LAN_IP>:9092,CONTROLLER://localhost:9093`).
4. Format KRaft storage (once):
   ```powershell
   $CLUSTER_ID = .\bin\windows\kafka-storage.bat random-uuid
   .\bin\windows\kafka-storage.bat format -t $CLUSTER_ID -c .\config\server.properties --standalone
   ```
5. Start the broker and initialize topics:
   ```powershell
   .\bin\windows\kafka-server-start.bat .\config\server.properties
   .\init_topics.bat <YOUR_LAN_IP>:9092
   ```
6. Open Windows Firewall for LAN access by running `allow_kafka_firewall.bat` **as Administrator**.

---

## Production Scaling Notes
The included compose and properties templates default to `replication-factor=1` and `min.insync.replicas=1` for single-host development. For a multi-node production cluster (3+ brokers):
- Set `KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR=3`
- Set `KAFKA_DEFAULT_REPLICATION_FACTOR=3` and `KAFKA_MIN_INSYNC_REPLICAS=2`
- Create topics with `--replication-factor 3 --config min.insync.replicas=2`
- Enable SASL_SSL / mTLS authentication between collectors, brokers, and Java consumers.

---

## Java Spring Boot Consumer Config
```properties
spring.kafka.bootstrap-servers=<YOUR_LAN_IP>:9092
spring.kafka.consumer.group-id=nms-core-backend-group
spring.kafka.consumer.auto-offset-reset=earliest
spring.kafka.consumer.key-deserializer=org.apache.kafka.common.serialization.StringDeserializer
spring.kafka.consumer.value-deserializer=org.apache.kafka.common.serialization.StringDeserializer
```
