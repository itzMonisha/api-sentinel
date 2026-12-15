package com.sentinel.modules.ai.repository;

import com.sentinel.modules.ai.entity.RootCauseReport;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface RootCauseReportRepository extends JpaRepository<RootCauseReport, UUID> {

    Optional<RootCauseReport> findFirstByIncidentIdOrderByCreatedAtDesc(UUID incidentId);

    List<RootCauseReport> findByProjectIdAndStatusOrderByCreatedAtDesc(UUID projectId, String status, Pageable pageable);

    List<RootCauseReport> findByProjectIdOrderByCreatedAtDesc(UUID projectId, Pageable pageable);

    Optional<RootCauseReport> findByIdAndProjectId(UUID id, UUID projectId);

    Optional<RootCauseReport> findFirstByProjectIdAndSourceTypeAndSourceIdOrderByCreatedAtDesc(
            UUID projectId,
            String sourceType,
            String sourceId
    );
}
