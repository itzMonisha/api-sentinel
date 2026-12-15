package com.sentinel.modules.ai.repository;

import com.sentinel.modules.ai.entity.ApiRequestObservation;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public interface ApiRequestObservationRepository extends JpaRepository<ApiRequestObservation, UUID> {

    List<ApiRequestObservation> findByProjectIdAndTraceIdOrderByObservedAtAsc(
            UUID projectId,
            String traceId,
            Pageable pageable
    );

    List<ApiRequestObservation> findByEndpointIdAndObservedAtAfterOrderByObservedAtDesc(
            UUID endpointId,
            Instant observedAt,
            Pageable pageable
    );
}
