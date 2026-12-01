package com.garuda.nms.site.repository;

import com.garuda.nms.site.entity.SiteUnderlayNodeEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface SiteUnderlayNodeRepository extends JpaRepository<SiteUnderlayNodeEntity, UUID> {

    // 1. Fetch ordered topology hops for a given underlay circuit
    @Query(value = """
        SELECT * FROM site_underlay_nodes 
        WHERE underlay_id = :underlayId 
        ORDER BY hop_order ASC
    """, nativeQuery = true)
    List<SiteUnderlayNodeEntity> findByUnderlayIdOrderedNative(@Param("underlayId") UUID underlayId);
}