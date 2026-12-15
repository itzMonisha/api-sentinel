package com.sentinel.modules.ai.repository;

import com.sentinel.modules.ai.entity.Anomaly;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.stereotype.Repository;
import jakarta.persistence.LockModeType;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AnomalyRepository extends JpaRepository<Anomaly, UUID> {

    List<Anomaly> findByProjectIdAndStatusOrderByLastSeenAtDesc(UUID projectId, String status, Pageable pageable);

    List<Anomaly> findByEndpointIdAndStatusOrderByDetectedAtDesc(UUID endpointId, String status, Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Anomaly> findFirstByEndpointIdAndAnomalyTypeAndStatusOrderByLastSeenAtDesc(
            UUID endpointId,
            String anomalyType,
            String status
    );
}
