package com.garuda.nms.site.dto.response;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SiteResponseDto {
    private UUID id;
    private UUID organizationId;
    private UUID deviceId;
    private String serviceId;
    private String siteName;
    private String state;
    private String location;
    private String cpeRouter;
    private String routerModel;
    private Integer totalUnderlays;
    private Integer onlineUnderlays;
    private String status;
    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;

    // When drilldown is clicked, nested underlays are included
    private List<UnderlayResponseDto> underlays;
}