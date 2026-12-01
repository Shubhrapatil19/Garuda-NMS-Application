package com.garuda.nms.site.service;

import com.garuda.nms.site.dto.request.CreateSiteRequestDto;
import com.garuda.nms.site.dto.request.UpdateSiteHealthRequestDto;
import com.garuda.nms.site.dto.response.SiteResponseDto;
import com.garuda.nms.site.dto.response.UnderlayResponseDto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface SiteService {

    // 1. Create a new site manually
    SiteResponseDto createSite(CreateSiteRequestDto request);

    // 2. Get all sites with optional filters (search, state, status)
    List<SiteResponseDto> getAllSites(String search, String state, String status);

    // 3. Get detailed site information including nested underlays & topology hops
    SiteResponseDto getSiteById(UUID siteId);

    // 4. Get underlays and topology hops for a specific site
    List<UnderlayResponseDto> getSiteUnderlays(UUID siteId);

    // 5. Update health of an underlay circuit and recompute site health status
    void updateUnderlayHealth(UpdateSiteHealthRequestDto request);

    // 6. Get distinct state names for filter dropdown
    List<String> getDistinctStates();

    // 7. Get summary counts for header badges (Total, Online, Warning, Offline)
    Map<String, Long> getSiteSummaryCounts();
}