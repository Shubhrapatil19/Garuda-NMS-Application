import os
from typing import List, Dict
from dotenv import load_dotenv

load_dotenv()

# Kafka Cluster Configuration
KAFKA_BOOTSTRAP_SERVERS = os.getenv("KAFKA_BOOTSTRAP_SERVERS", "192.168.1.50:9092")
KAFKA_TOPIC_METRICS = os.getenv("KAFKA_TOPIC_METRICS", "nms.normalized.metrics")
KAFKA_TOPIC_EVENTS = os.getenv("KAFKA_TOPIC_EVENTS", "nms.normalized.events")
KAFKA_TOPIC_RAW = os.getenv("KAFKA_TOPIC_RAW", "nms.raw.events")

# SNMP Polling Configurations
SNMP_POLL_INTERVAL_SECONDS = int(os.getenv("SNMP_POLL_INTERVAL", "10"))
SNMP_TRAP_PORT = int(os.getenv("SNMP_TRAP_PORT", "162"))

# Monitored Devices Inventory
# Configure the IPs where the Infra team's SNMP generator or routers are running
DEVICES_INVENTORY: List[Dict] = [
    {
        "device_id": os.getenv("DEVICE_1_ID", "cr01-nyc"),
        "ip": os.getenv("DEVICE_1_IP", "10.240.1.1"),
        "snmp_community": os.getenv("DEVICE_1_COMMUNITY", "public"),
        "snmp_port": int(os.getenv("DEVICE_1_PORT", "161")),
        "snmp_version": "2c"
    },
    {
        "device_id": os.getenv("DEVICE_2_ID", "sw04-tor"),
        "ip": os.getenv("DEVICE_2_IP", "10.240.4.15"),
        "snmp_community": os.getenv("DEVICE_2_COMMUNITY", "public"),
        "snmp_port": int(os.getenv("DEVICE_2_PORT", "161")),
        "snmp_version": "2c"
    }
]

# Standard Standard & Enterprise OIDs
OIDS = {
    # System & CPU
    "sys_uptime": "1.3.6.1.2.1.1.3.0",                # sysUpTime.0 (Timeticks)
    "cisco_cpu_5min": "1.3.6.1.4.1.9.9.109.1.1.1.1.5.1", # cpmCPUTotal5minRev
    "host_cpu": "1.3.6.1.2.1.25.3.3.1.2.1",          # hrProcessorLoad (Generic Linux/Windows/Snmpsim)
    
    # Interface Tables (IF-MIB & ifXTable)
    "if_descr": "1.3.6.1.2.1.2.2.1.2",               # Port name (e.g. GigabitEthernet0/1)
    "if_oper_status": "1.3.6.1.2.1.2.2.1.8",          # 1=UP, 2=DOWN
    "if_admin_status": "1.3.6.1.2.1.2.2.1.7",         # 1=UP, 2=DOWN
    "if_in_octets_hc": "1.3.6.1.2.1.31.1.1.1.6",     # 64-bit Inbound Bytes
    "if_out_octets_hc": "1.3.6.1.2.1.31.1.1.1.10",   # 64-bit Outbound Bytes
    "if_high_speed": "1.3.6.1.2.1.31.1.1.1.15"       # Speed in Mbps (e.g. 1000 = 1Gbps)
}
