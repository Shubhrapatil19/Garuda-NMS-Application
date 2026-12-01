package com.garuda.nms.site.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "site_underlay_nodes")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SiteUnderlayNodeEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "underlay_id", nullable = false)
    private UUID underlayId;

    @Column(name = "node_name", nullable = false, length = 50)
    private String nodeName;

    @Column(name = "ip_address", nullable = false, length = 50)
    private String ipAddress;

    @Column(name = "rtt_ms", nullable = false)
    @Builder.Default
    private Double rttMs = 0.0;

    @Column(name = "status", nullable = false, length = 20)
    @Builder.Default
    private String status = "Online";

    @Column(name = "hop_order", nullable = false)
    private Integer hopOrder;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private OffsetDateTime createdAt;
}