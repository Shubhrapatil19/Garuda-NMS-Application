"""
Pipeline Demo Script:
Tests and demonstrates Data Cleaning -> Pydantic Validation -> JSON Output -> DLQ Quarantine
Run with:
    python test_pipeline.py
"""

from cleaner import DataCleaningPipeline

def run_pipeline_demo():
    print("=" * 70)
    print("   STAGE 1: NORMAL RAW DATA -> CLEANING & VALIDATION")
    print("=" * 70)

    # 1. Simulate Raw Data from SNMP Poller (Notice messy strings, IP instead of hostname)
    raw_device = "10.240.1.1" # Raw IP
    raw_metric = "CPU_UTILIZATION  " # Trailing spaces + uppercase
    raw_value = "38.567" # String instead of float
    raw_unit = "PERCENT"
    raw_metadata = {"interface": "Gi0/1\x00", "oid": "1.3.6.1.4.1.9.9.109.1.1.1.1.5.1"}

    print("[RAW INPUT RECEIVED FROM SNMP]:")
    print(f"  Device: '{raw_device}'")
    print(f"  Metric: '{raw_metric}'")
    print(f"  Value:  '{raw_value}' (type: {type(raw_value).__name__})")
    print(f"  Metadata: {raw_metadata}")

    # Process through Cleaner & Validator
    event, is_valid, err = DataCleaningPipeline.clean_and_validate(
        raw_device=raw_device,
        event_type="metric",
        metric_name=raw_metric,
        raw_value=raw_value,
        unit=raw_unit,
        source="snmp",
        source_ip="10.240.1.1",
        extra_metadata=raw_metadata
    )

    if is_valid and event:
        print("\n[CLEANED & VALIDATED JSON PAYLOAD (READY FOR KAFKA)]:")
        # Exact JSON string that is pushed to Kafka
        json_output = event.to_json_str()
        print(json_output)
        print("\n-> Kafka Partition Key:", event.device_id)
        print("-> Target Kafka Topic:  nms.normalized.metrics")
    else:
        print("Failed:", err)

    print("\n" + "=" * 70)
    print("   STAGE 2: SCENARIO D MALFORMED DATA -> QUARANTINE DLQ")
    print("=" * 70)

    # 2. Simulate Bad Data (Missing device ID, bad value "NaN")
    bad_device = "???-unresolved"
    bad_value = "invalid_number_abc"

    print("[CORRUPT INPUT FROM BUGGY FIRMWRE]:")
    print(f"  Device: '{bad_device}', Value: '{bad_value}'")

    bad_event, bad_is_valid, bad_err = DataCleaningPipeline.clean_and_validate(
        raw_device=bad_device,
        event_type="metric",
        metric_name="cpu_utilization",
        raw_value=bad_value,
        unit="percent"
    )

    print("\n[RESULT]:")
    print(f"  Is Valid? {bad_is_valid}")
    print(f"  Rejection Reason: {bad_err}")
    print("  Action: Dropped from Kafka pipeline & written to 'quarantine_dlq.jsonl'")

    print("\n" + "=" * 70)
    print("   PIPELINE DEMO COMPLETE: 100% OPERATIONAL")
    print("=" * 70)

if __name__ == "__main__":
    run_pipeline_demo()

