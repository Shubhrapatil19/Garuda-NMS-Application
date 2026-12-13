import asyncio
import json
import signal
import logging
from datetime import datetime, timezone

from config import (
    SNMP_POLL_INTERVAL_SECONDS,
    HEALTH_SERVER_HOST,
    HEALTH_SERVER_PORT,
    LOG_LEVEL,
    LOG_FORMAT,
    BACKEND_API_URL,
    BACKEND_SYNC_INTERVAL,
)
from cleaner import DataCleaningPipeline, sync_ip_inventory_map
from producer import NmsKafkaProducer
from snmp_engine import SnmpCollectorEngine
from trap_receiver import start_trap_listener
from metrics import start_health_server


class JsonLogFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload)


def configure_logging():
    root = logging.getLogger()
    root.setLevel(getattr(logging, LOG_LEVEL, logging.INFO))
    handler = logging.StreamHandler()
    if LOG_FORMAT == "json":
        handler.setFormatter(JsonLogFormatter())
    else:
        handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] [%(name)s]: %(message)s"))
    root.handlers.clear()
    root.addHandler(handler)


configure_logging()
logger = logging.getLogger("CollectorMain")


async def spool_replay_loop(producer: NmsKafkaProducer, interval_seconds: int = 10):
    """Periodically replays locally spooled events when Kafka is reachable."""
    while True:
        await asyncio.sleep(interval_seconds)
        try:
            await asyncio.to_thread(producer.replay_spool)
        except Exception as e:
            logger.debug(f"Spool replay loop notice: {e}")


async def backend_inventory_sync_loop(engine: SnmpCollectorEngine, api_url: str, interval_seconds: int):
    """Optional dynamic device inventory sync from Garuda Java Core Backend (/api/v1/devices)."""
    import httpx

    async with httpx.AsyncClient(timeout=5.0) as client:
        while True:
            try:
                resp = await client.get(api_url)
                if resp.status_code == 200:
                    body = resp.json()
                    items = body.get("data", body) if isinstance(body, dict) else body
                    if isinstance(items, list) and items:
                        mapped = []
                        for d in items:
                            ip = d.get("ipAddress") or d.get("ip")
                            dev_id = d.get("deviceName") or d.get("hostname") or d.get("device_id")
                            if ip and dev_id:
                                mapped.append({
                                    "device_id": dev_id,
                                    "ip": ip,
                                    "snmp_community": d.get("snmpCommunity", "public"),
                                    "snmp_port": int(d.get("snmpPort", 161)),
                                    "snmp_version": d.get("snmpVersion", "2c"),
                                })
                        if mapped:
                            sync_ip_inventory_map(mapped)
                            engine.update_inventory(mapped)
                            logger.info(f"Synced {len(mapped)} devices from Java Backend API.")
            except Exception as exc:
                logger.warning(f"Backend inventory sync skipped ({api_url}): {exc}")
            await asyncio.sleep(interval_seconds)


async def main():
    logger.info("=" * 68)
    logger.info("   Starting Garuda NMS Python Data Collection Service (Industry Grade)")
    logger.info("=" * 68)

    # 1. Initialize resilient Kafka Producer & attach DLQ hook
    producer = NmsKafkaProducer()
    DataCleaningPipeline.set_dlq_callback(producer.publish_dlq)

    # 2. Initialize SNMP Poller Engine
    engine = SnmpCollectorEngine(producer)

    # 3. Start UDP Trap Listener
    trap_transport = await start_trap_listener(producer)

    # 4. Start /health & /metrics HTTP server
    health_server = await start_health_server(HEALTH_SERVER_HOST, HEALTH_SERVER_PORT)

    # 5. Handle OS signals for graceful shutdown
    stop_event = asyncio.Event()

    def handle_exit():
        logger.info("Shutdown signal received. Initiating graceful drain...")
        stop_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, handle_exit)
        except NotImplementedError:
            pass

    tasks = [
        asyncio.create_task(engine.run_polling_loop(interval_seconds=SNMP_POLL_INTERVAL_SECONDS), name="snmp_poller"),
        asyncio.create_task(spool_replay_loop(producer, interval_seconds=10), name="spool_replay"),
    ]
    if BACKEND_API_URL:
        tasks.append(
            asyncio.create_task(
                backend_inventory_sync_loop(engine, BACKEND_API_URL, BACKEND_SYNC_INTERVAL),
                name="inventory_sync",
            )
        )

    try:
        await stop_event.wait()
    except (KeyboardInterrupt, SystemExit):
        logger.info("KeyboardInterrupt received. Exiting...")
    finally:
        logger.info("Stopping tasks, closing sockets, and flushing Kafka producer...")
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

        if trap_transport:
            trap_transport.close()
        health_server.close()
        await health_server.wait_closed()
        engine.close()
        producer.close(timeout=5.0)
        logger.info("Python Collector shutdown cleanly.")


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
