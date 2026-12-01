package com.garuda.nms.site.repository;

import com.garuda.nms.site.entity.SiteUnderlayEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface SiteUnderlayRepository extends JpaRepository<SiteUnderlayEntity, UUID> {

    // 1. Find all underlays for a given site
    @Query(value = "SELECT * FROM site_underlays WHERE site_id = :siteId ORDER BY name ASC", nativeQuery = true)
    List<SiteUnderlayEntity> findBySiteIdNative(@Param("siteId") UUID siteId);

    // 2. Find underlay by ID
    @Query(value = "SELECT * FROM site_underlays WHERE id = :id", nativeQuery = true)
    Optional<SiteUnderlayEntity> findByIdNative(@Param("id") UUID id);

    // 3. Count online underlays for a site
    @Query(value = "SELECT COUNT(*) FROM site_underlays WHERE site_id = :siteId AND status = 'Online'", nativeQuery = true)
    int countOnlineUnderlaysNative(@Param("siteId") UUID siteId);

    // 4. Update telemetry metrics for an underlay
    @Modifying
    @Query(value = """
        UPDATE site_underlays 
        SET status = :status,
            latency_ms = COALESCE(:latencyMs, latency_ms),
            jitter_ms = COALESCE(:jitterMs, jitter_ms),
            loss_percent = COALESCE(:lossPercent, loss_percent),
            updated_at = NOW()
        WHERE id = :id
    """, nativeQuery = true)
    void updateTelemetryNative(
            @Param("id") UUID id,
            @Param("status") String status,
            @Param("latencyMs") Double latencyMs,
            @Param("jitterMs") Double jitterMs,
            @Param("lossPercent") Double lossPercent
    );
}