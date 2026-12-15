from __future__ import annotations

from enum import Enum
from typing import Optional
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.telemetry import HttpMethodEnum


class AssertionTypeEnum(str, Enum):
    STATUS_CODE_EQUALS = "STATUS_CODE_EQUALS"
    STATUS_CODE_IN_RANGE = "STATUS_CODE_IN_RANGE"
    RESPONSE_TIME_BELOW = "RESPONSE_TIME_BELOW"
    HEADER_EXISTS = "HEADER_EXISTS"
    CONTENT_TYPE_MATCHES = "CONTENT_TYPE_MATCHES"
    JSON_FIELD_EXISTS = "JSON_FIELD_EXISTS"
    JSON_FIELD_EQUALS = "JSON_FIELD_EQUALS"
    OPENAPI_SCHEMA_MATCH = "OPENAPI_SCHEMA_MATCH"


class TestCategoryEnum(str, Enum):
    POSITIVE = "POSITIVE"
    NEGATIVE = "NEGATIVE"
    BOUNDARY = "BOUNDARY"
    AUTH = "AUTH"
    CONTRACT = "CONTRACT"


class AssertionSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: AssertionTypeEnum
    target: Optional[str] = Field(default=None, max_length=255)
    expected: str = Field(..., min_length=1, max_length=500)


class GeneratedTestCaseSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=150)
    case_id: UUID = Field(default_factory=uuid4)
    category: TestCategoryEnum
    http_method: HttpMethodEnum
    target_path: str = Field(..., min_length=1, max_length=500)
    headers: dict[str, str] = Field(default_factory=dict)
    query_params: dict[str, str] = Field(default_factory=dict)
    request_body: Optional[str] = Field(default=None, max_length=32768)
    assertions: list[AssertionSpec] = Field(..., min_length=1, max_length=15)
    rationale: Optional[str] = Field(default=None, max_length=1000)
    safe_to_execute: bool = False
    manual_review_reason: Optional[str] = Field(default=None, max_length=500)
    curl_command: str = Field(default="", max_length=32768)
    pytest_assertions: str = Field(default="", max_length=32768)


class TestGenerationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    endpoint_id: UUID
    endpoint_name: str = Field(..., min_length=1, max_length=255)
    http_method: HttpMethodEnum
    target_path: str = Field(..., min_length=1, max_length=500)
    headers: dict[str, str] = Field(default_factory=dict, max_length=30)
    request_schema: Optional[str] = Field(default=None, max_length=65536)
    response_schema: Optional[str] = Field(default=None, max_length=65536)
    openapi_snippet: Optional[str] = Field(default=None, max_length=65536)
    categories: list[TestCategoryEnum] = Field(
        default_factory=lambda: [
            TestCategoryEnum.POSITIVE,
            TestCategoryEnum.NEGATIVE,
            TestCategoryEnum.AUTH,
            TestCategoryEnum.BOUNDARY,
            TestCategoryEnum.CONTRACT,
        ],
        min_length=1,
        max_length=5,
    )
    max_cases: int = Field(default=10, ge=1, le=20)

    @model_validator(mode="after")
    def validate_path_is_relative(self) -> "TestGenerationRequest":
        parsed = urlsplit(self.target_path)
        if (
            not self.target_path.startswith("/")
            or parsed.scheme
            or parsed.netloc
            or parsed.query
            or parsed.fragment
            or "\\" in self.target_path
            or any(ord(char) < 32 for char in self.target_path)
            or any(segment in {".", ".."} for segment in parsed.path.split("/"))
        ):
            raise ValueError("target_path must be a relative path from the registered endpoint")
        return self


class GeneratedTestSuiteSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    project_id: UUID
    endpoint_id: UUID
    title: str = Field(..., min_length=1, max_length=200)
    status: str = Field(default="PENDING_REVIEW", max_length=30)
    generation_strategy: str = Field(default="OPENAPI_AND_RISK", max_length=50)
    test_cases: list[GeneratedTestCaseSpec] = Field(..., min_length=1, max_length=20)
    model_used: str = Field(default="openapi-rule-synthesizer", max_length=100)
    rationale: str = Field(default="", max_length=4000)
