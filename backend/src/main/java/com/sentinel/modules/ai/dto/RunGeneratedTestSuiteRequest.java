package com.sentinel.modules.ai.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

public record RunGeneratedTestSuiteRequest(
        @Min(1) @Max(20) Integer maxCases,
        Boolean dryRun
) {
}
