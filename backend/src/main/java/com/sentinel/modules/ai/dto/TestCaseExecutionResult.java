package com.sentinel.modules.ai.dto;

import java.util.UUID;

public record TestCaseExecutionResult(
        UUID testCaseId,
        String name,
        String httpMethod,
        String status,
        Integer httpStatusCode,
        double responseTimeMs,
        String failureReason
) {
}
