import sys
from datetime import datetime
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import routes
from database import Base
from models import Customer, Estimate, Quotation


def test_customer_detail_includes_all_orders_products_and_documents():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    try:
        with Session(engine) as db:
            customer = Customer(name="Acme", contact="Casey", email="casey@acme.test")
            db.add(customer)
            db.flush()
            estimate = Estimate(
                estimate_number="EST-ACME-1",
                customer_id=customer.id,
                customer_name=customer.name,
                job_name="Retail carton",
                status="Quoted",
                order_quantity=1200,
                total_manufacturing_cost=9600,
                cost_per_box=8,
                selling_price_per_box=10,
                order_value=12000,
                input_snapshot={"components": [{"component_name": "Outer carton", "material": "Kappa"}]},
                created_at=datetime(2026, 11, 1),
            )
            db.add(estimate)
            db.flush()
            db.add(Quotation(
                quotation_number="QUO-ACME-1",
                estimate_id=estimate.id,
                doc_type="Quotation",
                status="Sent",
                grand_total=14160,
                created_at=datetime(2026, 11, 2),
            ))
            db.commit()

            result = routes.get_customer(customer.id, db)

        assert result["name"] == "Acme"
        assert len(result["estimates"]) == 1
        order = result["estimates"][0]
        assert order["order_quantity"] == 1200
        assert order["input_snapshot"]["components"][0]["component_name"] == "Outer carton"
        assert order["documents"][0]["number"] == "QUO-ACME-1"
        assert order["documents"][0]["order_value"] == 14160
    finally:
        engine.dispose()
