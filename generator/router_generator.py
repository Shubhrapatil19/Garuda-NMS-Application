import time
import random
from pysnmp.entity import engine, config
from pysnmp.entity.rfc3413 import cmdrsp, context
from pysnmp.carrier.asyncio.dgram import udp
from pysnmp.proto.api import v2c
from pysnmp.smi import builder, instrum, exval
import asyncio

# --- Configuration ---
LISTEN_IP = "0.0.0.0"       # Listen on all interfaces
LISTEN_PORT = 1161          # Use 161 (requires admin) or 1161
COMMUNITY_STRING = "public" # SNMP Community String

snmp_engine = engine.SnmpEngine()

# 1. Transport setup (UDP socket)
config.addTransport(
    snmp_engine,
    udp.domainName,
    udp.UdpTransport().openServerMode((LISTEN_IP, LISTEN_PORT))
)

# 2. SNMP v2c Security configuration
config.addV1System(snmp_engine, 'my-area', COMMUNITY_STRING)
config.addVacmUser(snmp_engine, 2, 'my-area', 'noAuthNoPriv', (1, 3, 6), (1, 3, 6))

# 3. Setup SNMP context
snmp_context = context.SnmpContext(snmp_engine)

# 4. Mock OIDs (Simulating Router Metrics)
# 1.3.6.1.2.1.1.1.0  -> sysDescr (Router Model)
# 1.3.6.1.2.1.1.3.0  -> sysUpTime
# 1.3.6.1.2.1.2.2.1.10.1 -> ifInOctets (Port 1 Rx Bytes)
# 1.3.6.1.2.1.2.2.1.16.1 -> ifOutOctets (Port 1 Tx Bytes)

mib_builder = snmp_context.getMibInstrum().getMibBuilder()

MibScalarInstance, = mib_builder.importSymbols(
    'SNMPv2-SMI',
    'MibScalarInstance'
)

# Static and dynamic variables
sys_descr = MibScalarInstance((1, 3, 6, 1, 2, 1, 1, 1), (0,), v2c.OctetString('Simulated Cisco Core Router v1.0'))
mib_builder.exportSymbols('CUSTOM-ROUTER-MIB', sysDescr=sys_descr)

print(f"[+] Router SNMP Generator running on {LISTEN_IP}:{LISTEN_PORT}")
print(f"[+] Community: '{COMMUNITY_STRING}' | Waiting for NMS pull requests...")

# Register SNMP Command Responders (GET, GET-NEXT, GET-BULK)
cmdrsp.GetCommandResponder(snmp_engine, snmp_context)
cmdrsp.NextCommandResponder(snmp_engine, snmp_context)
cmdrsp.BulkCommandResponder(snmp_engine, snmp_context)

try:
    asyncio.get_event_loop().run_forever()
except KeyboardInterrupt:
    print("\n[-] Stopping generator.")