package com.garuda.nms.site.controller;

import com.garuda.nms.auth.dto.response.ApiResponseDto;
import com.garuda.nms.site.dto.request.CreateSiteRequestDto;
import com.garuda.nms.site.dto.request.UpdateSiteHealthRequestDto;
import com.garuda.nms.site.dto.response.SiteResponseDto;
import com.garuda.nms.site.dto.response.UnderlayResponseDto;
import com.garuda.nms.site.service.SiteService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/sites")
@RequiredArgsConstructor
@Slf4j
@Tag(name = "Sites Insights & Dual Underlay Topology", description = "Endpoints for managing branch sites, topology hops, and telemetry health")
@SecurityRequirement(name = "BearerAuth")
public class SiteController {

    private final SiteService siteService;

    @PostMapping
    @Operation(summary = "Create a new Site", description = "Manually registers a new branch site and automatically provisions default Dual Underlays")
    public ResponseEntity<ApiResponseDto<SiteResponseDto>> createSite(
            @Valid @RequestBody CreateSiteRequestDto request
    ) {
        log.info("REST: Request to create site: {}", request.getSiteName());
        SiteResponseDto created = siteService.createSite(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponseDto.<SiteResponseDto>builder()
                        .success(true)
                        .message("Site created successfully")
                        .data(created)
                        .build());
    }

    @GetMapping
    @Operation(summary = "Get all Sites with filters", description = "Retrieves sites with optional search keyword, state, and status filters")
    public ResponseEntity<ApiResponseDto<List<SiteResponseDto>>> getAllSites(
            @Parameter(description = "Search by Site Name, Service ID, CPE Router, or Location")
            @RequestParam(required = false) String search,

            @Parameter(description = "Filter by Indian State (e.g., Maharashtra, Karnataka)")
            @RequestParam(required = false) String state,

            @Parameter(description = "Filter by status (Online, Warning, Offline)")
            @RequestParam(required = false) String status
    ) {
        log.info("REST: Request to get sites with search='{}', state='{}', status='{}'", search, state, status);
        List<SiteResponseDto> sites = siteService.getAllSites(search, state, status);
        return ResponseEntity.ok(ApiResponseDto.<List<SiteResponseDto>>builder()
                .success(true)
                .message("Sites retrieved successfully")
                .data(sites)
                .build());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get Site details by ID", description = "Retrieves full site details including nested Dual Underlays and ordered topology hops")
    public ResponseEntity<ApiResponseDto<SiteResponseDto>> getSiteById(
            @PathVariable UUID id
    ) {
        log.info("REST: Request to get site details for ID: {}", id);
        SiteResponseDto site = siteService.getSiteById(id);
        return ResponseEntity.ok(ApiResponseDto.<SiteResponseDto>builder()
                .success(true)
                .message("Site details retrieved successfully")
                .data(site)
                .build());
    }

    @GetMapping("/{id}/underlays")
    @Operation(summary = "Get Underlays and Topology for a Site", description = "Retrieves underlays and hop-by-hop nodes for dual underlay topology view")
    public ResponseEntity<ApiResponseDto<List<UnderlayResponseDto>>> getSiteUnderlays(
            @PathVariable UUID id
    ) {
        log.info("REST: Request to get underlays for site ID: {}", id);
        List<UnderlayResponseDto> underlays = siteService.getSiteUnderlays(id);
        return ResponseEntity.ok(ApiResponseDto.<List<UnderlayResponseDto>>builder()
                .success(true)
                .message("Underlays retrieved successfully")
                .data(underlays)
                .build());
    }

    @PatchMapping("/telemetry/underlay-health")
    @Operation(summary = "Update Underlay Health (Telemetry Poller)", description = "Updates latency, jitter, loss, and status for an underlay, recalculating site health")
    public ResponseEntity<ApiResponseDto<Void>> updateUnderlayHealth(
            @Valid @RequestBody UpdateSiteHealthRequestDto request
    ) {
        log.info("REST: Request to update underlay health: {}", request.getUnderlayId());
        siteService.updateUnderlayHealth(request);
        return ResponseEntity.ok(ApiResponseDto.<Void>builder()
                .success(true)
                .message("Underlay health updated and site status recalculated")
                .data(null)
                .build());
    }

    @GetMapping("/states")
    @Operation(summary = "Get distinct States for dropdown", description = "Returns a sorted list of unique states where sites are located")
    public ResponseEntity<ApiResponseDto<List<String>>> getDistinctStates() {
        log.info("REST: Request to get distinct states");
        List<String> states = siteService.getDistinctStates();
        return ResponseEntity.ok(ApiResponseDto.<List<String>>builder()
                .success(true)
                .message("States retrieved successfully")
                .data(states)
                .build());
    }

    @GetMapping("/summary-counts")
    @Operation(summary = "Get Site Summary Counts", description = "Returns total, online, warning, and offline site counts for dashboard badges")
    public ResponseEntity<ApiResponseDto<Map<String, Long>>> getSiteSummaryCounts() {
        log.info("REST: Request to get site summary counts");
        Map<String, Long> counts = siteService.getSiteSummaryCounts();
        return ResponseEntity.ok(ApiResponseDto.<Map<String, Long>>builder()
                .success(true)
                .message("Site summary counts retrieved successfully")
                .data(counts)
                .build());
    }
}