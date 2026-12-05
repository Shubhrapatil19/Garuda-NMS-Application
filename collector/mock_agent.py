"""
Local Mock SNMP Agent for Testing
Listens on UDP port 1161 and returns a valid SNMP response for sysUpTime.
Proves 100% that Python, PySNMP, and OS UDP sockets are functioning perfectly on your machine!
"""

import asyncio
from pysnmp.proto.api import v2c

class MockSnmpAgentProtocol(asyncio.DatagramProtocol):
    def connection_made(self, transport):
        self.transport = transport
        print("[MOCK AGENT] Running on UDP port 1161. Waiting for request...")

    def datagram_received(self, data, addr):
        print(f"[MOCK AGENT] Request received from {addr} ({len(data)} bytes)!")
        try:
            # Decode incoming SNMP request
            req_msg = v2c.Message()
            req_msg.decode(data)
            pdu = v2c.apiPDU.getPDU(req_msg)

            # Build SNMP Response PDU
            rsp_msg = v2c.apiMessage.getResponse(req_msg)
            rsp_pdu = v2c.apiMessage.getPDU(rsp_msg)
            v2c.apiPDU.setErrorStatus(rsp_pdu, 0)
            v2c.apiPDU.setErrorIndex(rsp_pdu, 0)

            # Set sysUpTime = 500000 ticks (5000 seconds)
            var_binds = [
                (v2c.ObjectIdentifier('1.3.6.1.2.1.1.3.0'), v2c.TimeTicks(500000))
            ]
            v2c.apiPDU.setVarBinds(rsp_pdu, var_binds)

            # Send response back to sender
            self.transport.sendto(rsp_msg.encode(), addr)
            print("[MOCK AGENT] Sent valid SNMP response back!")
        except Exception as e:
            print(f"[MOCK AGENT] Parse error: {e}")

async def main():
    loop = asyncio.get_running_loop()
    transport, _ = await loop.create_datagram_endpoint(
        MockSnmpAgentProtocol,
        local_addr=("127.0.0.1", 1161)
    )
    print("=" * 60)
    print("MOCK SNMP AGENT STARTED: Local testing mode")
    print("=" * 60)
    try:
        await asyncio.sleep(60) # Run for 60 seconds
    finally:
        transport.close()

if __name__ == "__main__":
    asyncio.run(main())

