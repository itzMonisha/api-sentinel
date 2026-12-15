package com.sentinel.modules.ai.repository;

import com.sentinel.modules.ai.entity.GeneratedTestSuite;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface GeneratedTestSuiteRepository extends JpaRepository<GeneratedTestSuite, UUID> {

    List<GeneratedTestSuite> findByProjectIdAndStatusOrderByCreatedAtDesc(UUID projectId, String status, Pageable pageable);

    List<GeneratedTestSuite> findByEndpointIdOrderByCreatedAtDesc(UUID endpointId, Pageable pageable);

    List<GeneratedTestSuite> findByProjectIdOrderByCreatedAtDesc(UUID projectId, Pageable pageable);

    Optional<GeneratedTestSuite> findByIdAndProjectId(UUID id, UUID projectId);
}
