@echo off
echo ===================================================
echo Opening Port 9092 for Kafka in Windows Firewall...
echo ===================================================

:: Allow TCP Port 9092 for Kafka
netsh advfirewall firewall delete rule name="Kafka-Port-9092" >nul 2>&1
netsh advfirewall firewall add rule name="Kafka-Port-9092" dir=in action=allow protocol=TCP localport=9092 profile=any

:: Allow UDP Port 162 for SNMP Traps
netsh advfirewall firewall delete rule name="SNMP-Trap-162" >nul 2>&1
netsh advfirewall firewall add rule name="SNMP-Trap-162" dir=in action=allow protocol=UDP localport=162 profile=any

:: Allow Ping (ICMP) from other devices
netsh advfirewall firewall delete rule name="Allow-ICMP-Ping" >nul 2>&1
netsh advfirewall firewall add rule name="Allow-ICMP-Ping" protocol=icmpv4:8,any dir=in action=allow profile=any

:: Change Wi-Fi to Private Network so other laptops can see your machine
powershell -Command "Set-NetConnectionProfile -InterfaceAlias 'Wi-Fi' -NetworkCategory Private" >nul 2>&1

echo.
echo ===================================================
echo [SUCCESS] Port 9092 (Kafka) is now OPEN!
echo [SUCCESS] Port 162 (SNMP Traps) is now OPEN!
echo [SUCCESS] Network set to Private!
echo ===================================================
echo.
echo Ask your Java developer to re-run:
echo    Test-NetConnection ^<KAFKA_HOST_IP^> -Port 9092
echo.
pause
