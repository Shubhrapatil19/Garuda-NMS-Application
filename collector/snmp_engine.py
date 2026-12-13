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
    walk_cmd,
)

from config import (
    OIDS,
    DEVICES_INVENTORY,
    KAFKA_TOPIC_METRICS,
    KAFKA_TOPIC_EVENTS,
    SNMP_TIMEOUT_SECONDS,
    SNMP_RETRIES,
    MAX_CONCURRENT_POLLS,
)
from cleaner import DataCleaningPipeline
from producer import NmsKafkaProducer
from metrics import METRICS

logger = logging.getLogger("SnmpEngine")

MAX_COUNTER_32 = 2**32 - 1
MAX_COUNTER_64 = 2**64 - 1


def _is_valid_snmp_value(val: Any) -> bool:
    """Returns True only if PySNMP returned a concrete value (not NoSuchObject/NoSuchInstance/EndOfMibView)."""
    if val is None:
        return False
    return getattr(val, "isValue", True)


class SnmpCollectorEngine:
    def __init__(self, producer: NmsKafkaProducer, inventory: Optional[List[Dict[str, Any]]] = None):
        self.producer = producer
        self.inventory: List[Dict[str, Any]] = inventory if inventory is not None else DEVICES_INVENTORY
        self.snmp_engine = SnmpEngine()
        self._semaphore = asyncio.Semaphore(MAX_CONCURRENT_POLLS)

        # State cache for delta & rate calculations:
        # "device_id:port_index" -> {"in_octets": int, "out_octets": int, "timestamp": float, "uptime": int, "bits": 32|64}
        self.previous_interface_states: Dict[str, Dict[str, Any]] = {}
        # Tracks device reachability transitions (UP <-> DOWN)
        self.device_reachability: Dict[str, str] = {}
        # Tracks interface oper status transitions ("device_id:port_index" -> int)
        self.previous_oper_states: Dict[str, int] = {}

    def update_inventory(self, devices: List[Dict[str, Any]]):
        self.inventory = devices

    # -------------------------------------------------------------------------
    # Low-Level Async PySNMP Operations
    # -------------------------------------------------------------------------
    async def _snmp_get(
        self,
        ip: str,
        port: int,
        community: str,
        oid_str: str,
        timeout: float = SNMP_TIMEOUT_SECONDS,
        retries: int = SNMP_RETRIES,
    ) -> Optional[Any]:
        """Performs an asynchronous SNMP GET query for a single scalar OID."""
        try:
            transport = await UdpTransportTarget.create((ip, port), timeout=timeout, retries=retries)
            error_indication, error_status, error_index, var_binds = await get_cmd(
                self.snmp_engine,
                CommunityData(community, mpModel=1),
                transport,
                ContextData(),
                ObjectType(ObjectIdentity(oid_str)),
            )

            if error_indication:
                logger.debug(f"SNMP GET {oid_str} failed on {ip}:{port} - {error_indication}")
                return None
            if error_status:
                logger.debug(f"SNMP GET Error Status: {error_status.prettyPrint()} at index {error_index}")
                return None

            for var_bind in var_binds:
                val = var_bind[1]
                return val if _is_valid_snmp_value(val) else None
        except Exception as e:
            logger.error(f"Exception during SNMP GET {oid_str} to {ip}:{port}: {e}")
        return None

    async def _snmp_walk(
        self,
        ip: str,
        port: int,
        community: str,
        base_oid_str: str,
        timeout: float = SNMP_TIMEOUT_SECONDS,
        retries: int = SNMP_RETRIES,
    ) -> List[Tuple[str, Any]]:
        """
        Performs an asynchronous SNMP WALK to retrieve a table column.
        Returns a list of (index, value) tuples for valid values only.
        """
        results: List[Tuple[str, Any]] = []
        try:
            transport = await UdpTransportTarget.create((ip, port), timeout=timeout, retries=retries)
            base_oid = ObjectType(ObjectIdentity(base_oid_str))

            async for (error_indication, error_status, error_index, var_binds) in walk_cmd(
                self.snmp_engine,
                CommunityData(community, mpModel=1),
                transport,
                ContextData(),
                base_oid,
                lexicographicMode=False,
            ):
                if error_indication:
                    logger.debug(f"SNMP WALK {base_oid_str} failed on {ip}:{port} - {error_indication}")
                    break
                if error_status:
                    logger.debug(f"SNMP WALK Error Status: {error_status.prettyPrint()}")
                    break

                for var_bind in var_binds:
                    if var_bind is not None and _is_valid_snmp_value(var_bind[1]):
                        oid_full = str(var_bind[0])
                        index = oid_full.split(".")[-1]
                        results.append((index, var_bind[1]))
        except Exception as e:
            logger.error(f"Exception during SNMP WALK {base_oid_str} to {ip}:{port}: {e}")

        return results

    # -------------------------------------------------------------------------
    # Delta & Utilization Rate Computation (32-bit and 64-bit counter safe)
    # -------------------------------------------------------------------------
    def _compute_rate_and_utilization(
        self,
        device_id: str,
        port_index: str,
        current_in_octets: int,
        current_out_octets: int,
        current_uptime: int,
        port_speed_mbps: float,
        counter_bits: int = 64,
    ) -> Tuple[Optional[float], Optional[float]]:
        """Calculates Inbound & Outbound Utilization % with 32/64-bit wrap & reboot detection."""
        state_key = f"{device_id}:{port_index}"
        now = time.time()

        if state_key not in self.previous_interface_states:
            self.previous_interface_states[state_key] = {
                "in_octets": current_in_octets,
                "out_octets": current_out_octets,
                "timestamp": now,
                "uptime": current_uptime,
                "bits": counter_bits,
            }
            return (None, None)

        prev = self.previous_interface_states[state_key]
        delta_time = now - prev["timestamp"]
        if delta_time <= 0:
            return (None, None)

        # Device reboot detection via sysUpTime drop
        if current_uptime < prev["uptime"]:
            logger.warning(f"[{device_id}] Reboot detected (uptime dropped). Resetting counter baseline.")
            self.previous_interface_states[state_key] = {
                "in_octets": current_in_octets,
                "out_octets": current_out_octets,
                "timestamp": now,
                "uptime": current_uptime,
                "bits": counter_bits,
            }
            return (None, None)

        max_counter = MAX_COUNTER_64 if counter_bits == 64 else MAX_COUNTER_32

        delta_in = current_in_octets - prev["in_octets"]
        if delta_in < 0:
            delta_in = (max_counter - prev["in_octets"]) + current_in_octets + 1

        delta_out = current_out_octets - prev["out_octets"]
        if delta_out < 0:
            delta_out = (max_counter - prev["out_octets"]) + current_out_octets + 1

        self.previous_interface_states[state_key] = {
            "in_octets": current_in_octets,
            "out_octets": current_out_octets,
            "timestamp": now,
            "uptime": current_uptime,
            "bits": counter_bits,
        }

        in_mbps = ((delta_in * 8) / delta_time) / 1_000_000.0
        out_mbps = ((delta_out * 8) / delta_time) / 1_000_000.0

        if port_speed_mbps and port_speed_mbps > 0:
            in_util_pct = min(100.0, (in_mbps / port_speed_mbps) * 100.0)
            out_util_pct = min(100.0, (out_mbps / port_speed_mbps) * 100.0)
            return (round(in_util_pct, 2), round(out_util_pct, 2))

        return (None, None)

    def _emit_reachability_if_changed(self, device_id: str, ip: str, new_state: str, latency_ms: Optional[float] = None):
        prev_state = self.device_reachability.get(device_id)
        self.device_reachability[device_id] = new_state
        METRICS.device_states[device_id] = new_state

        if prev_state != new_state:
            event, is_valid, _ = DataCleaningPipeline.clean_and_validate(
                raw_device=device_id,
                event_type="trap" if new_state == "DOWN" else "heartbeat",
                metric_name="device_status",
                raw_value=new_state,
                unit="state",
                source="snmp",
                source_ip=ip,
                extra_metadata={
                    "previous_state": prev_state or "UNKNOWN",
                    **({"poll_latency_ms": latency_ms} if latency_ms is not None else {}),
                },
            )
            if is_valid and event:
                self.producer.publish_event(KAFKA_TOPIC_EVENTS, event)
                log_fn = logger.error if new_state == "DOWN" else logger.info
                log_fn(f"[{device_id}] Device reachability transition: {prev_state or 'INIT'} -> {new_state}")

    # -------------------------------------------------------------------------
    # Asynchronous High-Level Device Polling & Cleaning Pipeline
    # -------------------------------------------------------------------------
    async def poll_device_metrics(self, device: Dict[str, Any]):
        """Polls a single device under concurrency semaphore -> Cleans & Validates -> Publishes to Kafka."""
        async with self._semaphore:
            device_id = device["device_id"]
            ip = device["ip"]
            port = int(device.get("snmp_port", 161))
            community = device.get("snmp_community", "public")

            poll_start = time.perf_counter()
            uptime_val = await self._snmp_get(ip, port, community, OIDS["sys_uptime"])
            poll_latency_ms = round((time.perf_counter() - poll_start) * 1000.0, 2)

            if uptime_val is None:
                METRICS.snmp_polls_failed += 1
                logger.warning(f"Device {device_id} ({ip}:{port}) is UNREACHABLE via SNMP. Skipping cycle.")
                self._emit_reachability_if_changed(device_id, ip, "DOWN")
                return

            METRICS.snmp_polls_ok += 1
            METRICS.last_poll_epoch = time.time()
            current_uptime = int(uptime_val)
            self._emit_reachability_if_changed(device_id, ip, "UP", poll_latency_ms)

            # Publish SNMP RTT poll latency metric
            lat_event, is_valid, _ = DataCleaningPipeline.clean_and_validate(
                raw_device=device_id,
                event_type="metric",
                metric_name="snmp_poll_latency",
                raw_value=poll_latency_ms,
                unit="milliseconds",
                source="snmp",
                source_ip=ip,
                extra_metadata={"sys_uptime": current_uptime},
            )
            if is_valid and lat_event:
                self.producer.publish_event(KAFKA_TOPIC_METRICS, lat_event)

            # 1. Fetch CPU Utilization (Cisco enterprise OID -> HOST-RESOURCES-MIB average fallback)
            cpu_val = await self._snmp_get(ip, port, community, OIDS["cisco_cpu_5min"])
            if cpu_val is None:
                core_loads = await self._snmp_walk(ip, port, community, OIDS["host_cpu_table"])
                if core_loads:
                    try:
                        cpu_val = sum(float(v) for _, v in core_loads) / len(core_loads)
                    except (ValueError, TypeError):
                        cpu_val = None

            if cpu_val is not None:
                event, is_valid, err = DataCleaningPipeline.clean_and_validate(
                    raw_device=device_id,
                    event_type="metric",
                    metric_name="cpu_utilization",
                    raw_value=cpu_val,
                    unit="percent",
                    source="snmp",
                    source_ip=ip,
                    extra_metadata={"sys_uptime": current_uptime},
                )
                if is_valid and event:
                    self.producer.publish_event(KAFKA_TOPIC_METRICS, event)
                else:
                    logger.warning(f"[{device_id}] CPU metric rejected: {err}")

            # 2. Fetch Interface Tables via Async SNMP WALK (concurrently)
            descr_list, oper_list, hc_in_list, hc_out_list, hc_speed_list = await asyncio.gather(
                self._snmp_walk(ip, port, community, OIDS["if_descr"]),
                self._snmp_walk(ip, port, community, OIDS["if_oper_status"]),
                self._snmp_walk(ip, port, community, OIDS["if_in_octets_hc"]),
                self._snmp_walk(ip, port, community, OIDS["if_out_octets_hc"]),
                self._snmp_walk(ip, port, community, OIDS["if_high_speed"]),
            )

            counter_bits = 64
            in_octets_list = hc_in_list
            out_octets_list = hc_out_list
            speeds: Dict[str, float] = {}

            if not in_octets_list or not out_octets_list:
                # Automatic 32-bit IF-MIB fallback for older switches / simulators
                counter_bits = 32
                in_octets_list, out_octets_list, speed_32_list = await asyncio.gather(
                    self._snmp_walk(ip, port, community, OIDS["if_in_octets_32"]),
                    self._snmp_walk(ip, port, community, OIDS["if_out_octets_32"]),
                    self._snmp_walk(ip, port, community, OIDS["if_speed_32"]),
                )
                for idx, val in speed_32_list:
                    bps = float(val)
                    speeds[idx] = (bps / 1_000_000.0) if bps > 0 else 1000.0
            else:
                for idx, val in hc_speed_list:
                    mbps = float(val)
                    speeds[idx] = mbps if mbps > 0 else 1000.0

            names = {idx: str(val) for idx, val in descr_list}
            statuses = {idx: int(val) for idx, val in oper_list}
            in_bytes = {idx: int(val) for idx, val in in_octets_list}
            out_bytes = {idx: int(val) for idx, val in out_octets_list}

            for idx, raw_if_name in names.items():
                oper_status = statuses.get(idx)
                state_key = f"{device_id}:{idx}"
                prev_oper = self.previous_oper_states.get(state_key)

                if oper_status is not None:
                    self.previous_oper_states[state_key] = oper_status
                    state_str = "UP" if oper_status == 1 else "DOWN"
                    # Emit event on initial DOWN discovery OR any state transition (UP <-> DOWN)
                    if (prev_oper is None and oper_status != 1) or (prev_oper is not None and prev_oper != oper_status):
                        if_event, is_valid, _ = DataCleaningPipeline.clean_and_validate(
                            raw_device=device_id,
                            event_type="trap",
                            metric_name="interface_state",
                            raw_value=state_str,
                            unit="state",
                            source="snmp",
                            source_ip=ip,
                            extra_metadata={
                                "interface": raw_if_name,
                                "if_index": idx,
                                "status": state_str,
                                "previous_status": ("UP" if prev_oper == 1 else "DOWN") if prev_oper is not None else "UNKNOWN",
                            },
                        )
                        if is_valid and if_event:
                            self.producer.publish_event(KAFKA_TOPIC_EVENTS, if_event)
                            logger.warning(f"[{device_id}] Interface {if_event.metadata.get('interface')} state -> {state_str}")

                if idx in in_bytes and idx in out_bytes:
                    port_speed = speeds.get(idx, 1000.0)
                    in_util, out_util = self._compute_rate_and_utilization(
                        device_id=device_id,
                        port_index=idx,
                        current_in_octets=in_bytes[idx],
                        current_out_octets=out_bytes[idx],
                        current_uptime=current_uptime,
                        port_speed_mbps=port_speed,
                        counter_bits=counter_bits,
                    )

                    if in_util is not None and out_util is not None:
                        max_util = max(in_util, out_util)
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
                                "port_speed_mbps": port_speed,
                                "counter_bits": counter_bits,
                            },
                        )
                        if is_valid and util_event:
                            self.producer.publish_event(KAFKA_TOPIC_METRICS, util_event)

    async def run_polling_loop(self, interval_seconds: int = 10):
        """Main periodic polling loop."""
        logger.info(f"SNMP Poller active! Polling {len(self.inventory)} devices every {interval_seconds}s (max concurrency={MAX_CONCURRENT_POLLS})...")
        while True:
            cycle_start = time.perf_counter()
            tasks = [self.poll_device_metrics(dev) for dev in self.inventory]
            await asyncio.gather(*tasks, return_exceptions=True)
            elapsed = time.perf_counter() - cycle_start
            sleep_for = max(1.0, interval_seconds - elapsed)
            await asyncio.sleep(sleep_for)

    def close(self):
        try:
            self.snmp_engine.close_dispatcher()
        except Exception:
            pass
