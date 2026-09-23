from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from typing import Any
from uuid import uuid4


@dataclass(slots=True)
class QualificationItem:
    name: str
    verdict: str
    reason: str
    evidence_source: str | None = None


@dataclass(slots=True)
class QualificationAssessment:
    overall: str
    items: list[QualificationItem]


def assess_qualification(
    *,
    requirements: list[dict[str, Any]],
    evidence: list[dict[str, Any]],
    today: date | None = None,
) -> QualificationAssessment:
    assessment_date = today or date.today()
    items: list[QualificationItem] = []

    for requirement in requirements:
        name = str(requirement["name"]).strip()
        match = next(
            (item for item in evidence if str(item.get("name", "")).strip() == name),
            None,
        )
        if match is None:
            items.append(
                QualificationItem(
                    name=name,
                    verdict="insufficient_data",
                    reason="企业资料库中缺少对应证明材料",
                )
            )
            continue

        evidence_status = str(match.get("status", "valid"))
        if evidence_status == "expired":
            items.append(
                QualificationItem(
                    name=name,
                    verdict="not_met",
                    reason="企业资料库已将该证明材料标记为过期",
                    evidence_source=match.get("source"),
                )
            )
            continue
        if evidence_status != "valid":
            items.append(
                QualificationItem(
                    name=name,
                    verdict="insufficient_data",
                    reason="对应证明材料尚未审核为有效",
                    evidence_source=match.get("source"),
                )
            )
            continue

        valid_until = match.get("valid_until")
        if valid_until and valid_until < assessment_date:
            items.append(
                QualificationItem(
                    name=name,
                    verdict="not_met",
                    reason=f"证明材料已于 {valid_until.isoformat()} 过期",
                    evidence_source=match.get("source"),
                )
            )
            continue

        items.append(
            QualificationItem(
                name=name,
                verdict="met",
                reason="企业资料与招标要求匹配",
                evidence_source=match.get("source"),
            )
        )

    verdicts = {item.verdict for item in items}
    overall = (
        "not_met"
        if "not_met" in verdicts
        else "insufficient_data"
        if "insufficient_data" in verdicts
        else "met"
    )
    return QualificationAssessment(overall=overall, items=items)


class WorkflowError(ValueError):
    pass


@dataclass(slots=True)
class WorkflowEvent:
    event_type: str
    actor_role: str
    detail: str = ""
    created_at: datetime = field(
        default_factory=lambda: datetime.now(timezone.utc)
    )


@dataclass(slots=True)
class DocumentVersion:
    id: str
    number: int
    content_hash: str


@dataclass(slots=True)
class Approval:
    version_id: str
    reason: str


@dataclass(slots=True)
class BidWorkflow:
    status: str = "discovered"
    versions: list[DocumentVersion] = field(default_factory=list)
    final_approval: Approval | None = None
    events: list[WorkflowEvent] = field(default_factory=list)

    @classmethod
    def new(cls) -> "BidWorkflow":
        return cls()

    def _require_role(self, actor_role: str, expected: str, label: str) -> None:
        if actor_role != expected:
            raise WorkflowError(f"该操作仅允许{label}执行")

    def _require_status(self, *statuses: str) -> None:
        if self.status not in statuses:
            raise WorkflowError(f"当前状态 {self.status} 不允许该操作")

    def confirm_opportunity(self, *, actor_role: str) -> None:
        self._require_role(actor_role, "collector", "标书内勤")
        self._require_status("discovered", "needs_data")
        self.status = "ready_for_decision"
        self.events.append(WorkflowEvent("opportunity_confirmed", actor_role))

    def decide_bid(self, *, actor_role: str, approve: bool, reason: str) -> None:
        self._require_role(actor_role, "manager", "部门负责人")
        self._require_status("ready_for_decision")
        self.status = "material_confirmation" if approve else "archived"
        self.events.append(
            WorkflowEvent("bid_approved" if approve else "bid_rejected", actor_role, reason)
        )

    def confirm_materials(self, *, actor_role: str) -> None:
        self._require_role(actor_role, "writer", "标书编制人员")
        self._require_status("material_confirmation")
        self.status = "drafting"
        self.events.append(WorkflowEvent("materials_confirmed", actor_role))

    def create_draft(self, *, actor_role: str, content_hash: str) -> DocumentVersion:
        self._require_role(actor_role, "writer", "标书编制人员")
        self._require_status("drafting")
        version = self._new_version(content_hash)
        self.status = "ai_review"
        self.events.append(WorkflowEvent("draft_created", actor_role, version.id))
        return version

    def record_review(self, *, blocking_issues: int, actor_role: str) -> None:
        self._require_role(actor_role, "writer", "标书编制人员")
        self._require_status("ai_review")
        self.status = "revision_required" if blocking_issues else "final_review"
        self.events.append(
            WorkflowEvent("review_completed", actor_role, str(blocking_issues))
        )

    def final_decision(
        self,
        *,
        actor_role: str,
        approve: bool,
        reason: str,
        version_id: str,
    ) -> None:
        self._require_role(actor_role, "manager", "部门负责人")
        self._require_status("final_review")
        current_version = self.versions[-1] if self.versions else None
        if current_version is None or current_version.id != version_id:
            raise WorkflowError("最终审核必须绑定当前文件版本")
        if approve:
            self.final_approval = Approval(version_id=version_id, reason=reason)
            self.status = "ready_to_upload"
        else:
            self.final_approval = None
            self.status = "revision_required"
        self.events.append(
            WorkflowEvent(
                "final_approved" if approve else "final_rejected", actor_role, reason
            )
        )

    def revise(
        self, *, actor_role: str, content_hash: str, reason: str
    ) -> DocumentVersion:
        self._require_role(actor_role, "writer", "标书编制人员")
        self._require_status("revision_required", "ready_to_upload", "ai_review")
        version = self._new_version(content_hash)
        self.status = "ai_review"
        self.events.append(WorkflowEvent("document_revised", actor_role, reason))
        if self.final_approval is not None:
            self.final_approval = None
            self.events.append(
                WorkflowEvent("approval_invalidated", actor_role, "文件版本已更新")
            )
        return version

    def _new_version(self, content_hash: str) -> DocumentVersion:
        version = DocumentVersion(
            id=str(uuid4()), number=len(self.versions) + 1, content_hash=content_hash
        )
        self.versions.append(version)
        return version


@dataclass(slots=True)
class AgentRun:
    agent_type: str
    status: str = "running"
    completed_steps: list[str] = field(default_factory=list)
    next_step: str | None = None
    error: str | None = None
    attempt: int = 1

    @classmethod
    def start(cls, agent_type: str) -> "AgentRun":
        return cls(agent_type=agent_type)

    def complete_step(self, step: str) -> None:
        if self.status != "running":
            raise WorkflowError("只有运行中的 Agent 才能记录检查点")
        if step not in self.completed_steps:
            self.completed_steps.append(step)

    def fail_step(self, step: str, error: str) -> None:
        self.status = "failed"
        self.next_step = step
        self.error = error

    def resume(self) -> "AgentRun":
        if self.status != "failed" or self.next_step is None:
            raise WorkflowError("只有失败且存在检查点的 Agent 才能恢复")
        self.status = "running"
        self.error = None
        self.attempt += 1
        return self
