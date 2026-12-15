package com.sentinel.modules.ai.repository;

import com.sentinel.modules.ai.entity.TelemetryRollup;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface TelemetryRollupRepository extends JpaRepository<TelemetryRollup, UUID> {

    Optional<TelemetryRollup> findByEndpointIdAndBucketGranularityAndBucketTimestamp(
            UUID endpointId,
            String bucketGranularity,
            Instant bucketTimestamp
    );

    List<TelemetryRollup> findByEndpointIdAndStatusAndBucketTimestampAfterOrderByBucketTimestampDesc(
            UUID endpointId,
            String status,
            Instant since,
            Pageable pageable
    );

    List<TelemetryRollup> findByProjectIdAndBucketTimestampBetweenOrderByBucketTimestampDesc(
            UUID projectId,
            Instant start,
            Instant end,
            Pageable pageable
    );
}
