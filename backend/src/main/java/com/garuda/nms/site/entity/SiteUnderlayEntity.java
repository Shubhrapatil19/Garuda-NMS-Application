package com.garuda.nms.site.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "site_underlays")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SiteUnderlayEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "site_id", nullable = false)
    private UUID siteId;

    @Column(name = "name", nullable = false, length = 50)
    private String name;

    @Column(name = "wan_ip", nullable = false, length = 50)
    private String wanIp;

    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private String status = "Online";

    @Column(name = "latency_ms", nullable = false)
    @Builder.Default
    private Double latencyMs = 0.0;

    @Column(name = "jitter_ms", nullable = false)
    @Builder.Default
    private Double jitterMs = 0.0;

    @Column(name = "loss_percent", nullable = false)
    @Builder.Default
    private Double lossPercent = 0.0;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private OffsetDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private OffsetDateTime updatedAt;
}