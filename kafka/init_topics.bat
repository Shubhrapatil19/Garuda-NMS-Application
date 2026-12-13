@echo off
setlocal
set BOOTSTRAP=%1
if "%BOOTSTRAP%"=="" set BOOTSTRAP=127.0.0.1:9092

echo Creating governed Garuda NMS Kafka topics on %BOOTSTRAP%...
call bin\windows\kafka-topics.bat --bootstrap-server %BOOTSTRAP% --create --if-not-exists --topic nms.normalized.metrics --partitions 3 --replication-factor 1 --config retention.ms=604800000 --config compression.type=producer
call bin\windows\kafka-topics.bat --bootstrap-server %BOOTSTRAP% --create --if-not-exists --topic nms.normalized.events  --partitions 3 --replication-factor 1 --config retention.ms=2592000000 --config compression.type=producer
call bin\windows\kafka-topics.bat --bootstrap-server %BOOTSTRAP% --create --if-not-exists --topic nms.raw.events         --partitions 3 --replication-factor 1 --config retention.ms=259200000 --config compression.type=producer
call bin\windows\kafka-topics.bat --bootstrap-server %BOOTSTRAP% --create --if-not-exists --topic nms.dlq.events         --partitions 3 --replication-factor 1 --config retention.ms=1209600000 --config compression.type=producer

echo.
echo Active topics:
call bin\windows\kafka-topics.bat --bootstrap-server %BOOTSTRAP% --list
endlocal
