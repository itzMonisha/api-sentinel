package com.sentinel.modules.ai.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.util.List;

public record GenerateTestSuiteRequest(
        List<@Size(max = 30) String> categories,
        @Min(1) @Max(20) Integer maxCases,
        @Size(max = 65536) String openapiSnippet
) {
}
