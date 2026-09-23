from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class LoginRequest(BaseModel):
    username: str
    password: str


class DecisionRequest(BaseModel):
    approve: bool
    reason: str = ""


class ScreeningReviewRequest(BaseModel):
    action: Literal["follow_up", "ignore"]
    reason: str = ""


class ScreeningDetailsRequest(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    region: str = Field(min_length=1, max_length=120)
    amount: float | None = Field(default=None, ge=0)
    deadline: datetime | None = None

    @field_validator("title", "region")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("不能为空")
        return cleaned


class AgentRunRequest(BaseModel):
    target_date: date | None = None
    min_amount: float | None = Field(default=None, ge=0)
    max_amount: float | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def validate_amount_range(self):
        if self.min_amount is not None and self.max_amount is not None and self.min_amount > self.max_amount:
            raise ValueError("最低金额不能高于最高金额")
        return self


class SourceCollectionRequest(AgentRunRequest):
    source_url: str = Field(min_length=8, max_length=2048)


class SourceSettingsRequest(BaseModel):
    enabled: bool
    crawl_interval_minutes: Literal[30, 60, 120, 1440]


class FinalDecisionRequest(DecisionRequest):
    version_id: str


class DraftRequest(BaseModel):
    notes: str = ""


class ReviewRequest(BaseModel):
    roles: list[Literal["site_technical_lead", "evaluation_expert"]] = Field(
        default_factory=lambda: ["site_technical_lead", "evaluation_expert"],
        min_length=1,
        max_length=2,
    )
    rules: str = Field(default="", max_length=12000)


class RevisionRequest(BaseModel):
    reason: str = Field(min_length=1)
    content: str = Field(min_length=1)


class ImportOpportunityRequest(BaseModel):
    source_code: str
    external_id: str
    title: str
    region: str
    amount: float = Field(gt=0)
    deadline: datetime
    source_url: str
    category: str = "景观绿化工程"


class ResultRequest(BaseModel):
    result: Literal["won", "lost"]
    actual_cost: float | None = None
    actual_revenue: float | None = None
    payment_days: int | None = None


class ManualDeliveryRequest(BaseModel):
    delivery_channel: Literal["email"] = "email"
    email_delivered: bool
    bid_submitted: bool | None = None


class EnterpriseEvidenceRequest(BaseModel):
    evidence_type: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=255)
    reference_no: str = Field(default="", max_length=128)
    valid_until: datetime | None = None
    status: str = Field(default="needs_review", max_length=32)
    source_file: str = Field(default="", max_length=512)
    metadata: dict = Field(default_factory=dict)

    @field_validator("status")
    @classmethod
    def validate_status(cls, value: str) -> str:
        allowed = {"valid", "pending", "needs_review", "expired"}
        if value not in allowed:
            raise ValueError("资料状态无效")
        return value


class QualificationRequirement(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    required: bool = True


class QualificationAssessmentRequest(BaseModel):
    requirements: list[QualificationRequirement] = Field(min_length=1)
