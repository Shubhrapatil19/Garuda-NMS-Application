"""
Quick SNMP Connectivity Test Tool (PySNMP 7.x Async Engine)
Usage:
    python test_snmp_ping.py <IP> [COMMUNITY] [PORT]

Example:
    python test_snmp_ping.py 192.168.1.30 public 161
"""

import sys
import asyncio
from pysnmp.hlapi.asyncio import (
    SnmpEngine,
    CommunityData,
    UdpTransportTarget,
    ContextData,
    ObjectType,
    ObjectIdentity,
    get_cmd
)

async def test_snmp_connection(ip: str, community: str = "public", port: int = 161):
    print("=" * 65)
    print(f"Testing SNMP connection to {ip}:{port} (Community: '{community}')...")
    print("=" * 65)

    engine = SnmpEngine()
    try:
        transport = await UdpTransportTarget.create((ip, port), timeout=2.0, retries=1)
    except Exception as e:
        print(f"[FAIL] Could not initialize UDP socket to {ip}:{port}: {e}")
        return False

    # Test 1: Fetch sysUpTime (1.3.6.1.2.1.1.3.0)
    uptime_oid = "1.3.6.1.2.1.1.3.0"
    print(f"--> Sending SNMP GET for sysUpTime (OID: {uptime_oid})...")

    try:
        error_indication, error_status, error_index, var_binds = await get_cmd(
            engine,
            CommunityData(community, mpModel=1),  # mpModel=1 -> SNMPv2c
            transport,
            ContextData(),
            ObjectType(ObjectIdentity(uptime_oid))
        )

        if error_indication:
            print(f"\n[FAIL] SNMP query failed: {error_indication}")
            print("\nTroubleshooting Checklist:")
            print(f" 1. Is the generator/router running at {ip}?")
            print(f" 2. Is UDP port {port} open and permitted by Windows/Linux firewall?")
            print(f" 3. Is the community string '{community}' matching the router config?")
            return False

        elif error_status:
            print(f"\n[FAIL] SNMP Agent Error Status: {error_status.prettyPrint()} at index {error_index}")
            return False

        # If we got response
        for var_bind in var_binds:
            ticks = int(var_bind[1])
            seconds = ticks / 100.0
            print(f"\n[SUCCESS] sysUpTime received: {var_bind[1]} ({seconds:.1f} seconds since device boot)")

        # Test 2: Fetch System Description (sysDescr: 1.3.6.1.2.1.1.1.0)
        error_indication2, error_status2, _, var_binds2 = await get_cmd(
            engine,
            CommunityData(community, mpModel=1),
            transport,
            ContextData(),
            ObjectType(ObjectIdentity("1.3.6.1.2.1.1.1.0"))
        )
        if not error_indication2 and not error_status2:
            for vb in var_binds2:
                print(f"[SUCCESS] System Description: {vb[1]}")

        print("\n--> [PASSED] Your Python machine can talk to the Infra Generator via SNMP!")
        return True

    except Exception as e:
        print(f"[ERROR] Exception during SNMP test: {e}")
        return False


def main():
    if len(sys.argv) < 2:
        print("Error: Missing target IP.")
        print("Usage: python test_snmp_ping.py <IP> [COMMUNITY] [PORT]")
        print("Example: python test_snmp_ping.py 192.168.1.30 public 161")
        sys.exit(1)

    target_ip = sys.argv[1]
    community_str = sys.argv[2] if len(sys.argv) > 2 else "public"
    port_num = int(sys.argv[3]) if len(sys.argv) > 3 else 161

    asyncio.run(test_snmp_connection(target_ip, community_str, port_num))


if __name__ == "__main__":
    main()
