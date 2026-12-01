package com.garuda.nms.site.dto.request;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateSiteHealthRequestDto {

    @NotNull(message = "Underlay ID is required")
    private UUID underlayId;

    @NotNull(message = "Status is required (Online/Offline)")
    private String status;

    @Min(value = 0, message = "Latency cannot be negative")
    private Double latencyMs;

    @Min(value = 0, message = "Jitter cannot be negative")
    private Double jitterMs;

    @Min(value = 0, message = "Loss percent cannot be negative")
    @Max(value = 100, message = "Loss percent cannot exceed 100")
    private Double lossPercent;
}