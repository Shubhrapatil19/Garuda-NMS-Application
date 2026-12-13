import asyncio
import logging
from typing import Dict, Any, Tuple
from pyasn1.codec.ber import decoder
from pyasn1.error import PyAsn1Error
from pysnmp.proto.api import v2c, v1

from config import SNMP_TRAP_PORT, KAFKA_TOPIC_EVENTS
from cleaner import DataCleaningPipeline
from producer import NmsKafkaProducer
from metrics import METRICS

logger = logging.getLogger("TrapReceiver")

# Standard RFC 3418 / RFC 2863 Trap OID mappings
STANDARD_TRAP_OIDS: Dict[str, Tuple[str, str, str]] = {
    "1.3.6.1.6.3.1.1.5.1": ("device_reboot", "coldStart", "state"),
    "1.3.6.1.6.3.1.1.5.2": ("device_reboot", "warmStart", "state"),
    "1.3.6.1.6.3.1.1.5.3": ("interface_state", "DOWN", "state"),
    "1.3.6.1.6.3.1.1.5.4": ("interface_state", "UP", "state"),
    "1.3.6.1.6.3.1.1.5.5": ("auth_failure", "AUTHENTICATION_FAILURE", "state"),
}

V1_GENERIC_TRAP_MAP: Dict[int, str] = {
    0: "1.3.6.1.6.3.1.1.5.1",  # coldStart
    1: "1.3.6.1.6.3.1.1.5.2",  # warmStart
    2: "1.3.6.1.6.3.1.1.5.3",  # linkDown
    3: "1.3.6.1.6.3.1.1.5.4",  # linkUp
    4: "1.3.6.1.6.3.1.1.5.5",  # authenticationFailure
}


def decode_snmp_trap_packet(data: bytes) -> Dict[str, Any]:
    """
    Decodes raw SNMPv2c or SNMPv1 Trap ASN.1 BER datagram into structured metadata.
    Raises ValueError if packet is not a valid SNMP trap.
    """
    varbinds: list = []
    trap_oid: str = ""
    community: str = ""
    version_label: str = "2c"

    try:
        whole_msg, _ = decoder.decode(data, asn1Spec=v2c.Message())
        community = str(v2c.apiMessage.get_community(whole_msg))
        pdu = v2c.apiMessage.get_pdu(whole_msg)
        varbinds = v2c.apiPDU.get_varbinds(pdu)
    except PyAsn1Error:
        try:
            whole_msg, _ = decoder.decode(data, asn1Spec=v1.Message())
            version_label = "1"
            community = str(v1.apiMessage.get_community(whole_msg))
            pdu = v1.apiMessage.get_pdu(whole_msg)
            generic_code = int(v1.apiTrapPDU.get_generic_trap(pdu))
            trap_oid = V1_GENERIC_TRAP_MAP.get(generic_code, f"v1.generic.{generic_code}")
            varbinds = v1.apiTrapPDU.get_varbinds(pdu)
        except Exception as exc:
            raise ValueError(f"Malformed SNMP ASN.1 packet: {exc}") from exc

    parsed_varbinds: Dict[str, str] = {}
    if_index: str = ""
    if_descr: str = ""
    if_oper_status: str = ""

    for oid_obj, val_obj in varbinds:
        oid_str = str(oid_obj)
        val_str = val_obj.prettyPrint()
        parsed_varbinds[oid_str] = val_str

        if oid_str == "1.3.6.1.6.3.1.1.4.1.0":
            trap_oid = val_str
        elif oid_str.startswith("1.3.6.1.2.1.2.2.1.1."):
            if_index = val_str
        elif oid_str.startswith("1.3.6.1.2.1.2.2.1.2."):
            if_descr = val_str
        elif oid_str.startswith("1.3.6.1.2.1.2.2.1.8."):
            if_oper_status = val_str

    if trap_oid in STANDARD_TRAP_OIDS:
        metric_name, default_val, unit = STANDARD_TRAP_OIDS[trap_oid]
        if metric_name == "interface_state" and if_oper_status in ("1", "up", "up(1)"):
            value = "UP"
        elif metric_name == "interface_state" and if_oper_status in ("2", "down", "down(2)"):
            value = "DOWN"
        else:
            value = default_val
    else:
        metric_name = "snmp_trap"
        value = trap_oid or "UNKNOWN_TRAP"
        unit = "state"

    return {
        "snmp_version": version_label,
        "community": community,
        "trap_oid": trap_oid,
        "metric_name": metric_name,
        "value": value,
        "unit": unit,
        "interface": if_descr or (f"ifIndex-{if_index}" if if_index else "system"),
        "if_index": if_index,
        "varbind_count": len(parsed_varbinds),
    }


class SnmpTrapProtocol(asyncio.DatagramProtocol):
    def __init__(self, producer: NmsKafkaProducer):
        self.producer = producer
        self.transport = None

    def connection_made(self, transport):
        self.transport = transport
        sockname = transport.get_extra_info("sockname")
        logger.info(f"SNMP Trap UDP Listener active on {sockname[0]}:{sockname[1]}")

    def datagram_received(self, data: bytes, addr: tuple):
        src_ip, src_port = addr
        METRICS.traps_received += 1
        logger.debug(f"Received UDP datagram ({len(data)} bytes) from {src_ip}:{src_port}")

        try:
            decoded = decode_snmp_trap_packet(data)
        except ValueError as err:
            logger.error(f"[QUARANTINE DLQ] Invalid SNMP trap packet from {src_ip}:{src_port}: {err}")
            DataCleaningPipeline.quarantine_raw_packet(
                {"source_ip": src_ip, "source_port": src_port, "raw_hex": data[:64].hex()},
                str(err),
            )
            return

        event, is_valid, err = DataCleaningPipeline.clean_and_validate(
            raw_device=src_ip,
            event_type="trap",
            metric_name=decoded["metric_name"],
            raw_value=decoded["value"],
            unit=decoded["unit"],
            source="snmp",
            source_ip=src_ip,
            extra_metadata={
                "trap_oid": decoded["trap_oid"],
                "interface": decoded["interface"],
                "if_index": decoded["if_index"],
                "snmp_version": decoded["snmp_version"],
                "raw_bytes_len": len(data),
            },
        )

        if is_valid and event:
            self.producer.publish_event(KAFKA_TOPIC_EVENTS, event)
            logger.warning(
                f"TRAP DELIVERED: [{event.device_id}] {decoded['metric_name']}={event.value} "
                f"(iface={event.metadata.get('interface')}) -> '{KAFKA_TOPIC_EVENTS}'"
            )
        else:
            logger.error(f"Trap rejected by validation pipeline: {err}")


async def start_trap_listener(producer: NmsKafkaProducer):
    loop = asyncio.get_running_loop()
    try:
        transport, _ = await loop.create_datagram_endpoint(
            lambda: SnmpTrapProtocol(producer),
            local_addr=("0.0.0.0", SNMP_TRAP_PORT),
        )
    except PermissionError:
        logger.warning(f"Binding to port {SNMP_TRAP_PORT} requires elevated privileges. Falling back to 1162.")
        transport, _ = await loop.create_datagram_endpoint(
            lambda: SnmpTrapProtocol(producer),
            local_addr=("0.0.0.0", 1162),
        )
    return transport
