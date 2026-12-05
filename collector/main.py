import asyncio
import signal
import logging
from config import SNMP_POLL_INTERVAL_SECONDS
from producer import NmsKafkaProducer
from snmp_engine import SnmpCollectorEngine
from trap_receiver import start_trap_listener

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [%(name)s]: %(message)s"
)
logger = logging.getLogger("CollectorMain")

async def main():
    logger.info("=" * 65)
    logger.info("   Starting TelcoPulse Python Data Collection Service")
    logger.info("=" * 65)

    # 1. Initialize Kafka Producer
    producer = NmsKafkaProducer()

    # 2. Initialize SNMP Engine
    engine = SnmpCollectorEngine(producer)

    # 3. Start UDP Trap Listener
    trap_transport = await start_trap_listener(producer)

    # 4. Handle OS signals for graceful shutdown
    stop_event = asyncio.Event()

    def handle_exit():
        logger.info("Shutdown signal received. Cleaning up...")
        stop_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, handle_exit)
        except NotImplementedError:
            # Windows does not support add_signal_handler for all signals
            pass

    # 5. Run Polling Loop concurrently with Trap listener
    try:
        polling_task = asyncio.create_task(engine.run_polling_loop(interval_seconds=SNMP_POLL_INTERVAL_SECONDS))
        await stop_event.wait()
    except (KeyboardInterrupt, SystemExit):
        logger.info("Exiting...")
    finally:
        logger.info("Closing UDP sockets and flushing Kafka producer...")
        if trap_transport:
            trap_transport.close()
        producer.flush(3.0)
        logger.info("Python Collector shutdown cleanly.")

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass

