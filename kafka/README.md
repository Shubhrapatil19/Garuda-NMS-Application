# Garuda NMS — Apache Kafka Broker Setup (KRaft Mode)

Distributed streaming backbone decoupling the Python SNMP collector from the Java Core NMS backend.

## Topics
- `nms.normalized.metrics` — Periodic CPU, memory, and interface utilization metrics (partition key: `device_id`).
- `nms.normalized.events` — Discrete state transitions and SNMP traps such as `linkDown` / `linkUp` (partition key: `device_id`).
- `nms.raw.events` — Raw unparsed event stream.

---

## Option A: Run with Docker Compose (Includes Kafka Web UI)

1. Copy `.env.example` to `.env` and set `KAFKA_HOST_IP` to the LAN IP of the Kafka machine:
   ```bash
   cd kafka
   cp .env.example .env
   ```
2. Start Kafka, auto-create topics, and launch Kafka UI:
   ```bash
   docker compose up -d
   ```
3. Access **Kafka UI** at `http://<KAFKA_HOST_IP>:8080`.

---

## Option B: Run Native Apache Kafka 4.x on Windows (Without Docker)

1. Install **OpenJDK 17** (or higher).
2. Download Apache Kafka 4.x (`kafka_2.13-4.4.0.tgz`) and extract it.
3. Update `config/server.properties` using `server.properties.example` (set `advertised.listeners=PLAINTEXT://<KAFKA_HOST_IP>:9092,CONTROLLER://localhost:9093`).
4. Format KRaft storage (first run only):
   ```powershell
   $CLUSTER_ID = .\bin\windows\kafka-storage.bat random-uuid
   .\bin\windows\kafka-storage.bat format -t $CLUSTER_ID -c .\config\server.properties --standalone
   ```
5. Start the broker:
   ```powershell
   .\bin\windows\kafka-server-start.bat .\config\server.properties
   ```
6. If connecting across Windows laptops on the same LAN/Wi-Fi, run `allow_kafka_firewall.bat` **as Administrator** to open TCP port `9092` (and UDP `162` for SNMP traps).

---

## Java Spring Boot Consumer Configuration

```properties
spring.kafka.bootstrap-servers=<KAFKA_HOST_IP>:9092
spring.kafka.consumer.group-id=nms-core-backend-group
spring.kafka.consumer.auto-offset-reset=earliest
spring.kafka.consumer.key-deserializer=org.apache.kafka.common.serialization.StringDeserializer
spring.kafka.consumer.value-deserializer=org.apache.kafka.common.serialization.StringDeserializer
```
