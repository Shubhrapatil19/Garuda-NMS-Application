package com.garuda.nms.site.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class NodeResponseDto {
    private UUID id;
    private UUID underlayId;
    private String nodeName;
    private String ipAddress;
    private Double rttMs;
    private String status;
    private Integer hopOrder;
}