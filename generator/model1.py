
import asyncio
from pysnmp.hlapi.v3arch.asyncio import (
    SnmpEngine,
    CommunityData,
    UdpTransportTarget,
    ContextData,
    ObjectType,
    ObjectIdentity,
    get_cmd,
)

async def main():
    engine = SnmpEngine()
    try:
        target = await UdpTransportTarget.create(
            ("127.0.0.1", 1161),
            timeout=3,
            retries=1
        )

        result = await get_cmd(
            engine,
            CommunityData("public", mpModel=1),
            target,
            ContextData(),
            ObjectType(ObjectIdentity("1.3.6.1.2.1.1.1.0")),
        )

        error, status, index, bindings = result

        if error:
            print("SNMP error:", error)
        elif status:
            print("SNMP status:", status.prettyPrint())
        else:
            for oid, value in bindings:
                print("OID:", oid)
                print("Value:", value.prettyPrint())
    finally:
        engine.close_dispatcher()

asyncio.run(main())
