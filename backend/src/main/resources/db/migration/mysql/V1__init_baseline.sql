-- API Sentinel — Baseline Database Migration (V1) for MySQL 8
-- Baseline system verification table

CREATE TABLE IF NOT EXISTS system_metadata (
    id VARCHAR(36) NOT NULL,
    `key` VARCHAR(100) NOT NULL,
    value TEXT NOT NULL,
    description VARCHAR(255),
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_system_metadata_key (`key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed initial system metadata
INSERT INTO system_metadata (id, `key`, value, description, created_at, updated_at)
VALUES 
    (UUID(), 'SCHEMA_VERSION', '1.0.0', 'API Sentinel database baseline schema version', UTC_TIMESTAMP(), UTC_TIMESTAMP()),
    (UUID(), 'PLATFORM_STATUS', 'OPERATIONAL', 'Initial system health status flag', UTC_TIMESTAMP(), UTC_TIMESTAMP()),
    (UUID(), 'INITIALIZED_AT', DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%s.000Z'), 'System initialization timestamp in UTC', UTC_TIMESTAMP(), UTC_TIMESTAMP())
ON DUPLICATE KEY UPDATE updated_at = UTC_TIMESTAMP();

CREATE INDEX idx_system_metadata_key ON system_metadata(`key`);
