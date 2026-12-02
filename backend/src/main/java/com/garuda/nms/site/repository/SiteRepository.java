package com.garuda.nms.site.repository;

import com.garuda.nms.site.entity.SiteEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface SiteRepository extends JpaRepository<SiteEntity, UUID> {

    // 1. Check if Service ID already exists
    @Query(value = "SELECT COUNT(*) > 0 FROM sites WHERE service_id = :serviceId", nativeQuery = true)
    boolean existsByServiceIdNative(@Param("serviceId") String serviceId);

    // 2. Find Site by ID (Native SQL)
    @Query(value = "SELECT * FROM sites WHERE id = :id", nativeQuery = true)
    Optional<SiteEntity> findByIdNative(@Param("id") UUID id);

    // 3. Find Site by Service ID
    @Query(value = "SELECT * FROM sites WHERE service_id = :serviceId", nativeQuery = true)
    Optional<SiteEntity> findByServiceIdNative(@Param("serviceId") String serviceId);

    // 4. Find all sites with dynamic search, state filter, and status filter
    @Query(value = """
        SELECT * FROM sites 
        WHERE (:state IS NULL OR :state = '' OR LOWER(state) = LOWER(:state))
          AND (:status IS NULL OR :status = '' OR LOWER(status) = LOWER(:status))
          AND (
               :search IS NULL OR :search = '' 
               OR LOWER(site_name) LIKE LOWER(CONCAT('%', :search, '%'))
               OR LOWER(service_id) LIKE LOWER(CONCAT('%', :search, '%'))
               OR LOWER(cpe_router) LIKE LOWER(CONCAT('%', :search, '%'))
               OR LOWER(location) LIKE LOWER(CONCAT('%', :search, '%'))
          )
        ORDER BY created_at DESC
    """, nativeQuery = true)
    List<SiteEntity> findAllFilteredNative(
            @Param("search") String search,
            @Param("state") String state,
            @Param("status") String status
    );

    // 5. Update Site Health Counts and Overall Status (Atomic Update)
    @Modifying
    @Query(value = """
        UPDATE sites 
        SET online_underlays = :onlineUnderlays,
            status = :status,
            updated_at = NOW()
        WHERE id = :siteId
    """, nativeQuery = true)
    void updateHealthNative(
            @Param("siteId") UUID siteId,
            @Param("onlineUnderlays") Integer onlineUnderlays,
            @Param("status") String status
    );

    // 6. Get distinct list of states for filter dropdown on UI
    @Query(value = "SELECT DISTINCT state FROM sites ORDER BY state ASC", nativeQuery = true)
    List<String> findDistinctStatesNative();
}