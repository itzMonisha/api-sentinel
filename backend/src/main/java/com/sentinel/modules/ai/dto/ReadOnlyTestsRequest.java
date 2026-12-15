package com.sentinel.modules.ai.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

import java.util.UUID;

public record ReadOnlyTestsRequest(
        UUID suiteId,
        UUID endpointId,
        @Min(1) @Max(20) Integer maxCases,
        Boolean dryRun,
        Boolean readOnlyOnly
) {
}
