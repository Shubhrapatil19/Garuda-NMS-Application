package com.garuda.nms.site.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UnderlayResponseDto {
    private UUID id;
    private UUID siteId;
    private String name;
    private String wanIp;
    private String status;
    private Double latencyMs;
    private Double jitterMs;
    private Double lossPercent;

    // Ordered hops for topology rendering
    private List<NodeResponseDto> nodes;
}