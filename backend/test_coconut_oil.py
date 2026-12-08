"""
Full API test: Sadhev coconut shower oil — monocarton 20×28, 3 UPS, qty 5000.

PDF data:
  Box type    : mono carton
  Box size    : 47 × 43 × 203 mm
  Sheet size  : 20 × 28 in
  GSM per 1mm : 300  (this is the paper GSM, not gsm_at_1mm for Kappa)
  UPS         : 3
  Processes   : Punching Yes | Lamination No | Printing Yes (4 CMYK 20×28)
  Material    : monocartons (wrapper / paper board — not Kappa)

Since this is a monocarton (paper board, no rigid Kappa board), we model it as:
  - Wrapper module: 20×28 in = 508mm × 711.2mm sheet, GSM 300, 3 UPS, qty 5000
  - Printing: 20×28, 5000 qty order
  - Punching: Wrapper material, speed 600/hr
  - No Kappa, No Lamination
"""
import json, urllib.request

BASE = "http://localhost:8000/api"

def call(method, path, body=None):
    data = json.dumps(body).encode() if body else None
    req  = urllib.request.Request(f"{BASE}{path}", data=data, method=method,
                                   headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())

SHEET_L_IN = 20
SHEET_W_IN = 28
SHEET_L_MM = SHEET_L_IN * 25.4   # 508.0 mm
SHEET_W_MM = SHEET_W_IN * 25.4   # 711.2 mm
GSM        = 300
UPS        = 3
QTY        = 5000
SCRAP      = 10   # %
MAKE_READY = 150

print("=" * 60)
print("TEST: Sadhev coconut shower oil — Monocarton 20×28")
print("=" * 60)
print(f"Sheet: {SHEET_L_IN} × {SHEET_W_IN} in = {SHEET_L_MM} × {SHEET_W_MM} mm")
print(f"GSM={GSM}  UPS={UPS}  Qty={QTY}  Scrap={SCRAP}%  Make-ready={MAKE_READY}")
print()

# ── Expected values (from Excel formulas) ────────────────────
import math
theoretical    = QTY / UPS
total_sheets_e = math.ceil((theoretical * (1 + SCRAP / 100) + MAKE_READY) / 5) * 5
sheet_area     = SHEET_L_IN * SHEET_W_IN * 0.00064516
kg_per_sheet   = sheet_area * GSM / 1000
total_kg       = total_sheets_e * kg_per_sheet
wrapper_cost   = total_kg * 95   # ₹95/kg default
punch_raw      = total_sheets_e / 600
punch_hrs      = math.ceil(punch_raw / 0.25) * 0.25
punch_cost     = (punch_hrs + 0.5) * 400
print_cost     = 3500 + (total_sheets_e - 1000) * 0.5 if total_sheets_e > 1000 else 3500

print("── EXPECTED (Excel formulas) ──")
print(f"  Total sheets      : CEILING({theoretical:.2f} × {1+SCRAP/100} + {MAKE_READY}, 5) = {total_sheets_e}")
print(f"  KG/sheet          : {sheet_area:.6f} × {GSM} / 1000 = {kg_per_sheet:.6f}")
print(f"  Total KG          : {total_sheets_e} × {kg_per_sheet:.6f} = {total_kg:.4f}")
print(f"  Wrapper cost      : {total_kg:.4f} × ₹95 = ₹{wrapper_cost:.2f}  (₹{wrapper_cost/QTY:.4f}/box)")
print(f"  Printing cost     : ₹{print_cost:.2f}  (₹{print_cost/QTY:.4f}/box)")
print(f"  Punch hrs (CEILING): {punch_raw:.4f} → {punch_hrs}")
print(f"  Punching cost     : ({punch_hrs}+0.5)×400 = ₹{punch_cost:.2f}  (₹{punch_cost/QTY:.4f}/box)")

# ── Call API ──────────────────────────────────────────────────
print()
print("── API CALL → /api/estimates/calculate ──")
payload = {
    "customer_name": "Sadhev",
    "job_name":      "Coconut Shower Oil 200ml",
    "quantity":      QTY,
    "margin_percent": 20,
    # Wrapper = monocarton board (no Kappa for this product)
    "wrapper_gsm":              GSM,
    "wrapper_ups":              UPS,
    "wrapper_sheet_length_mm":  SHEET_L_MM,
    "wrapper_sheet_width_mm":   SHEET_W_MM,
    "wrapper_wastage_percent":  SCRAP,
    "wrapper_make_ready_sheets": MAKE_READY,
    "wrapper_rate_per_kg":      95,
    # Printing: 20×28
    "print_sheet_size":         "20x28",
    "lamination_sheet_length_in": SHEET_L_IN,
    "lamination_sheet_width_in":  SHEET_W_IN,
    # No lamination
    "lamination_type": "thermal",
    "lam_override_rate": 0,
    # Punching: Wrapper material
    "punching_material":             "Wrapper",
    "punching_machine_rate_per_hour": 400,
    "punching_speed":                600,
    "punching_setup_hours":          0.5,
    # Disable kappa (not applicable for monocarton)
    "kappa_thickness_mm": 2,
    "kappa_gsm_at_1mm":   300,
    "kappa_sheet_length_mm": SHEET_L_MM,
    "kappa_sheet_width_mm":  SHEET_W_MM,
    "kappa_ups": UPS,
    "kappa_wastage_percent": SCRAP,
    "kappa_rate_per_kg": 0,     # zero rate = disable
    # No glue, no accessories for basic monocarton
    "glue_lines": [],
    "accessories": [],
    "conversion_type": "Contract",
    "conversion_contract_rate_per_box": 3.0,
}

result = call("POST", "/estimates/calculate", payload)

print(f"\n── API RESULT ──")
print(f"  Order Qty    : {result['order_quantity']}")
print(f"  Total Mfg    : ₹{result['total_manufacturing_cost']:.2f}")
print(f"  Cost/Box     : ₹{result['cost_per_box']:.4f}")
print(f"  Selling/Box  : ₹{result['selling_price_per_box']:.4f}")
print(f"  Order Value  : ₹{result['order_value']:.2f}")

print(f"\n── MODULE BREAKDOWN ──")
for line in result.get("lines", []):
    if line["total_cost"] > 0:
        print(f"  {line['module']:<18} ₹{line['total_cost']:>10.2f}   ₹{line['cost_per_box']:>7.4f}/box   {line.get('weightage_percent',0):.1f}%")

print(f"\n── TRACE: WRAPPER ──")
for t in next((l["trace"] for l in result["lines"] if l["module"] == "Wrapper"), []):
    print(f"  {t['label']:<30} {t['value']}")

print(f"\n── TRACE: PRINTING ──")
for t in next((l["trace"] for l in result["lines"] if l["module"] == "Printing"), []):
    print(f"  {t['label']:<30} {t['value']}")

print(f"\n── TRACE: PUNCHING ──")
for t in next((l["trace"] for l in result["lines"] if l["module"] == "Punching"), []):
    print(f"  {t['label']:<30} {t['value']}")

# Validation
print(f"\n── VALIDATION ──")
api_wrapper = next((l["total_cost"] for l in result["lines"] if l["module"] == "Wrapper"), 0)
api_print   = next((l["total_cost"] for l in result["lines"] if l["module"] == "Printing"), 0)
api_punch   = next((l["total_cost"] for l in result["lines"] if l["module"] == "Punching"), 0)

tol = 1.0  # ₹1 tolerance
def check(label, got, expected):
    ok = abs(got - expected) <= tol
    print(f"  {'✅' if ok else '❌'} {label}: API=₹{got:.2f} Expected=₹{expected:.2f} {'OK' if ok else f'DIFF=₹{abs(got-expected):.2f}'}")

check("Wrapper", api_wrapper, wrapper_cost)
check("Printing", api_print,   print_cost)
check("Punching", api_punch,   punch_cost)

print(f"\n✅ Test complete — {QTY} qty, monocarton 20×28, 3 UPS")
