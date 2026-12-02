package com.garuda.nms.site.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "sites")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SiteEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "organization_id", nullable = false)
    private UUID organizationId;

    @Column(name = "device_id")
    private UUID deviceId;

    @Column(name = "service_id", nullable = false, unique = true, length = 50)
    private String serviceId;

    @Column(name = "site_name", nullable = false, length = 100)
    private String siteName;

    @Column(name = "state", nullable = false, length = 50)
    private String state;

    @Column(name = "location", nullable = false, length = 200)
    private String location;

    @Column(name = "cpe_router", nullable = false, length = 100)
    private String cpeRouter;

    @Column(name = "router_model", length = 100)
    private String routerModel;

    @Column(name = "total_underlays", nullable = false)
    @Builder.Default
    private Integer totalUnderlays = 2;

    @Column(name = "online_underlays", nullable = false)
    @Builder.Default
    private Integer onlineUnderlays = 2;

    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private String status = "Online";

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private OffsetDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private OffsetDateTime updatedAt;
}