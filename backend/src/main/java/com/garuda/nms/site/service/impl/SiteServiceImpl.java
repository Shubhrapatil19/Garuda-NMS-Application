package com.garuda.nms.site.service.impl;

import com.garuda.nms.site.dto.request.CreateSiteRequestDto;
import com.garuda.nms.site.dto.request.UpdateSiteHealthRequestDto;
import com.garuda.nms.site.dto.response.NodeResponseDto;
import com.garuda.nms.site.dto.response.SiteResponseDto;
import com.garuda.nms.site.dto.response.UnderlayResponseDto;
import com.garuda.nms.site.entity.SiteEntity;
import com.garuda.nms.site.entity.SiteUnderlayEntity;
import com.garuda.nms.site.exception.DuplicateSiteException;
import com.garuda.nms.site.exception.SiteNotFoundException;
import com.garuda.nms.site.repository.SiteRepository;
import com.garuda.nms.site.repository.SiteUnderlayNodeRepository;
import com.garuda.nms.site.repository.SiteUnderlayRepository;
import com.garuda.nms.site.service.SiteService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class SiteServiceImpl implements SiteService {

    private final SiteRepository siteRepository;
    private final SiteUnderlayRepository underlayRepository;
    private final SiteUnderlayNodeRepository nodeRepository;

    @Override
    @Transactional
    public SiteResponseDto createSite(CreateSiteRequestDto request) {
        log.info("Creating new site with service ID: {}", request.getServiceId());

        if (siteRepository.existsByServiceIdNative(request.getServiceId())) {
            throw new DuplicateSiteException("Site with Service ID '" + request.getServiceId() + "' already exists");
        }

        SiteEntity entity = SiteEntity.builder()
                .organizationId(request.getOrganizationId())
                .deviceId(request.getDeviceId())
                .serviceId(request.getServiceId())
                .siteName(request.getSiteName())
                .state(request.getState())
                .location(request.getLocation())
                .cpeRouter(request.getCpeRouter())
                .routerModel(request.getRouterModel())
                .totalUnderlays(2)
                .onlineUnderlays(2)
                .status("Online")
                .build();

        SiteEntity saved = siteRepository.save(entity);

        // Auto-provision default Dual Underlays for the site
        provisionDefaultUnderlays(saved.getId(), saved.getSiteName());

        return mapToSiteResponse(saved, false);
    }

    @Override
    @Transactional(readOnly = true)
    public List<SiteResponseDto> getAllSites(String search, String state, String status) {
        log.debug("Fetching sites with search: {}, state: {}, status: {}", search, state, status);

        List<SiteEntity> entities = siteRepository.findAllFilteredNative(
                (search != null && !search.isBlank()) ? search.trim() : null,
                (state != null && !state.isBlank()) ? state.trim() : null,
                (status != null && !status.isBlank()) ? status.trim() : null
        );

        return entities.stream()
                .map(site -> mapToSiteResponse(site, false))
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public SiteResponseDto getSiteById(UUID siteId) {
        log.debug("Fetching site details for ID: {}", siteId);

        SiteEntity site = siteRepository.findByIdNative(siteId)
                .orElseThrow(() -> new SiteNotFoundException("Site not found with ID: " + siteId));

        return mapToSiteResponse(site, true);
    }

    @Override
    @Transactional(readOnly = true)
    public List<UnderlayResponseDto> getSiteUnderlays(UUID siteId) {
        if (!siteRepository.existsById(siteId)) {
            throw new SiteNotFoundException("Site not found with ID: " + siteId);
        }

        List<SiteUnderlayEntity> underlays = underlayRepository.findBySiteIdNative(siteId);

        return underlays.stream()
                .map(this::mapToUnderlayResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public void updateUnderlayHealth(UpdateSiteHealthRequestDto request) {
        log.info("Updating health for underlay ID: {}, status: {}", request.getUnderlayId(), request.getStatus());

        SiteUnderlayEntity underlay = underlayRepository.findByIdNative(request.getUnderlayId())
                .orElseThrow(() -> new SiteNotFoundException("Underlay not found with ID: " + request.getUnderlayId()));

        // 1. Update underlay metrics
        underlayRepository.updateTelemetryNative(
                request.getUnderlayId(),
                request.getStatus(),
                request.getLatencyMs(),
                request.getJitterMs(),
                request.getLossPercent()
        );

        // 2. Recompute Site overall status based on online underlays count
        UUID siteId = underlay.getSiteId();
        int onlineCount = underlayRepository.countOnlineUnderlaysNative(siteId);

        // Dual underlay logic:
        // 2 online -> "Online"
        // 1 online -> "Warning" (Single link failure)
        // 0 online -> "Offline" (Complete outage)
        String overallStatus;
        if (onlineCount >= 2) {
            overallStatus = "Online";
        } else if (onlineCount == 1) {
            overallStatus = "Warning";
        } else {
            overallStatus = "Offline";
        }

        siteRepository.updateHealthNative(siteId, onlineCount, overallStatus);
        log.info("Site ID: {} health updated: {}/2 online, status: {}", siteId, onlineCount, overallStatus);
    }

    @Override
    @Transactional(readOnly = true)
    public List<String> getDistinctStates() {
        return siteRepository.findDistinctStatesNative();
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, Long> getSiteSummaryCounts() {
        List<SiteEntity> allSites = siteRepository.findAll();

        long total = allSites.size();
        long online = allSites.stream().filter(s -> "Online".equalsIgnoreCase(s.getStatus())).count();
        long warning = allSites.stream().filter(s -> "Warning".equalsIgnoreCase(s.getStatus())).count();
        long offline = allSites.stream().filter(s -> "Offline".equalsIgnoreCase(s.getStatus())).count();

        Map<String, Long> counts = new LinkedHashMap<>();
        counts.put("total", total);
        counts.put("online", online);
        counts.put("warning", warning);
        counts.put("offline", offline);
        return counts;
    }

    // -------------------------------------------------------------------------
    // Helper Methods: Mapping & Default Provisioning
    // -------------------------------------------------------------------------

    private SiteResponseDto mapToSiteResponse(SiteEntity entity, boolean includeUnderlays) {
        SiteResponseDto.SiteResponseDtoBuilder builder = SiteResponseDto.builder()
                .id(entity.getId())
                .organizationId(entity.getOrganizationId())
                .deviceId(entity.getDeviceId())
                .serviceId(entity.getServiceId())
                .siteName(entity.getSiteName())
                .state(entity.getState())
                .location(entity.getLocation())
                .cpeRouter(entity.getCpeRouter())
                .routerModel(entity.getRouterModel())
                .totalUnderlays(entity.getTotalUnderlays())
                .onlineUnderlays(entity.getOnlineUnderlays())
                .status(entity.getStatus())
                .createdAt(entity.getCreatedAt())
                .updatedAt(entity.getUpdatedAt());

        if (includeUnderlays) {
            List<UnderlayResponseDto> underlays = underlayRepository.findBySiteIdNative(entity.getId())
                    .stream()
                    .map(this::mapToUnderlayResponse)
                    .collect(Collectors.toList());
            builder.underlays(underlays);
        }

        return builder.build();
    }

    private UnderlayResponseDto mapToUnderlayResponse(SiteUnderlayEntity entity) {
        List<NodeResponseDto> nodes = nodeRepository.findByUnderlayIdOrderedNative(entity.getId())
                .stream()
                .map(node -> NodeResponseDto.builder()
                        .id(node.getId())
                        .underlayId(node.getUnderlayId())
                        .nodeName(node.getNodeName())
                        .ipAddress(node.getIpAddress())
                        .rttMs(node.getRttMs())
                        .status(node.getStatus())
                        .hopOrder(node.getHopOrder())
                        .build())
                .collect(Collectors.toList());

        return UnderlayResponseDto.builder()
                .id(entity.getId())
                .siteId(entity.getSiteId())
                .name(entity.getName())
                .wanIp(entity.getWanIp())
                .status(entity.getStatus())
                .latencyMs(entity.getLatencyMs())
                .jitterMs(entity.getJitterMs())
                .lossPercent(entity.getLossPercent())
                .nodes(nodes)
                .build();
    }

    private void provisionDefaultUnderlays(UUID siteId, String siteName) {
        SiteUnderlayEntity inet = SiteUnderlayEntity.builder()
                .siteId(siteId)
                .name("TCL-INET1")
                .wanIp("103.21." + (new Random().nextInt(200) + 10) + ".5")
                .status("Online")
                .latencyMs(18.5)
                .jitterMs(1.2)
                .lossPercent(0.0)
                .build();

        SiteUnderlayEntity mpls = SiteUnderlayEntity.builder()
                .siteId(siteId)
                .name("TCL-MPLS1")
                .wanIp("10.240." + (new Random().nextInt(200) + 10) + ".1")
                .status("Online")
                .latencyMs(12.0)
                .jitterMs(0.8)
                .lossPercent(0.0)
                .build();

        underlayRepository.saveAll(List.of(inet, mpls));
    }
}