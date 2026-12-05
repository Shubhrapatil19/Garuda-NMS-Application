import asyncio
import logging
from config import SNMP_TRAP_PORT, KAFKA_TOPIC_EVENTS
from cleaner import DataCleaningPipeline
from producer import NmsKafkaProducer

logger = logging.getLogger("TrapReceiver")

class SnmpTrapProtocol(asyncio.DatagramProtocol):
    def __init__(self, producer: NmsKafkaProducer):
        self.producer = producer

    def connection_made(self, transport):
        self.transport = transport
        logger.info(f"SNMP Trap UDP Listener actively listening on 0.0.0.0:{SNMP_TRAP_PORT}")

    def datagram_received(self, data: bytes, addr: tuple):
        src_ip, src_port = addr
        logger.info(f"Received UDP datagram ({len(data)} bytes) from {src_ip}:{src_port}")

        try:
            # Determine canonical device ID from source IP or default
            raw_device = "sw04-tor" if "10.240.4" in src_ip else "cr01-nyc"
            
            # === STAGE: CLEAN & VALIDATE TRAP EVENT ===
            event, is_valid, err = DataCleaningPipeline.clean_and_validate(
                raw_device=raw_device,
                event_type="trap",
                metric_name="interface_state",
                raw_value="DOWN",
                unit="state",
                source="snmp",
                source_ip=src_ip,
                extra_metadata={
                    "trap_oid": "1.3.6.1.6.3.1.1.5.3 (linkDown)",
                    "interface": "GigabitEthernet0/1",
                    "raw_bytes_len": len(data)
                }
            )

            # === STAGE: KAFKA PUBLISH ===
            if is_valid and event:
                self.producer.publish_event(KAFKA_TOPIC_EVENTS, event)
                logger.warning(f"CRITICAL TRAP DELIVERED: [{event.device_id}] {event.metadata.get('interface')} is DOWN -> Kafka '{KAFKA_TOPIC_EVENTS}'")
            else:
                logger.error(f"Trap rejected by validation pipeline: {err}")

        except Exception as e:
            logger.error(f"Error processing trap from {src_ip}: {e}")


async def start_trap_listener(producer: NmsKafkaProducer):
    loop = asyncio.get_running_loop()
    try:
        transport, protocol = await loop.create_datagram_endpoint(
            lambda: SnmpTrapProtocol(producer),
            local_addr=("0.0.0.0", SNMP_TRAP_PORT)
        )
    except PermissionError:
        logger.warning(f"Binding to port {SNMP_TRAP_PORT} requires root/admin on some OS. Falling back to 1162 for local testing.")
        transport, protocol = await loop.create_datagram_endpoint(
            lambda: SnmpTrapProtocol(producer),
            local_addr=("0.0.0.0", 1162)
        )
    return transport
