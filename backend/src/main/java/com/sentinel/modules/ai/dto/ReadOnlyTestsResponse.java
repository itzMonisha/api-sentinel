package com.sentinel.modules.ai.dto;

import java.util.List;
import java.util.UUID;

public record ReadOnlyTestsResponse(
        UUID projectId,
        UUID suiteId,
        UUID endpointId,
        boolean readOnlyEnforced,
        boolean dryRun,
        int totalExecuted,
        int passed,
        int failed,
        int skipped,
        List<TestCaseExecutionResult> results
) {
}
