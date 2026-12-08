import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import auth
import routes
from database import Base
from models import Customer, Estimate
from backend.app import app


def component_estimate_form(margin_percent=20):
    return {
        "quantity": 1000,
        "margin_percent": margin_percent,
        "kappa_thickness_mm": 1.8,
        "kappa_gsm_at_1mm": 1200,
        "kappa_sheet_length_mm": 1000,
        "kappa_sheet_width_mm": 700,
        "kappa_ups": 2,
        "kappa_wastage_percent": 10,
        "kappa_rate_per_kg": 80,
        "components": [{
            "component_name": "Base Material",
            "material": "Kappa Board",
            "processes": {"Base Material": True},
        }],
    }


def test_chat_update_changes_only_requested_nested_estimator_value():
    form = {
        "components": [{
            "component_name": "Wrapper",
            "material": "Art Paper",
            "processes": {"Printing": False},
            "process_inputs": {"Printing": {"print_colours": 4}},
            "extracted_fields": {"gsm": {"value": "128 gsm"}},
        }],
    }

    routes._set_estimator_chat_path(form, "/components/0/processes/Printing", True)

    assert form["components"][0]["processes"]["Printing"] is True
    assert form["components"][0]["material"] == "Art Paper"
    assert form["components"][0]["extracted_fields"]["gsm"]["value"] == "128 gsm"


def test_chat_cannot_change_extracted_source_fields():
    form = {"components": [{
        "component_name": "Wrapper",
        "material": "Art Paper",
        "processes": {},
        "process_inputs": {},
        "extracted_fields": {"gsm": {"value": "128 gsm"}},
    }]}

    with pytest.raises(ValueError, match="Extracted source data"):
        routes._set_estimator_chat_path(form, "/components/0/extracted_fields/gsm/value", "150 gsm")


def test_chat_update_rejects_unknown_estimator_fields():
    with pytest.raises(ValueError, match="protected or unknown"):
        routes._set_estimator_chat_path({}, "/unexpected_input", 42)


def test_project_chat_context_includes_exact_customer_totals_and_record_samples():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    try:
        with Session(engine) as db:
            db.add_all([
                Customer(name="Active Customer", is_active=True),
                Customer(name="Inactive Customer", is_active=False),
                Estimate(
                    estimate_number="EST-00001",
                    customer_name="Active Customer",
                    job_name="Sample job",
                    status="Draft",
                    order_quantity=100,
                    order_value=500,
                    created_at=None,
                ),
            ])
            db.commit()

            project_data = routes._estimator_project_context(db)

        assert project_data["totals"]["customers"] == 2
        assert project_data["totals"]["active_customers"] == 1
        assert project_data["totals"]["inactive_customers"] == 1
        assert project_data["totals"]["estimates"] == 1
        assert project_data["totals"]["estimated_order_quantity_total"] == 100
        assert project_data["recent_estimates"][0]["estimate_number"] == "EST-00001"
    finally:
        engine.dispose()


def test_chat_endpoint_reports_missing_openrouter_configuration(monkeypatch):
    monkeypatch.setattr(auth, "PUBLIC_APP_ACCESS", True)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    response = TestClient(app).post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "Hello"}],
        "form": {},
        "inputs": {},
    })

    assert response.status_code == 503
    assert response.json()["detail"] == "AI chat is not configured. Set OPENROUTER_API_KEY on the backend."


def test_chat_compacts_large_extraction_context_and_includes_master_rates(monkeypatch):
    monkeypatch.setattr(auth, "PUBLIC_APP_ACCESS", True)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(routes, "_estimator_project_context", lambda db: {"totals": {"customers": 0}})
    monkeypatch.setattr(routes, "_effective_master_rates", lambda record: {
        "punching_machine_rate_per_hour": 475,
    })
    captured = {}

    def capture_context(messages, context):
        captured.update(context)
        return {"reply": "The punching rate is ₹475 per hour.", "needs_clarification": False, "updates": []}

    monkeypatch.setattr(routes, "request_estimator_chat", capture_context)
    form = {
        "layout_extraction": {
            "document_fields": {
                f"field_{index}": {"value": "x" * 10000, "review_status": "Needs review"}
                for index in range(40)
            },
        },
    }

    response = TestClient(app).post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "What is the punching machine rate?"}],
        "form": form,
        "inputs": {},
    })

    assert response.status_code == 200
    assert captured["master_configuration"]["punching_machine_rate_per_hour"] == 475
    fields = captured["form"]["layout_extraction"]["document_fields"]
    assert len(fields) == 30
    assert len(fields["field_0"]["value"]) == 300


def test_chat_applies_validated_change_and_returns_backend_recalculation(monkeypatch):
    monkeypatch.setattr(auth, "PUBLIC_APP_ACCESS", True)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(routes, "request_estimator_chat", lambda messages, context: {
        "reply": "I changed the margin.",
        "needs_clarification": False,
        "updates": [{"path": "/margin_percent", "value": 25}],
    })

    form = component_estimate_form()
    response = TestClient(app).post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "Set the margin to 25%"}],
        "form": form,
        "inputs": form,
    })

    assert response.status_code == 200
    payload = response.json()
    assert payload["updates"] == [{"path": "/margin_percent", "value": 25}]
    assert payload["calculation"]["margin_percent"] == 25
    assert payload["calculation"]["selling_price_per_box"] > payload["calculation"]["cost_per_box"]


def test_chat_derives_margin_for_a_requested_target_price(monkeypatch):
    monkeypatch.setattr(auth, "PUBLIC_APP_ACCESS", True)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")

    def request_price(messages, context):
        cost_per_box = context["current_calculation"]["cost_per_box"]
        return {
            "reply": "I will target the requested price.",
            "needs_clarification": False,
            "updates": [{
                "path": "/target_selling_price_per_box",
                "value": cost_per_box * 1.5,
            }],
        }

    monkeypatch.setattr(routes, "request_estimator_chat", request_price)
    form = component_estimate_form()
    response = TestClient(app).post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "Set the selling price per box to 1.5 times cost"}],
        "form": form,
        "inputs": form,
    })

    assert response.status_code == 200
    payload = response.json()
    assert payload["updates"][0]["path"] == "/margin_percent"
    assert payload["calculation"]["selling_price_per_box"] == pytest.approx(
        payload["calculation"]["cost_per_box"] * 1.5,
        rel=0.001,
    )


def test_chat_returns_current_backend_calculation_for_questions_without_changes(monkeypatch):
    monkeypatch.setattr(auth, "PUBLIC_APP_ACCESS", True)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(routes, "request_estimator_chat", lambda messages, context: {
        "reply": "Here is the current estimate.",
        "needs_clarification": False,
        "updates": [],
    })

    form = component_estimate_form()
    response = TestClient(app).post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "What is my current per-box cost?"}],
        "form": form,
        "inputs": form,
    })

    assert response.status_code == 200
    assert response.json()["calculation"]["cost_per_box"] > 0


def test_chat_does_not_apply_estimate_changes_without_components(monkeypatch):
    monkeypatch.setattr(auth, "PUBLIC_APP_ACCESS", True)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(routes, "request_estimator_chat", lambda messages, context: {
        "reply": "I changed the margin.",
        "needs_clarification": False,
        "updates": [{"path": "/margin_percent", "value": 25}],
    })

    response = TestClient(app).post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "Set the margin to 25%"}],
        "form": {"quantity": 1000, "margin_percent": 20},
        "inputs": {"quantity": 1000, "margin_percent": 20},
    })

    assert response.status_code == 200
    assert response.json()["updates"] == []
    assert response.json()["calculation"] is None
    assert response.json()["needs_clarification"] is True


def test_chat_can_fill_missing_quantity_for_an_uploaded_component_estimate(monkeypatch):
    monkeypatch.setattr(auth, "PUBLIC_APP_ACCESS", True)
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(routes, "request_estimator_chat", lambda messages, context: {
        "reply": "I set the order quantity.",
        "needs_clarification": False,
        "updates": [{"path": "/quantity", "value": 1000}],
    })
    form = component_estimate_form()
    form["quantity"] = ""

    response = TestClient(app).post("/api/assistant/chat", json={
        "messages": [{"role": "user", "content": "Set the quantity to 1000"}],
        "form": form,
        "inputs": form,
    })

    assert response.status_code == 200
    assert response.json()["updates"] == [{"path": "/quantity", "value": 1000}]
    assert response.json()["calculation"]["order_quantity"] == 1000
