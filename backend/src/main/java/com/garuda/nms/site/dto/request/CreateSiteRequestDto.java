package com.garuda.nms.site.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateSiteRequestDto {

    @NotNull(message = "Organization ID is required")
    private UUID organizationId;

    private UUID deviceId; // Optional: Link to physical device from inventory

    @NotBlank(message = "Service ID is required")
    @Size(max = 50, message = "Service ID cannot exceed 50 characters")
    private String serviceId;

    @NotBlank(message = "Site name is required")
    @Size(max = 100, message = "Site name cannot exceed 100 characters")
    private String siteName;

    @NotBlank(message = "State is required")
    @Size(max = 50, message = "State cannot exceed 50 characters")
    private String state;

    @NotBlank(message = "Location is required")
    @Size(max = 200, message = "Location cannot exceed 200 characters")
    private String location;

    @NotBlank(message = "CPE Router name is required")
    @Size(max = 100, message = "CPE Router name cannot exceed 100 characters")
    private String cpeRouter;

    private String routerModel;
}