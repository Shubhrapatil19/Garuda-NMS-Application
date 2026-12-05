import asyncio
import time
import logging
from typing import Dict, Any, Optional, List, Tuple
from pysnmp.hlapi.asyncio import (
    SnmpEngine,
    CommunityData,
    UdpTransportTarget,
    ContextData,
    ObjectType,
    ObjectIdentity,
    get_cmd,
    walk_cmd
)

from config import OIDS, DEVICES_INVENTORY, KAFKA_TOPIC_METRICS, KAFKA_TOPIC_EVENTS
from cleaner import DataCleaningPipeline
from producer import NmsKafkaProducer

logger = logging.getLogger("SnmpEngine")

class SnmpCollectorEngine:
    def __init__(self, producer: NmsKafkaProducer):
        self.producer = producer
        self.snmp_engine = SnmpEngine()
        
        # State Cache for tracking previous readings to calculate Delta & Rate:
        # Key: "device_id:port_index" -> {"in_octets": int, "out_octets": int, "timestamp": float, "uptime": int}
        self.previous_interface_states: Dict[str, Dict[str, Any]] = {}

    # -------------------------------------------------------------------------
    # Low-Level Async PySNMP Operations
    # -------------------------------------------------------------------------
    async def _snmp_get(self, ip: str, port: int, community: str, oid_str: str, timeout: float = 2.0, retries: int = 1) -> Optional[Any]:
        """Performs an asynchronous SNMP GET query for a single scalar OID."""
        try:
            transport = await UdpTransportTarget.create((ip, port), timeout=timeout, retries=retries)
            error_indication, error_status, error_index, var_binds = await get_cmd(
                self.snmp_engine,
                CommunityData(community, mpModel=1), # mpModel=1 -> SNMPv2c
                transport,
                ContextData(),
                ObjectType(ObjectIdentity(oid_str))
            )

            if error_indication:
                logger.warning(f"SNMP GET {oid_str} failed on {ip}:{port} - {error_indication}")
                return None
            elif error_status:
                logger.warning(f"SNMP GET Error Status: {error_status.prettyPrint()} at index {error_index}")
                return None

            for var_bind in var_binds:
                return var_bind[1]
        except Exception as e:
            logger.error(f"Exception during SNMP GET to {ip}: {e}")
            return None

    async def _snmp_walk(self, ip: str, port: int, community: str, base_oid_str: str, timeout: float = 2.0, retries: int = 1) -> List[Tuple[str, Any]]:
        """
        Performs an asynchronous SNMP WALK (walk_cmd) to retrieve all values
        belonging to a table column (e.g. all interface descriptions or octets).
        Returns a list of (index, value) tuples.
        """
        results = []
        try:
            transport = await UdpTransportTarget.create((ip, port), timeout=timeout, retries=retries)
            base_oid = ObjectType(ObjectIdentity(base_oid_str))
            
            async for (error_indication, error_status, error_index, var_binds) in walk_cmd(
                self.snmp_engine,
                CommunityData(community, mpModel=1),
                transport,
                ContextData(),
                base_oid,
                lexicographicMode=False
            ):
                if error_indication:
                    logger.warning(f"SNMP WALK {base_oid_str} failed on {ip} - {error_indication}")
                    break
                elif error_status:
                    logger.warning(f"SNMP WALK Error Status: {error_status.prettyPrint()}")
                    break

                for var_bind in var_binds:
                    if var_bind is not None:
                        oid_full = str(var_bind[0])
                        val = var_bind[1]
                        # Index is the last number of the OID (e.g. 1.3.6.1.2.1.2.2.1.2.3 -> '3')
                        index = oid_full.split('.')[-1]
                        results.append((index, val))
        except Exception as e:
            logger.error(f"Exception during SNMP WALK to {ip}: {e}")
            
        return results

    # -------------------------------------------------------------------------
    # Delta & Utilization Rate Computation
    # -------------------------------------------------------------------------
    def _compute_rate_and_utilization(
        self,
        device_id: str,
        port_index: str,
        current_in_octets: int,
        current_out_octets: int,
        current_uptime: int,
        port_speed_mbps: float
    ) -> Tuple[Optional[float], Optional[float]]:
        """Calculates Inbound & Outbound Utilization % with 64-bit wrap & reboot detection."""
        state_key = f"{device_id}:{port_index}"
        now = time.time()

        if state_key not in self.previous_interface_states:
            self.previous_interface_states[state_key] = {
                "in_octets": current_in_octets,
                "out_octets": current_out_octets,
                "timestamp": now,
                "uptime": current_uptime
            }
            return (None, None)

        prev = self.previous_interface_states[state_key]
        delta_time = now - prev["timestamp"]

        if delta_time <= 0:
            return (None, None)

        # Check for device reboot: uptime reset
        if current_uptime < prev["uptime"]:
            logger.warning(f"[{device_id}] Reboot detected (uptime dropped). Resetting baseline.")
            self.previous_interface_states[state_key] = {
                "in_octets": current_in_octets,
                "out_octets": current_out_octets,
                "timestamp": now,
                "uptime": current_uptime
            }
            return (None, None)

        # Delta Inbound
        delta_in = current_in_octets - prev["in_octets"]
        if delta_in < 0:
            delta_in = (18446744073709551615 - prev["in_octets"]) + current_in_octets

        # Delta Outbound
        delta_out = current_out_octets - prev["out_octets"]
        if delta_out < 0:
            delta_out = (18446744073709551615 - prev["out_octets"]) + current_out_octets

        # Update cache for next poll
        self.previous_interface_states[state_key] = {
            "in_octets": current_in_octets,
            "out_octets": current_out_octets,
            "timestamp": now,
            "uptime": current_uptime
        }

        # Speed (Bits Per Second) = (Bytes * 8) / seconds
        in_bps = (delta_in * 8) / delta_time
        in_mbps = in_bps / 1_000_000.0

        out_bps = (delta_out * 8) / delta_time
        out_mbps = out_bps / 1_000_000.0

        if port_speed_mbps and port_speed_mbps > 0:
            in_util_pct = min(100.0, (in_mbps / port_speed_mbps) * 100.0)
            out_util_pct = min(100.0, (out_mbps / port_speed_mbps) * 100.0)
            return (round(in_util_pct, 2), round(out_util_pct, 2))
        
        return (None, None)

    # -------------------------------------------------------------------------
    # Asynchronous High-Level Device Polling & Cleaning Pipeline
    # -------------------------------------------------------------------------
    async def poll_device_metrics(self, device: Dict[str, Any]):
        """
        Polls device -> Sends raw data through Cleaning & Validation Pipeline -> Publishes JSON to Kafka
        """
        device_id = device["device_id"]
        ip = device["ip"]
        port = device.get("snmp_port", 161)
        community = device.get("snmp_community", "public")

        logger.debug(f"Starting SNMP poll for {device_id} ({ip}:{port})...")

        # 1. Fetch System Uptime (sysUpTime.0)
        uptime_val = await self._snmp_get(ip, port, community, OIDS["sys_uptime"])
        if uptime_val is None:
            logger.warning(f"Device {device_id} ({ip}:{port}) is UNREACHABLE via SNMP. Skipping cycle.")
            return

        current_uptime = int(uptime_val)

        # 2. Fetch CPU Utilization
        cpu_val = await self._snmp_get(ip, port, community, OIDS["cisco_cpu_5min"])
        if cpu_val is None:
            cpu_val = await self._snmp_get(ip, port, community, OIDS["host_cpu"])

        if cpu_val is not None:
            # === STAGE: DATA CLEANING & VALIDATION ===
            event, is_valid, err = DataCleaningPipeline.clean_and_validate(
                raw_device=device_id,
                event_type="metric",
                metric_name="cpu_utilization",
                raw_value=cpu_val,
                unit="percent",
                source="snmp",
                source_ip=ip,
                extra_metadata={"sys_uptime": current_uptime}
            )

            # === STAGE: KAFKA PUBLISH (If valid) ===
            if is_valid and event:
                self.producer.publish_event(KAFKA_TOPIC_METRICS, event)
                logger.info(f"[{device_id}] Validated & Published CPU: {event.value}% to Kafka topic '{KAFKA_TOPIC_METRICS}'")
            else:
                logger.warning(f"[{device_id}] CPU metric failed validation: {err}")

        # 3. Fetch Interface Tables via Async SNMP WALK
        descr_list = await self._snmp_walk(ip, port, community, OIDS["if_descr"])
        oper_list = await self._snmp_walk(ip, port, community, OIDS["if_oper_status"])
        in_octets_list = await self._snmp_walk(ip, port, community, OIDS["if_in_octets_hc"])
        out_octets_list = await self._snmp_walk(ip, port, community, OIDS["if_out_octets_hc"])
        speed_list = await self._snmp_walk(ip, port, community, OIDS["if_high_speed"])

        names = {idx: str(val) for idx, val in descr_list}
        statuses = {idx: int(val) for idx, val in oper_list}
        in_bytes = {idx: int(val) for idx, val in in_octets_list}
        out_bytes = {idx: int(val) for idx, val in out_octets_list}
        speeds = {idx: float(val) if float(val) > 0 else 1000.0 for idx, val in speed_list}

        for idx, raw_if_name in names.items():
            oper_status = statuses.get(idx, 1)

            # If interface is down (oper_status == 2), emit clean discrete event to events topic!
            if oper_status == 2:
                down_event, is_valid, _ = DataCleaningPipeline.clean_and_validate(
                    raw_device=device_id,
                    event_type="trap",
                    metric_name="interface_state",
                    raw_value="DOWN",
                    unit="state",
                    source="snmp",
                    source_ip=ip,
                    extra_metadata={"interface": raw_if_name, "if_index": idx, "status": "DOWN"}
                )
                if is_valid and down_event:
                    self.producer.publish_event(KAFKA_TOPIC_EVENTS, down_event)
                    logger.warning(f"[{device_id}] Interface {down_event.metadata.get('interface')} is DOWN! Alert sent to '{KAFKA_TOPIC_EVENTS}'")

            # Calculate Bandwidth Utilization
            if idx in in_bytes and idx in out_bytes:
                port_speed = speeds.get(idx, 1000.0)
                in_util, out_util = self._compute_rate_and_utilization(
                    device_id=device_id,
                    port_index=idx,
                    current_in_octets=in_bytes[idx],
                    current_out_octets=out_bytes[idx],
                    current_uptime=current_uptime,
                    port_speed_mbps=port_speed
                )

                if in_util is not None:
                    max_util = max(in_util, out_util)
                    # Clean and validate interface utilization
                    util_event, is_valid, _ = DataCleaningPipeline.clean_and_validate(
                        raw_device=device_id,
                        event_type="metric",
                        metric_name="interface_utilization",
                        raw_value=max_util,
                        unit="percent",
                        source="snmp",
                        source_ip=ip,
                        extra_metadata={
                            "interface": raw_if_name,
                            "if_index": idx,
                            "in_util_pct": in_util,
                            "out_util_pct": out_util,
                            "port_speed_mbps": port_speed
                        }
                    )
                    if is_valid and util_event:
                        self.producer.publish_event(KAFKA_TOPIC_METRICS, util_event)
                        logger.info(f"[{device_id}] {util_event.metadata.get('interface')} Util: {max_util}% -> Kafka '{KAFKA_TOPIC_METRICS}'")

    async def run_polling_loop(self, interval_seconds: int = 10):
        """Main periodic polling loop."""
        logger.info(f"SNMP Poller active! Polling {len(DEVICES_INVENTORY)} devices every {interval_seconds}s...")
        while True:
            tasks = [self.poll_device_metrics(dev) for dev in DEVICES_INVENTORY]
            await asyncio.gather(*tasks, return_exceptions=True)
            await asyncio.sleep(interval_seconds)
