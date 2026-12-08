"""
Test: Excel formula alignment using Sadhev coconut shower oil data.

PDF data:
  Box type    : mono carton
  Finished    : 47 × 43 × 203 mm
  Sheet size  : 20 × 28 in
  GSM per 1mm : 300
  UPS         : 3
  Processes   : Punching Yes | Lamination No | Printing Yes (4 CMYK)

We test at qty=5000 (a typical run) with Pacfully defaults for rates.
Expected behaviour per Excel formulas:
  Theoretical sheets = ceil(5000 / 3)         = 1667
  Scrap %           = 10%
  Total sheets       = CEILING(1667 * 1.10 + 150, 5) = CEILING(1683.7 + 150, 5) = CEILING(1833.7, 5) = 1835

  Sheet area (m²)    = 20 * 28 * 0.00064516   = 0.361290 m² per inch² → actually:
                       20 in × 28 in = 560 sq.in
                       560 × 0.00064516 = 0.361290 m²
  GSM per 1mm = 300, thickness not given → use 300 as "effective" GSM for wrapper
  KG per sheet = 0.361290 × 300 / 1000       = 0.108387 kg
  Total KG     = 1835 × 0.108387             = 198.890 kg
  Rate         = ₹95/kg (default wrapper)
  Total cost   = 198.890 × 95               = ₹18,894.60
  Cost/box     = 18894.60 / 5000            = ₹3.779

  Printing (20×28): 1835 sheets > 1000
    Total = 3500 + (1835 - 1000) × 0.50 = 3500 + 417.50 = ₹3917.50
    Cost/box = 3917.50 / 5000 = ₹0.7835

  Punching: speed = 600 sh/hr (Wrapper material in monocarton)
    Production hours = CEILING(1835 / 600, 0.25) = CEILING(3.0583, 0.25) = 3.25 hrs
    Total = (3.25 + 0.5) × 400 = ₹1500
    Cost/box = 1500 / 5000 = ₹0.30
"""

import sys, os
sys.path.insert(0, os.path.dirname(__file__))

from math import ceil as _ceil

# ── Reproduce Excel formulas exactly ────────────────────────

def ceiling(value, significance=1):
    """Excel CEILING(value, significance)"""
    if significance == 0:
        return value
    return _ceil(value / significance) * significance

qty          = 5000
ups          = 3
scrap        = 10   # %
make_ready   = 150
sheet_l_in   = 20
sheet_w_in   = 28
gsm          = 300  # paper GSM (not gsm_at_1mm for wrapper)
wrapper_rate = 95
print_first  = 3500
print_add    = 0.50
punch_speed  = 600
punch_setup  = 0.5
punch_rate   = 400

# ── Wrapper sheets ────────────────────────────────────────────
theoretical    = qty / ups                                      # 1666.67
total_sheets_e = ceiling(theoretical * (1 + scrap / 100) + make_ready, 5)
print(f"\n=== WRAPPER (Excel CEILING to nearest 5) ===")
print(f"Theoretical sheets : {theoretical:.4f}")
print(f"CEILING({theoretical:.2f} × {1 + scrap/100} + {make_ready}, 5) = {total_sheets_e}")

# Sheet area
sheet_area_m2  = sheet_l_in * sheet_w_in * 0.00064516           # 0.361290
kg_per_sheet   = sheet_area_m2 * gsm / 1000                     # 0.108387
total_kg       = total_sheets_e * kg_per_sheet
total_cost_w   = total_kg * wrapper_rate
cpb_w          = total_cost_w / qty

print(f"Sheet area (m²)    : {sheet_l_in} × {sheet_w_in} × 0.00064516 = {sheet_area_m2:.6f}")
print(f"KG / sheet         : {sheet_area_m2:.6f} × {gsm} / 1000 = {kg_per_sheet:.6f}")
print(f"Total KG           : {total_sheets_e} × {kg_per_sheet:.6f} = {total_kg:.4f}")
print(f"Total cost         : {total_kg:.4f} × ₹{wrapper_rate} = ₹{total_cost_w:.2f}")
print(f"Cost / box         : ₹{total_cost_w:.2f} / {qty} = ₹{cpb_w:.4f}")

# ── OLD formula (Pacfully before fix) ─────────────────────────
# Old: base = ceil(qty/ups); waste = ceil(base * scrap/100); final = base+waste+make_ready
old_base    = _ceil(qty / ups)
old_waste   = _ceil(old_base * scrap / 100)
old_final   = old_base + old_waste + make_ready
old_kg_sh   = sheet_l_in * sheet_w_in * 25.4 * sheet_w_in * 25.4 * gsm / 1_000_000_000  # bug: wrong
# Correct old kg formula
old_kg_sh2  = (sheet_l_in * 25.4) * (sheet_w_in * 25.4) * gsm / 1_000_000_000
old_total   = old_final * old_kg_sh2 * wrapper_rate
old_cpb     = old_total / qty
print(f"\n=== WRAPPER (Old Pacfully formula) ===")
print(f"Old final sheets   : {old_base} + {old_waste} + {make_ready} = {old_final}")
print(f"Old KG/sheet (mm)  : {sheet_l_in*25.4:.1f} × {sheet_w_in*25.4:.1f} × {gsm} / 1e9 = {old_kg_sh2:.6f}")
print(f"Old cost/box       : ₹{old_cpb:.4f}")
print(f"Difference (sheets): Excel={total_sheets_e} vs Old={old_final}")

# ── Printing ──────────────────────────────────────────────────
print(f"\n=== PRINTING ===")
input_sheets   = total_sheets_e
if input_sheets <= 1000:
    print_total = print_first
else:
    print_total = print_first + (input_sheets - 1000) * print_add
print(f"Input sheets={input_sheets}, rate={print_first} + ({input_sheets}-1000)×{print_add} = ₹{print_total:.2f}")
print(f"Cost / box   = ₹{print_total:.2f} / {qty} = ₹{print_total/qty:.4f}")

# ── Punching ──────────────────────────────────────────────────
print(f"\n=== PUNCHING ===")
prod_hours_raw = input_sheets / punch_speed                      # 3.0583
prod_hours_e   = ceiling(prod_hours_raw, 0.25)                   # Excel CEILING to 0.25
total_punch    = (prod_hours_e + punch_setup) * punch_rate
cpb_punch      = total_punch / qty

prod_hours_old = input_sheets / punch_speed                      # old: no ceiling
total_punch_old = (prod_hours_old + punch_setup) * punch_rate
print(f"Prod hrs raw       : {input_sheets} / {punch_speed} = {prod_hours_raw:.4f}")
print(f"Prod hrs Excel     : CEILING({prod_hours_raw:.4f}, 0.25) = {prod_hours_e}")
print(f"Total (Excel)      : ({prod_hours_e} + {punch_setup}) × ₹{punch_rate} = ₹{total_punch:.2f}")
print(f"Cost/box (Excel)   : ₹{total_punch:.2f} / {qty} = ₹{cpb_punch:.4f}")
print(f"Cost/box (Old)     : ₹{total_punch_old:.2f} / {qty} = ₹{total_punch_old/qty:.4f}")
print(f"Difference         : ₹{(total_punch - total_punch_old)/qty:.4f} / box")

# ── Summary ───────────────────────────────────────────────────
print(f"\n=== SUMMARY (Qty={qty}, Monocarton 20×28, 3 UPS) ===")
print(f"{'Module':<15} {'Excel':<12} {'Old':<12}")
print(f"{'Wrapper':<15} ₹{cpb_w:<10.4f} ₹{old_cpb:<10.4f}")
print(f"{'Printing':<15} ₹{print_total/qty:<10.4f}")
print(f"{'Punching':<15} ₹{cpb_punch:<10.4f} ₹{total_punch_old/qty:<10.4f}")
print()
print("NOTE: Wrapper KG formula in Excel = L(in) × W(in) × 0.00064516 × GSM / 1000")
print("NOTE: Wrapper sheets = CEILING(theoretical × (1+scrap%) + make_ready, 5)")
print("NOTE: Punching hours = CEILING(sheets / speed, 0.25)")
