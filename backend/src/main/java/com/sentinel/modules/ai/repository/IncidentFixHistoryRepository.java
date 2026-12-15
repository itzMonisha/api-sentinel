package com.sentinel.modules.ai.repository;

import com.sentinel.modules.ai.entity.IncidentFixHistory;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface IncidentFixHistoryRepository extends JpaRepository<IncidentFixHistory, UUID> {

    List<IncidentFixHistory> findByIncidentIdOrderByCreatedAtDesc(UUID incidentId);

    Optional<IncidentFixHistory> findFirstByIncidentIdOrderByCreatedAtDesc(UUID incidentId);

    List<IncidentFixHistory> findByEndpointIdAndStatusOrderByCreatedAtDesc(UUID endpointId, String status, Pageable pageable);

    List<IncidentFixHistory> findByProjectIdAndStatusOrderByCreatedAtDesc(UUID projectId, String status, Pageable pageable);
}
