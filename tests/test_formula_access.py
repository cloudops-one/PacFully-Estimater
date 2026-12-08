import sys
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import auth
from backend.app import app


client = TestClient(app)


def test_formula_access_requires_configured_server_code(monkeypatch):
    monkeypatch.setattr(auth, "FORMULA_ACCESS_CODE", "")

    response = client.post("/api/auth/formula-access", json={"code": "anything"})

    assert response.status_code == 503
    assert response.json()["detail"] == "Formula access is not configured on the server"


def test_formula_access_rejects_incorrect_code(monkeypatch):
    monkeypatch.setattr(auth, "FORMULA_ACCESS_CODE", "correct-secret")

    response = client.post("/api/auth/formula-access", json={"code": "incorrect"})

    assert response.status_code == 403
    assert response.json()["detail"] == "Incorrect secret code"


def test_formula_access_code_returns_token_and_unlocks_formulas(monkeypatch):
    monkeypatch.setattr(auth, "FORMULA_ACCESS_CODE", "correct-secret")
    response = client.post("/api/auth/formula-access", json={"code": "correct-secret"})

    assert response.status_code == 200
    token = response.json()["access_token"]
    formulas = client.get("/api/formulas", headers={"Authorization": f"Bearer {token}"})

    assert formulas.status_code == 200
    assert formulas.json()["formulas"]


def test_formula_api_rejects_public_access_without_code():
    response = client.get("/api/formulas")

    assert response.status_code == 401
