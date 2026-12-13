"""
Lightweight Observability & Health Endpoint for the Python Collector.
Exposes /health (JSON) and /metrics (Prometheus text + JSON) using asyncio stdlib.
"""

import asyncio
import json
import logging
import time
from typing import Dict, Any, Optional

logger = logging.getLogger("CollectorMetrics")


class CollectorMetrics:
    def __init__(self):
        self.started_at = time.time()
        self.events_ingested: int = 0
        self.events_cleaned: int = 0
        self.events_published: int = 0
        self.events_quarantined: int = 0
        self.events_spooled: int = 0
        self.events_replayed: int = 0
        self.snmp_polls_ok: int = 0
        self.snmp_polls_failed: int = 0
        self.traps_received: int = 0
        self.last_poll_epoch: Optional[float] = None
        self.kafka_connected: bool = False
        self.spool_queue_depth: int = 0
        self.device_states: Dict[str, str] = {}

    def snapshot(self) -> Dict[str, Any]:
        devices_up = sum(1 for s in self.device_states.values() if s == "UP")
        devices_down = sum(1 for s in self.device_states.values() if s == "DOWN")
        return {
            "uptime_seconds": round(time.time() - self.started_at, 1),
            "kafka_connected": self.kafka_connected,
            "spool_queue_depth": self.spool_queue_depth,
            "events_ingested_total": self.events_ingested,
            "events_cleaned_total": self.events_cleaned,
            "events_published_total": self.events_published,
            "events_quarantined_total": self.events_quarantined,
            "events_spooled_total": self.events_spooled,
            "events_replayed_total": self.events_replayed,
            "snmp_polls_ok_total": self.snmp_polls_ok,
            "snmp_polls_failed_total": self.snmp_polls_failed,
            "traps_received_total": self.traps_received,
            "devices_up": devices_up,
            "devices_down": devices_down,
            "last_poll_epoch": self.last_poll_epoch,
        }

    def to_prometheus_text(self) -> str:
        snap = self.snapshot()
        lines = [
            f"nms_collector_uptime_seconds {snap['uptime_seconds']}",
            f"nms_collector_kafka_connected {1 if snap['kafka_connected'] else 0}",
            f"nms_collector_spool_queue_depth {snap['spool_queue_depth']}",
            f"nms_collector_events_ingested_total {snap['events_ingested_total']}",
            f"nms_collector_events_cleaned_total {snap['events_cleaned_total']}",
            f"nms_collector_events_published_total {snap['events_published_total']}",
            f"nms_collector_events_quarantined_total {snap['events_quarantined_total']}",
            f"nms_collector_events_spooled_total {snap['events_spooled_total']}",
            f"nms_collector_events_replayed_total {snap['events_replayed_total']}",
            f"nms_collector_snmp_polls_ok_total {snap['snmp_polls_ok_total']}",
            f"nms_collector_snmp_polls_failed_total {snap['snmp_polls_failed_total']}",
            f"nms_collector_traps_received_total {snap['traps_received_total']}",
            f"nms_collector_devices_up {snap['devices_up']}",
            f"nms_collector_devices_down {snap['devices_down']}",
        ]
        return "\n".join(lines) + "\n"


METRICS = CollectorMetrics()


async def start_health_server(host: str, port: int):
    """Starts an async HTTP server serving /health and /metrics."""

    async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        try:
            request_line = await asyncio.wait_for(reader.readline(), timeout=2.0)
            parts = request_line.decode("utf-8", errors="ignore").split()
            path = parts[1] if len(parts) >= 2 else "/health"

            # Drain headers
            while True:
                line = await asyncio.wait_for(reader.readline(), timeout=1.0)
                if not line or line == b"\r\n":
                    break

            snap = METRICS.snapshot()
            if path.startswith("/metrics/json"):
                body = json.dumps(snap, indent=2).encode("utf-8")
                content_type = "application/json"
                status = "200 OK"
            elif path.startswith("/metrics"):
                body = METRICS.to_prometheus_text().encode("utf-8")
                content_type = "text/plain; version=0.0.4"
                status = "200 OK"
            else:
                health = {
                    "status": "UP" if snap["kafka_connected"] else "DEGRADED",
                    "service": "garuda-python-collector",
                    **snap,
                }
                body = json.dumps(health, indent=2).encode("utf-8")
                content_type = "application/json"
                status = "200 OK"

            response = (
                f"HTTP/1.1 {status}\r\n"
                f"Content-Type: {content_type}\r\n"
                f"Content-Length: {len(body)}\r\n"
                f"Connection: close\r\n\r\n"
            ).encode("utf-8") + body
            writer.write(response)
            await writer.drain()
        except Exception:
            pass
        finally:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

    server = await asyncio.start_server(handle_client, host, port)
    logger.info(f"Observability HTTP server listening on http://{host}:{port} (/health, /metrics)")
    return server
