from __future__ import annotations

from datetime import date, timedelta
from importlib import import_module

import pytest


def domain():
    try:
        return import_module("app.domain.services")
    except ImportError as exc:
        pytest.fail(f"domain services are not implemented: {exc}")


def test_financial_assessment_calculates_three_scenarios_without_hiding_inputs():
    services = domain()

    result = services.calculate_financial_assessment(
        contract_revenue=10_000_000,
        tax=900_000,
        direct_cost=6_000_000,
        management_cost=500_000,
        bond_and_financing_cost=100_000,
        risk_reserve=200_000,
        bid_cost=100_000,
        probabilities={"low": 0.1, "base": 0.2, "high": 0.3},
        minimum_margin=0.2,
    )

    assert result.status == "complete"
    assert result.contribution_profit == 2_300_000
    assert result.project_margin == pytest.approx(0.23)
    assert result.scenarios["base"].expected_net_value == 360_000
    assert result.scenarios["base"].bid_roi == pytest.approx(3.6)
    assert result.recommendation == "recommend"
    assert result.inputs["base_probability"] == 0.2


def test_financial_assessment_refuses_to_recommend_when_critical_data_is_missing():
    services = domain()

    result = services.calculate_financial_assessment(
        contract_revenue=10_000_000,
        tax=None,
        direct_cost=6_000_000,
        management_cost=500_000,
        bond_and_financing_cost=100_000,
        risk_reserve=200_000,
        bid_cost=100_000,
        probabilities={"low": 0.1, "base": 0.2, "high": 0.3},
        minimum_margin=0.2,
    )

    assert result.status == "insufficient_data"
    assert result.recommendation == "needs_data"
    assert "tax" in result.missing_fields


def test_qualification_assessment_distinguishes_failure_from_missing_evidence():
    services = domain()
    today = date.today()

    failed = services.assess_qualification(
        requirements=[
            {"name": "市政公用工程施工总承包", "required": True},
        ],
        evidence=[
            {
                "name": "市政公用工程施工总承包",
                "valid_until": today - timedelta(days=1),
                "source": "资质证书.pdf#page=1",
            }
        ],
        today=today,
    )
    missing = services.assess_qualification(
        requirements=[{"name": "项目负责人业绩", "required": True}],
        evidence=[],
        today=today,
    )

    assert failed.overall == "not_met"
    assert failed.items[0].verdict == "not_met"
    assert "过期" in failed.items[0].reason
    assert missing.overall == "insufficient_data"
    assert missing.items[0].verdict == "insufficient_data"


def test_qualification_assessment_treats_explicitly_expired_evidence_as_not_met():
    services = domain()

    result = services.assess_qualification(
        requirements=[{"name": "城市园林绿化项目业绩", "required": True}],
        evidence=[
            {
                "name": "城市园林绿化项目业绩",
                "status": "expired",
                "source": "企业资料库/过期业绩证明.pdf",
            }
        ],
        today=date(2026, 8, 20),
    )

    assert result.overall == "not_met"
    assert result.items[0].verdict == "not_met"
    assert "过期" in result.items[0].reason


def test_workflow_enforces_roles_gates_and_version_bound_approval():
    services = domain()
    workflow = services.BidWorkflow.new()

    with pytest.raises(services.WorkflowError, match="负责人"):
        workflow.decide_bid(actor_role="writer", approve=True, reason="")

    workflow.confirm_opportunity(actor_role="collector")
    workflow.decide_bid(actor_role="manager", approve=True, reason="符合业务范围")
    workflow.confirm_materials(actor_role="writer")
    first_version = workflow.create_draft(actor_role="writer", content_hash="draft-v1")
    workflow.record_review(blocking_issues=0, actor_role="writer")
    workflow.final_decision(
        actor_role="manager",
        approve=True,
        reason="审核通过",
        version_id=first_version.id,
    )

    assert workflow.status == "ready_to_upload"
    assert workflow.final_approval.version_id == first_version.id

    second_version = workflow.revise(
        actor_role="writer", content_hash="draft-v2", reason="更新报价"
    )

    assert second_version.id != first_version.id
    assert workflow.status == "ai_review"
    assert workflow.final_approval is None
    assert workflow.events[-1].event_type == "approval_invalidated"


def test_failed_agent_run_can_resume_from_last_successful_checkpoint():
    services = domain()
    run = services.AgentRun.start("source_scan")

    run.complete_step("fetch")
    run.complete_step("parse")
    run.fail_step("match", "模型超时")
    resumed = run.resume()

    assert resumed.status == "running"
    assert resumed.completed_steps == ["fetch", "parse"]
    assert resumed.next_step == "match"
    assert resumed.attempt == 2
