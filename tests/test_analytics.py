import sys
from datetime import date, datetime
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import routes
from database import Base
from models import CostLine, Estimate, Quotation


def test_analytics_returns_real_aggregates_for_selected_date_range():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    try:
        with Session(engine) as db:
            september_estimate = Estimate(
                estimate_number="EST-SEP",
                customer_name="Acme",
                job_name="Retail box",
                status="Quoted",
                created_at=datetime(2026, 9, 5),
                order_quantity=100,
                cost_per_box=12.5,
                order_value=2000,
            )
            august_estimate = Estimate(
                estimate_number="EST-AUG",
                customer_name="Other",
                created_at=datetime(2026, 8, 5),
                order_quantity=50,
                cost_per_box=10,
                order_value=500,
            )
            db.add_all([september_estimate, august_estimate])
            db.flush()
            db.add_all([
                CostLine(estimate_id=september_estimate.id, module="Kappa", total_cost=900),
                CostLine(estimate_id=september_estimate.id, module="Printing", total_cost=350),
                Quotation(
                    quotation_number="QUO-SEP",
                    estimate_id=september_estimate.id,
                    doc_type="Quotation",
                    status="Sent",
                    created_at=datetime(2026, 9, 6),
                ),
                Quotation(
                    quotation_number="QUO-ACCEPTED",
                    estimate_id=september_estimate.id,
                    doc_type="Quotation",
                    status="Accepted",
                    created_at=datetime(2026, 9, 7),
                ),
            ])
            db.commit()

            result = routes.get_analytics(
                start_date=date(2026, 9, 1),
                end_date=date(2026, 9, 30),
                db=db,
            )

        assert result["summary"] == {
            "estimate_count": 1,
            "order_value": 2000,
            "average_cost_per_box": 12.5,
            "quotation_count": 2,
            "sent_quotation_count": 1,
            "accepted_quotation_count": 1,
            "conversion_rate": 50.0,
        }
        assert result["monthly"] == [{
            "period": "2026-09",
            "month": "Sep 2026",
            "order_value": 2000,
            "estimate_count": 1,
        }]
        assert result["modules"] == [
            {"name": "Kappa", "total_cost": 900, "share_percent": 72.0},
            {"name": "Printing", "total_cost": 350, "share_percent": 28.0},
        ]
        assert result["top_customers"][0] == {
            "name": "Acme",
            "order_value": 2000,
            "share_percent": 100.0,
        }
        assert [row["estimate_number"] for row in result["recent_estimates"]] == ["EST-SEP"]
    finally:
        engine.dispose()
