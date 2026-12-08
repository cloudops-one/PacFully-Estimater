import ast
import math
import operator


FORMULA_DEFINITIONS = {
    "kappa_effective_gsm": {
        "group": "Base Material", "title": "Effective GSM", "visible": False,
        "description": "GSM at 1 mm multiplied by material thickness.",
        "default_expression": "gsm_at_1mm * thickness_mm",
        "variables": {"gsm_at_1mm": "Material GSM at 1 mm", "thickness_mm": "Material thickness in millimetres"},
    },
    "kappa_complete_total_cost": {
        "group": "Base Material", "title": "Complete Base Material Total Cost",
        "description": "Calculates the full Base Material cost in one expression using Excel CEILING(value, 5) rounding for sheets.",
        "human_formula": [
            "Theoretical sheets = Order quantity ÷ Units per sheet",
            "Total sheets = CEILING(Theoretical sheets × (1 + Wastage %) + 0, 5)  — rounded up to nearest 5",
            "Sheet area (m²) = Sheet L (in) × Sheet W (in) × 0.00064516",
            "Material GSM = GSM at 1 mm × Thickness (mm)",
            "Total cost = Total sheets × Sheet area × Material GSM ÷ 1,000 × Rate per kg",
        ],
        "default_expression": "ceiling(quantity / ups * (1 + wastage_percent / 100), 5) * (sheet_length_mm / 25.4) * (sheet_width_mm / 25.4) * 0.00064516 * (gsm_at_1mm * thickness_mm) / 1000 * rate_per_kg",
        "variables": {
            "quantity": "Order quantity",
            "ups": "Units produced per sheet",
            "wastage_percent": "Wastage percentage",
            "sheet_length_mm": "Sheet length in millimetres",
            "sheet_width_mm": "Sheet width in millimetres",
            "gsm_at_1mm": "Material GSM at 1 mm",
            "thickness_mm": "Material thickness in millimetres",
            "rate_per_kg": "Effective rate per kilogram",
        },
    },
    "kappa_sheet_area": {
        "group": "Insert", "title": "Sheet Area",
        "description": "Sheet dimensions in millimetres are converted to inches, then to square metres using the formula reference conversion factor.",
        "default_expression": "sheet_length_mm / 25.4 * sheet_width_mm / 25.4 * 0.00064516",
        "variables": {"sheet_length_mm": "Sheet length in millimetres", "sheet_width_mm": "Sheet width in millimetres"},
    },
    "kappa_kg_per_sheet": {
        "group": "Insert", "title": "KG per Sheet",
        "description": "Sheet area multiplied by effective GSM.",
        "default_expression": "sheet_area_m2 * effective_gsm / 1000",
        "variables": {"sheet_area_m2": "Sheet area in square metres", "effective_gsm": "Effective GSM"},
    },
    "kappa_base_sheets": {
        "group": "Insert", "title": "Base (Theoretical) Sheets",
        "description": "Order quantity divided by sheets per box. CEILING to nearest 5 is applied at the total-sheets level.",
        "default_expression": "ceil(quantity / ups)",
        "variables": {"quantity": "Order quantity", "ups": "Units produced per sheet"},
    },
    "kappa_wastage_sheets": {
        "group": "Insert", "title": "Wastage Sheets",
        "description": "Wastage derived from theoretical sheets. Final total uses CEILING(theoretical × (1+scrap%), 5).",
        "default_expression": "ceil(base_sheets * wastage_percent / 100)",
        "variables": {"base_sheets": "Base sheet count", "wastage_percent": "Wastage percentage"},
    },
    "kappa_final_sheets": {
        "group": "Insert", "title": "Final Sheets (Excel CEILING to 5)",
        "description": "Total sheets = CEILING(theoretical × (1 + wastage%), 5) matching Excel workbook.",
        "default_expression": "ceiling(base_sheets * (1 + wastage_percent / 100), 5)",
        "variables": {"base_sheets": "Theoretical sheets (qty/ups)", "wastage_percent": "Wastage percentage"},
    },
    "kappa_total_kg": {
        "group": "Insert", "title": "Total KG",
        "description": "Final sheets multiplied by kilograms per sheet.",
        "default_expression": "final_sheets * kg_per_sheet",
        "variables": {"final_sheets": "Final sheet count", "kg_per_sheet": "Kilograms per sheet"},
    },
    "kappa_total_cost": {
        "group": "Insert", "title": "Total Cost",
        "description": "Material weight multiplied by the effective rate.",
        "default_expression": "total_kg * rate_per_kg",
        "variables": {"total_kg": "Total material weight in kilograms", "rate_per_kg": "Effective rate per kilogram"},
    },
    "kappa_per_sheet": {
        "group": "Insert", "title": "Per Sheet Cost",
        "description": "Weight per sheet multiplied by the effective rate.",
        "default_expression": "kg_per_sheet * rate_per_kg",
        "variables": {"kg_per_sheet": "Kilograms per sheet", "rate_per_kg": "Effective rate per kilogram"},
    },
    "insert_complete_total_cost": {
        "group": "Insert", "title": "Complete Insert Total Cost",
        "description": "One formula for board inserts and foam inserts. pricing_method: 0 board, 1 thickness-based, 2 fixed per insert, 3 per kg. Board inserts use CEILING(theoretical × (1+scrap%), 5).",
        "human_formula": [
            "Method 0 — Board insert",
            "Total sheets = CEILING(Order quantity / UPS × (1 + Wastage %), 5)",
            "Sheet area (m²) = Sheet L (in) × Sheet W (in) × 0.00064516",
            "Total cost = Total sheets × Sheet area × GSM ÷ 1,000 × Rate per kg",
            "Method 1 — Thickness-based foam",
            "Total cost = (Thickness (mm) ÷ 10) × Rate per 10 mm × Pieces per box × Order quantity",
            "Method 2 — Fixed-rate foam",
            "Total cost = Rate per piece × Pieces per box × Order quantity",
            "Method 3 — Weight-based foam",
            "Total cost = (Weight per piece (g) ÷ 1,000) × Rate per kg × Pieces per box × Order quantity",
        ],
        "default_expression": "ceiling(quantity / ups * (1 + wastage_percent / 100), 5) * (sheet_length_mm / 25.4) * (sheet_width_mm / 25.4) * 0.00064516 * gsm / 1000 * rate_per_kg if pricing_method == 0 else rate_per_10mm * thickness_mm / 10 * pieces_per_box * quantity if pricing_method == 1 else rate_per_piece * pieces_per_box * quantity if pricing_method == 2 else weight_g_per_piece / 1000 * rate_per_kg * pieces_per_box * quantity",
        "variables": {"pricing_method": "0 board, 1 thickness-based foam, 2 fixed-rate foam, 3 weight-based foam", "quantity": "Order quantity", "ups": "Units produced per sheet", "wastage_percent": "Wastage percentage", "sheet_length_mm": "Sheet length in millimetres", "sheet_width_mm": "Sheet width in millimetres", "gsm": "Insert GSM", "rate_per_kg": "Effective rate per kilogram", "rate_per_10mm": "Foam rate per 10 mm", "thickness_mm": "Foam thickness in millimetres", "pieces_per_box": "Insert pieces per box", "rate_per_piece": "Fixed cost per insert", "weight_g_per_piece": "Insert weight in grams"},
    },
    "foam_insert_thickness_total_cost": {
        "group": "Insert", "title": "Foam Insert Thickness-based Total Cost",
        "description": "Configured cost per 10 mm scaled by insert thickness, quantity per box, and order quantity.",
        "default_expression": "rate_per_10mm * thickness_mm / 10 * pieces_per_box * quantity",
        "variables": {"rate_per_10mm": "Configured cost per 10 mm", "thickness_mm": "Insert thickness in millimetres", "pieces_per_box": "Insert pieces per finished box", "quantity": "Order quantity"},
    },
    "foam_insert_fixed_total_cost": {
        "group": "Insert", "title": "Foam Insert Fixed-rate Total Cost",
        "description": "Configured cost per insert multiplied by inserts per box and order quantity.",
        "default_expression": "rate_per_piece * pieces_per_box * quantity",
        "variables": {"rate_per_piece": "Configured cost per insert", "pieces_per_box": "Insert pieces per finished box", "quantity": "Order quantity"},
    },
    "foam_insert_weight_total_cost": {
        "group": "Insert", "title": "Foam Insert Weight-based Total Cost",
        "description": "Insert weight in grams converted to kilograms, multiplied by the rate per kilogram, inserts per box, and order quantity.",
        "default_expression": "weight_g_per_piece / 1000 * rate_per_kg * pieces_per_box * quantity",
        "variables": {"weight_g_per_piece": "Insert weight in grams", "rate_per_kg": "Configured rate per kilogram", "pieces_per_box": "Insert pieces per finished box", "quantity": "Order quantity"},
    },
    "wrapper_total_cost": {
        "group": "Wrapper", "title": "Total Cost",
        "description": "Wrapper weight multiplied by the effective rate.",
        "default_expression": "total_kg * rate_per_kg",
        "variables": {"total_kg": "Total wrapper weight in kilograms", "rate_per_kg": "Effective rate per kilogram"},
    },
    "wrapper_base_sheets": {
        "group": "Wrapper", "title": "Theoretical Sheets",
        "description": "Order quantity divided by sheets per box.",
        "default_expression": "ceil(quantity / ups)",
        "variables": {"quantity": "Order quantity", "ups": "Units produced per sheet"},
    },
    "wrapper_wastage_sheets": {
        "group": "Wrapper", "title": "Wastage Sheets",
        "description": "Theoretical sheets multiplied by wastage percentage.",
        "default_expression": "ceil(base_sheets * wastage_percent / 100)",
        "variables": {"base_sheets": "Theoretical sheet count", "wastage_percent": "Wastage percentage"},
    },
    "wrapper_final_sheets": {
        "group": "Wrapper", "title": "Final Sheets (Excel CEILING to 5)",
        "description": "CEILING(theoretical × (1 + wastage%) + make-ready, 5) matching Excel workbook.",
        "default_expression": "ceiling(base_sheets * (1 + wastage_percent / 100) + make_ready_sheets, 5)",
        "variables": {"base_sheets": "Theoretical sheets (qty/ups)", "wastage_percent": "Wastage percentage", "make_ready_sheets": "Make-ready sheet count"},
    },
    "wrapper_kg_per_sheet": {
        "group": "Wrapper", "title": "KG per Sheet",
        "description": "Sheet dimensions in inches × 0.00064516 (m²/sq.in) × GSM ÷ 1000, matching Excel formula.",
        "default_expression": "(sheet_length_mm / 25.4) * (sheet_width_mm / 25.4) * 0.00064516 * gsm / 1000",
        "variables": {"sheet_length_mm": "Sheet length in millimetres", "sheet_width_mm": "Sheet width in millimetres", "gsm": "Wrapper GSM"},
    },
    "wrapper_total_kg": {
        "group": "Wrapper", "title": "Total KG",
        "description": "Final sheets multiplied by kilograms per sheet.",
        "default_expression": "final_sheets * kg_per_sheet",
        "variables": {"final_sheets": "Final sheet count", "kg_per_sheet": "Kilograms per sheet"},
    },
    "wrapper_per_sheet": {
        "group": "Wrapper", "title": "Per Sheet Cost",
        "description": "Wrapper weight per sheet multiplied by the effective rate.",
        "default_expression": "kg_per_sheet * rate_per_kg",
        "variables": {"kg_per_sheet": "Kilograms per sheet", "rate_per_kg": "Effective rate per kilogram"},
    },
    "wrapper_complete_total_cost": {
        "group": "Wrapper", "title": "Complete Wrapper Total Cost",
        "description": "Uses Excel CEILING(theoretical × (1+scrap%) + make_ready, 5) for total sheets, then L(in) × W(in) × 0.00064516 for sheet area.",
        "human_formula": [
            "Theoretical sheets = Order quantity ÷ Units per sheet",
            "Total sheets = CEILING(Theoretical sheets × (1 + Wastage %) + Make-ready, 5)  — rounded up to nearest 5",
            "Sheet area (m²) = Sheet L (in) × Sheet W (in) × 0.00064516",
            "Total cost = Total sheets × Sheet area × GSM ÷ 1,000 × Rate per kg",
        ],
        "default_expression": "ceiling(quantity / ups * (1 + wastage_percent / 100) + make_ready_sheets, 5) * (sheet_length_mm / 25.4) * (sheet_width_mm / 25.4) * 0.00064516 * gsm / 1000 * rate_per_kg",
        "variables": {"quantity": "Order quantity", "ups": "Units produced per sheet", "wastage_percent": "Wastage percentage", "make_ready_sheets": "Make-ready sheet count", "sheet_length_mm": "Sheet length in millimetres", "sheet_width_mm": "Sheet width in millimetres", "gsm": "Wrapper GSM", "rate_per_kg": "Effective rate per kilogram"},
    },
    "printing_total_cost": {
        "group": "Printing", "title": "Total Cost",
        "description": "First-tier rate plus any additional-sheet charges.",
        "default_expression": "first_rate if input_sheets <= 1000 else first_rate + (input_sheets - 1000) * additional_rate",
        "variables": {"first_rate": "Rate for the first 1,000 sheets", "input_sheets": "Number of wrapper sheets", "additional_rate": "Rate per sheet after the first 1,000"},
    },
    "printing_complete_total_cost": {
        "group": "Printing", "title": "Complete Printing Total Cost",
        "description": "First-tier rate plus additional-sheet charges above 1,000 sheets.",
        "human_formula": [
            "If input sheets are 1,000 or fewer: Total cost = Rate for the first 1,000 sheets",
            "If input sheets exceed 1,000: Extra sheets = Input sheets − 1,000",
            "Total cost = Rate for the first 1,000 sheets + (Extra sheets × Additional rate per sheet)",
        ],
        "default_expression": "first_rate if input_sheets <= 1000 else first_rate + (input_sheets - 1000) * additional_rate",
        "variables": {"first_rate": "Rate for the first 1,000 sheets", "input_sheets": "Number of wrapper sheets", "additional_rate": "Rate per sheet after the first 1,000"},
    },
    "printing_per_sheet": {
        "group": "Printing", "title": "Per Sheet Cost",
        "description": "Total printing cost divided by the number of sheets.",
        "default_expression": "total_cost / input_sheets if input_sheets else 0",
        "variables": {"total_cost": "Total printing cost", "input_sheets": "Number of wrapper sheets"},
    },
    "lamination_total_cost": {
        "group": "Lamination", "title": "Total Cost",
        "description": "Cost per sheet multiplied by wrapper sheets.",
        "default_expression": "cost_per_sheet * wrapper_final_sheets",
        "variables": {"cost_per_sheet": "Lamination cost per sheet", "wrapper_final_sheets": "Final wrapper sheet count"},
    },
    "lamination_complete_total_cost": {
        "group": "Lamination", "title": "Complete Lamination Total Cost",
        "description": "Sheet area multiplied by the selected rate per 100 square inches and processed sheet count.",
        "human_formula": [
            "Area factor = Sheet length (in) × Sheet width (in) ÷ 100",
            "Cost per sheet = Area factor × Rate per 100 sq. in.",
            "Total cost = Cost per sheet × Number of sheets",
        ],
        "default_expression": "sheet_length_in * sheet_width_in * rate_per_100_sq_in / 100 * input_sheets",
        "variables": {"sheet_length_in": "Sheet length in inches", "sheet_width_in": "Sheet width in inches", "rate_per_100_sq_in": "Rate per 100 square inches", "input_sheets": "Number of sheets processed"},
    },
    "lamination_per_sheet": {
        "group": "Lamination", "title": "Per Sheet Cost",
        "description": "Sheet area multiplied by the rate per 100 square inches.",
        "default_expression": "sheet_length_in * sheet_width_in * rate_per_100_sq_in / 100",
        "variables": {"sheet_length_in": "Sheet length in inches", "sheet_width_in": "Sheet width in inches", "rate_per_100_sq_in": "Rate per 100 square inches"},
    },
    "glue_total_cost": {
        "group": "Glue", "title": "Total Cost",
        "description": "Sum of glue component costs for the order.",
        "human_formula": [
            "Glue weight per box (kg) = Glue area (sq. in.) × 0.00064516 × Glue GSM ÷ 1,000",
            "Cost per glue component = Glue weight per box × Rate per kg × Order quantity",
            "Total glue cost = Add the cost of all glue components",
        ],
        "default_expression": "sum(component_costs)",
        "variables": {"component_costs": "Order cost for each glue component"},
    },
    "glue_kg_per_box": {
        "group": "Glue", "title": "Glue KG per Box",
        "description": "Glue area converted from square inches, multiplied by GSM.",
        "default_expression": "area_sq_in * 0.00064516 * gsm / 1000",
        "variables": {"area_sq_in": "Glue area in square inches", "gsm": "Glue GSM"},
    },
    "glue_component_cost": {
        "group": "Glue", "title": "Component Order Cost",
        "description": "Glue weight per box multiplied by rate and order quantity.",
        "default_expression": "kg_per_box * rate_per_kg * quantity",
        "variables": {"kg_per_box": "Glue kilograms per box", "rate_per_kg": "Glue rate per kilogram", "quantity": "Order quantity"},
    },
    "punching_complete_total_cost": {
        "group": "Punching", "title": "Complete Punching Total Cost",
        "description": "Uses final wrapper sheets for Wrapper material, otherwise order quantity. Production hours rounded up to nearest 0.25 hours (Excel CEILING to 0.25).",
        "human_formula": [
            "Input quantity = Final wrapper sheets for Wrapper punching; otherwise use order quantity",
            "Production hours = CEILING(Input quantity ÷ Machine speed, 0.25)  — rounded to nearest 0.25 hr",
            "Total hours = Production hours + Setup hours",
            "Total cost = Total hours × Machine rate per hour",
        ],
        "default_expression": "(ceiling((wrapper_final_sheets if is_wrapper else quantity) / speed, 0.25) + setup_hours) * machine_rate",
        "variables": {"wrapper_final_sheets": "Final wrapper sheet count", "is_wrapper": "Whether the material is Wrapper", "quantity": "Order quantity", "speed": "Machine sheets per hour", "setup_hours": "Setup hours", "machine_rate": "Machine rate per hour"},
    },
    "embellishments_complete_total_cost": {
        "group": "Embellishments", "title": "Complete Embellishments Total Cost",
        "description": "One formula for legacy area pricing and routed Foiling, surface-finishing, and direct per-box processes. pricing_method: 0 legacy, 1 Foiling, 2 surface finishing, 3 direct per-box.",
        "human_formula": [
            "Method 0 — Legacy area pricing",
            "Area cost = (Area (sq. in.) × Rate per sq. in.) + Setup cost",
            "Total cost = The greater of Area cost or Minimum cost",
            "Method 1 — Foiling",
            "Foil cost per box = Foil area (sq. in.) × Rate per 100 sq. in. ÷ 100",
            "Cost per box = The greater of Foil cost per box or Minimum cost per box",
            "Total cost = Cost per box × Order quantity",
            "Note: The current Foiling calculation does not add a separate setup fee",
            "Method 2 — Surface finishing (Spot UV / Drip-Off)",
            "Cost per sheet = (Sheet length (in) × Sheet width (in) ÷ 100) × Rate per 100 sq. in.",
            "Total cost = Cost per sheet × Number of sheets",
            "Method 3 — Direct per-box",
            "Total cost = Rate per box × Order quantity",
        ],
        "default_expression": "max(area_sq_in * rate_per_sq_in + setup_cost, minimum_cost) if pricing_method == 0 else max(area_sq_in * rate_per_100_sq_in / 100, minimum_cost) * quantity if pricing_method == 1 else sheet_length_in * sheet_width_in * rate_per_100_sq_in / 100 * input_sheets if pricing_method == 2 else rate_per_box * quantity",
        "variables": {"pricing_method": "0 legacy area, 1 Foiling, 2 surface finishing, 3 direct per-box", "area_sq_in": "Component area in square inches", "rate_per_sq_in": "Legacy rate per square inch", "setup_cost": "Legacy setup cost", "minimum_cost": "Minimum cost per box or tool minimum", "rate_per_100_sq_in": "Rate per 100 square inches", "quantity": "Order quantity", "sheet_length_in": "Sheet length in inches", "sheet_width_in": "Sheet width in inches", "input_sheets": "Number of sheets processed", "rate_per_box": "Direct cost per box"},
    },
    "tooling_complete_total_cost": {
        "group": "Tooling / Dies", "title": "Complete Tooling / Die Total Cost",
        "description": "One formula for fixed Punching Die rates and area-based Emboss/Deboss or Foil Stamp dies. pricing_method: 0 fixed die rate, 1 area-based die.",
        "human_formula": [
            "Method 0 — Fixed punching die: Total cost = Fixed die rate",
            "Method 1 — Area-based die: Total cost = Die area (sq. cm) × Rate per sq. cm",
        ],
        "default_expression": "fixed_die_rate if pricing_method == 0 else area_sq_cm * rate_per_sq_cm",
        "variables": {"pricing_method": "0 fixed Punching Die rate, 1 area-based die", "fixed_die_rate": "Configured nearest-size Punching Die rate", "area_sq_cm": "Die area in square centimetres", "rate_per_sq_cm": "Configured rate per square centimetre"},
    },
    "conversion_complete_total_cost": {
        "group": "Conversion", "title": "Complete Conversion Total Cost",
        "description": "One formula for Contract, Automatic Kappa, Semi Automatic Kappa, and side-pasting paths. pricing_method: 0 contract, 1 automatic, 2 semi automatic, 3 side pasting.",
        "human_formula": [
            "Method 0 — Contract: Total cost = Order quantity × Contract rate per box",
            "Method 1 — Automatic Kappa",
            "Production hours = (Order quantity ÷ Boxes per hour) × 2",
            "Production cost = Production hours × Machine rate per hour",
            "Setup cost = Setup hours × 2 × Setup rate per hour",
            "Total cost = Production cost + Setup cost",
            "Method 2 — Semi-automatic Kappa",
            "Production hours = (Order quantity ÷ Boxes per hour) × 2",
            "Hourly labour cost = (Number of workers × Monthly salary) ÷ (Working days × Hours per day)",
            "Total cost = Production hours × Hourly labour cost",
            "Method 3 — Side pasting: Total cost = Order quantity × Side-pasting rate per box",
        ],
        "default_expression": "contract_rate_per_box * quantity if pricing_method == 0 else (quantity / automatic_boxes_per_hour * 2) * automatic_machine_rate + automatic_setup_hours * 2 * automatic_setup_rate if pricing_method == 1 else semi_workers * (monthly_salary / (working_days * hours_per_day)) * (quantity / semi_boxes_per_hour * 2) if pricing_method == 2 else side_pasting_rate_per_box * quantity",
        "variables": {"pricing_method": "0 contract, 1 automatic, 2 semi automatic, 3 side pasting", "quantity": "Order quantity", "contract_rate_per_box": "Contract rate per box", "automatic_boxes_per_hour": "Automatic boxes per hour", "automatic_machine_rate": "Automatic machine rate per hour", "automatic_setup_hours": "Automatic setup hours", "automatic_setup_rate": "Automatic setup rate per hour", "semi_workers": "Semi-automatic labour count", "monthly_salary": "Monthly salary per worker", "working_days": "Working days per month", "hours_per_day": "Working hours per day", "semi_boxes_per_hour": "Semi-automatic boxes per hour", "side_pasting_rate_per_box": "Side-pasting rate per box"},
    },
    "module_cost_per_box": {
        "group": "Estimate Totals", "title": "Module Cost / Box",
        "description": "Module total cost divided by order quantity.",
        "default_expression": "total_cost / quantity",
        "variables": {"total_cost": "This module's total cost", "quantity": "Order quantity"},
    },
    "punching_input_quantity": {
        "group": "Punching", "title": "Input Quantity",
        "description": "Wrapper punching uses final wrapper sheets; other materials use order quantity.",
        "default_expression": "wrapper_final_sheets if is_wrapper else quantity",
        "variables": {"wrapper_final_sheets": "Final wrapper sheet count", "is_wrapper": "Whether selected material is Wrapper", "quantity": "Order quantity"},
    },
    "punching_production_hours": {
        "group": "Punching", "title": "Production Hours",
        "description": "Punching input quantity divided by machine speed, rounded up to nearest 0.25 hours (Excel CEILING to 0.25).",
        "default_expression": "ceiling(input_quantity / speed, 0.25)",
        "variables": {"input_quantity": "Punching input quantity", "speed": "Machine sheets per hour"},
    },
    "punching_unit_cost": {
        "group": "Punching", "title": "Unit Cost",
        "description": "Punching total divided by the applicable box or sheet quantity.",
        "default_expression": "total_cost / unit_quantity",
        "variables": {"total_cost": "Total punching cost", "unit_quantity": "Applicable box or sheet quantity"},
    },
    "punching_total_cost": {
        "group": "Punching", "title": "Total Cost",
        "description": "Production and setup hours multiplied by the machine rate.",
        "default_expression": "(production_hours + setup_hours) * machine_rate",
        "variables": {"production_hours": "Punching production hours", "setup_hours": "Punching setup hours", "machine_rate": "Machine rate per hour"},
    },
    "embellishments_raw_cost": {
        "group": "Embellishments", "title": "Raw Cost",
        "description": "Area charge plus setup cost, before applying Tool Cost.",
        "default_expression": "area_sq_in * rate_per_sq_in + setup_cost",
        "variables": {"area_sq_in": "Embellishment area in square inches", "rate_per_sq_in": "Rate per square inch", "setup_cost": "Setup cost"},
    },
    "embellishments_total_cost": {
        "group": "Embellishments", "title": "Total Cost",
        "description": "The greater of raw cost and Tool Cost.",
        "default_expression": "max(raw_cost, tool_cost)",
        "variables": {"raw_cost": "Raw embellishment cost", "tool_cost": "Minimum tool cost"},
    },
    "embellishment_direct_cost_total": {
        "group": "Embellishments", "title": "Direct Cost Total",
        "description": "Configured per-box embossing or debossing cost multiplied by order quantity.",
        "default_expression": "rate_per_box * quantity",
        "variables": {"rate_per_box": "Configured embellishment cost per box", "quantity": "Order quantity"},
    },
    "embellishment_area_raw_cost": {
        "group": "Embellishments", "title": "Area-based Raw Cost",
        "description": "Component area multiplied by the configured rate per 100 square inches.",
        "default_expression": "area_sq_in * rate_per_100_sq_in / 100",
        "variables": {"area_sq_in": "Component embellishment area in square inches", "rate_per_100_sq_in": "Configured rate per 100 square inches"},
    },
    "embellishment_area_total_cost": {
        "group": "Embellishments", "title": "Area-based Order Cost",
        "description": "The greater of area cost per box and minimum cost per box, multiplied by order quantity.",
        "default_expression": "max(raw_cost_per_box, minimum_cost_per_box) * quantity",
        "variables": {"raw_cost_per_box": "Area-based embellishment cost per box", "minimum_cost_per_box": "Configured minimum cost per box", "quantity": "Order quantity"},
    },
    "tooling_area_die_cost": {
        "group": "Tooling / Dies", "title": "Area-based Die Cost",
        "description": "Configured die rate per square centimetre multiplied by tooling area.",
        "default_expression": "area_sq_cm * rate_per_sq_cm",
        "variables": {"area_sq_cm": "Die area in square centimetres", "rate_per_sq_cm": "Configured rate per square centimetre"},
    },
    "accessories_total_cost": {
        "group": "Accessories", "title": "Total Cost",
        "description": "Sum of accessory costs for the order.",
        "human_formula": [
            "Cost per accessory = Quantity per box × Unit cost × Order quantity",
            "Total accessories cost = Add the cost of all accessories",
        ],
        "default_expression": "sum(accessory_costs)",
        "variables": {"accessory_costs": "Order cost for each accessory"},
    },
    "accessory_component_cost": {
        "group": "Accessories", "title": "Accessory Line Cost",
        "description": "Accessory quantity per box multiplied by unit cost and order quantity.",
        "default_expression": "quantity_per_box * unit_cost * quantity",
        "variables": {"quantity_per_box": "Accessory quantity per box", "unit_cost": "Accessory unit cost", "quantity": "Order quantity"},
    },
    "conversion_total_cost": {
        "group": "Conversion (Legacy)", "title": "Legacy Generic Total Cost (Unused)", "visible": False,
        "description": "Retained for saved configuration compatibility. Active conversion calculations use the method-specific formulas below.",
        "default_expression": "machine_rate * machine_hours + labour_rate * labour_hours + setup_cost",
        "variables": {"machine_rate": "Machine rate", "machine_hours": "Machine hours", "labour_rate": "Labour rate", "labour_hours": "Labour hours", "setup_cost": "Setup cost"},
    },
    "conversion_semi_machine_hours": {
        "group": "Conversion", "title": "Semi-automatic Machine Hours",
        "description": "Twice the production duration at the configured boxes-per-hour rate.",
        "default_expression": "quantity / boxes_per_hour * 2",
        "variables": {"quantity": "Order quantity", "boxes_per_hour": "Configured boxes converted per hour"},
    },
    "conversion_semi_total_cost": {
        "group": "Conversion", "title": "Semi-automatic Labour Cost",
        "description": "Workers multiplied by hourly labour rate and machine hours.",
        "default_expression": "workers * (monthly_salary / (working_days * hours_per_day)) * machine_hours",
        "variables": {"workers": "Configured number of labourers", "monthly_salary": "Monthly salary per labourer", "working_days": "Working days per month", "hours_per_day": "Working hours per day", "machine_hours": "Calculated machine hours"},
    },
    "conversion_side_pasting_total_cost": {
        "group": "Conversion", "title": "Side Pasting Cost",
        "description": "Configured side-pasting rate per box multiplied by order quantity.",
        "default_expression": "rate_per_box * quantity",
        "variables": {"rate_per_box": "Configured side-pasting rate per box", "quantity": "Order quantity"},
    },
    "conversion_automatic_machine_hours": {
        "group": "Conversion", "title": "Automatic Machine Hours",
        "description": "Twice the production duration at the configured boxes-per-hour rate.",
        "default_expression": "quantity / boxes_per_hour * 2",
        "variables": {"quantity": "Order quantity", "boxes_per_hour": "Configured boxes converted per hour"},
    },
    "conversion_automatic_total_cost": {
        "group": "Conversion", "title": "Automatic Conversion Cost",
        "description": "Machine running cost plus two configured setup cycles.",
        "default_expression": "machine_hours * machine_rate + setup_hours * 2 * setup_rate",
        "variables": {"machine_hours": "Calculated machine hours", "machine_rate": "Machine rate per hour", "setup_hours": "Configured setup hours", "setup_rate": "Setup rate per hour"},
    },
    "conversion_contract_total_cost": {
        "group": "Conversion", "title": "Contract Conversion Cost",
        "description": "Configured contract rate per box multiplied by order quantity.",
        "default_expression": "rate_per_box * quantity",
        "variables": {"rate_per_box": "Configured contract rate per box", "quantity": "Order quantity"},
    },
    "estimate_total_cost": {
        "group": "Estimate Totals", "title": "Total Manufacturing Cost",
        "description": "Sum of all module totals.",
        "human_formula": [
            "Add the total cost of each applicable module:",
            "Base Material + Insert + Wrapper + Printing + Lamination + Glue + Punching",
            "+ Embellishments + Tooling / Dies + Conversion + Accessories + Other applicable modules",
            "The result is the Total manufacturing cost",
        ],
        "default_expression": "sum(module_totals)",
        "variables": {"module_totals": "Total cost for every costing module"},
    },
    "estimate_cost_per_box": {
        "group": "Estimate Totals", "title": "Overall Cost / Box",
        "description": "Total manufacturing cost divided by order quantity.",
        "default_expression": "total_cost / quantity",
        "variables": {"total_cost": "Total manufacturing cost", "quantity": "Order quantity"},
    },
    "selling_price_per_box": {
        "group": "Estimate Totals", "title": "Selling Price / Box",
        "description": "Overall cost per box adjusted for margin.",
        "default_expression": "cost_per_box / (1 - margin_percent / 100)",
        "variables": {"cost_per_box": "Overall cost per box", "margin_percent": "Margin percentage"},
    },
    "order_value": {
        "group": "Estimate Totals", "title": "Order Value",
        "description": "Selling price per box multiplied by order quantity.",
        "default_expression": "selling_price_per_box * quantity",
        "variables": {"selling_price_per_box": "Selling price per box", "quantity": "Order quantity"},
    },
    "module_weightage": {
        "group": "Estimate Totals", "title": "Module Weightage (%)",
        "description": "Module total divided by estimate total, expressed as a percentage.",
        "default_expression": "module_total / total_cost * 100 if total_cost else 0",
        "variables": {"module_total": "This module's total cost", "total_cost": "Total manufacturing cost"},
    },
    "quotation_subtotal": {
        "group": "Quotation / Proforma", "title": "Subtotal",
        "description": "Document unit price multiplied by order quantity.",
        "default_expression": "unit_price * quantity",
        "variables": {"unit_price": "Document unit price", "quantity": "Document order quantity"},
    },
    "quotation_gst_amount": {
        "group": "Quotation / Proforma", "title": "GST Amount",
        "description": "Subtotal multiplied by the GST percentage.",
        "default_expression": "subtotal * gst_percent / 100",
        "variables": {"subtotal": "Document subtotal", "gst_percent": "GST percentage"},
    },
    "quotation_grand_total": {
        "group": "Quotation / Proforma", "title": "Grand Total",
        "visible": False,
        "description": "Subtotal plus GST amount.",
        "default_expression": "subtotal + gst_amount",
        "variables": {"subtotal": "Document subtotal", "gst_amount": "Document GST amount"},
    },
    "quotation_complete_grand_total": {
        "group": "Quotation / Proforma", "title": "Complete Quotation / Proforma Grand Total",
        "description": "Calculates document subtotal, GST, and grand total in one formula.",
        "human_formula": [
            "Subtotal = Unit price × Order quantity",
            "GST amount = Subtotal × GST percentage ÷ 100",
            "Grand total = Subtotal + GST amount",
        ],
        "default_expression": "unit_price * quantity * (1 + gst_percent / 100)",
        "variables": {"unit_price": "Document unit price", "quantity": "Document order quantity", "gst_percent": "GST percentage"},
    },
}

SINGLE_MODULE_FORMULA_KEYS = {
    "Base Material": "kappa_complete_total_cost",
    "Insert": "insert_complete_total_cost",
    "Wrapper": "wrapper_complete_total_cost",
    "Printing": "printing_complete_total_cost",
    "Lamination": "lamination_complete_total_cost",
    "Glue": "glue_total_cost",
    "Punching": "punching_complete_total_cost",
    "Embellishments": "embellishments_complete_total_cost",
    "Tooling / Dies": "tooling_complete_total_cost",
    "Accessories": "accessories_total_cost",
    "Conversion": "conversion_complete_total_cost",
    "Estimate Totals": "estimate_total_cost",
    "Quotation / Proforma": "quotation_complete_grand_total",
}

for formula_key, definition in FORMULA_DEFINITIONS.items():
    group = definition["group"]
    if group in SINGLE_MODULE_FORMULA_KEYS:
        definition["visible"] = formula_key == SINGLE_MODULE_FORMULA_KEYS[group]

DEFAULT_FORMULAS = {key: item["default_expression"] for key, item in FORMULA_DEFINITIONS.items()}

_BINARY_OPERATORS = {
    ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
    ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod, ast.Pow: operator.pow,
}
_UNARY_OPERATORS = {ast.UAdd: operator.pos, ast.USub: operator.neg}
_COMPARISON_OPERATORS = {
    ast.Lt: operator.lt, ast.LtE: operator.le, ast.Gt: operator.gt,
    ast.GtE: operator.ge, ast.Eq: operator.eq, ast.NotEq: operator.ne,
}
_FUNCTIONS = {
    "abs": abs, "ceil": math.ceil, "floor": math.floor,
    "max": max, "min": min, "round": round, "sum": sum,
    "ceiling": lambda v, s=1: math.ceil(v / s) * s if s else v,
}
_ALLOWED_NODES = (
    ast.Expression, ast.BinOp, ast.UnaryOp, ast.IfExp, ast.Compare, ast.Call,
    ast.Name, ast.Load, ast.Constant, ast.List, ast.Tuple,
    *tuple(_BINARY_OPERATORS), *tuple(_UNARY_OPERATORS), *tuple(_COMPARISON_OPERATORS),
)


def _evaluate_node(node, variables):
    if isinstance(node, ast.Expression):
        return _evaluate_node(node.body, variables)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
        return node.value
    if isinstance(node, ast.Name):
        if node.id in variables:
            return variables[node.id]
        if node.id in _FUNCTIONS:
            return _FUNCTIONS[node.id]
        raise ValueError(f"Unknown formula variable: {node.id}")
    if isinstance(node, ast.BinOp) and type(node.op) in _BINARY_OPERATORS:
        left = _evaluate_node(node.left, variables)
        right = _evaluate_node(node.right, variables)
        if any(not isinstance(value, (int, float)) or isinstance(value, bool) for value in (left, right)):
            raise ValueError("Arithmetic operators require numeric operands")
        if isinstance(node.op, ast.Pow) and abs(right) > 12:
            raise ValueError("Formula exponent must be between -12 and 12")
        result = _BINARY_OPERATORS[type(node.op)](left, right)
        if isinstance(result, (int, float)) and (not math.isfinite(result) or abs(result) > 1e100):
            raise ValueError("Formula intermediate value is outside the supported range")
        return result
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPERATORS:
        return _UNARY_OPERATORS[type(node.op)](_evaluate_node(node.operand, variables))
    if isinstance(node, ast.IfExp):
        branch = node.body if _evaluate_node(node.test, variables) else node.orelse
        return _evaluate_node(branch, variables)
    if isinstance(node, ast.Compare):
        left = _evaluate_node(node.left, variables)
        for comparison, comparator in zip(node.ops, node.comparators):
            if type(comparison) not in _COMPARISON_OPERATORS:
                raise ValueError("Unsupported formula comparison")
            right = _evaluate_node(comparator, variables)
            if not _COMPARISON_OPERATORS[type(comparison)](left, right):
                return False
            left = right
        return True
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _FUNCTIONS and not node.keywords:
        return _FUNCTIONS[node.func.id](*[_evaluate_node(arg, variables) for arg in node.args])
    if isinstance(node, (ast.List, ast.Tuple)):
        values = [_evaluate_node(item, variables) for item in node.elts]
        return values if isinstance(node, ast.List) else tuple(values)
    raise ValueError("Unsupported formula syntax")


def evaluate_formula(key, variables, formulas=None):
    expression = (formulas or DEFAULT_FORMULAS).get(key)
    if expression is None:
        raise ValueError(f"Unknown formula: {key}")
    tree = ast.parse(expression, mode="eval")
    allowed_variables = set(FORMULA_DEFINITIONS[key]["variables"])
    names = {node.id for node in ast.walk(tree) if isinstance(node, ast.Name)}
    unknown = names - allowed_variables - set(_FUNCTIONS)
    if unknown:
        raise ValueError(f"Unknown formula variable: {', '.join(sorted(unknown))}")
    if any(not isinstance(node, _ALLOWED_NODES) for node in ast.walk(tree)):
        raise ValueError("Unsupported formula syntax")
    result = _evaluate_node(tree, variables)
    if not isinstance(result, (int, float)) or isinstance(result, bool) or not math.isfinite(result) or abs(result) > 1e100:
        raise ValueError("Formula must return a finite number within the supported range")
    return float(result)


def validate_formula(key, expression):
    if key not in FORMULA_DEFINITIONS:
        raise ValueError(f"Unknown formula: {key}")
    if not isinstance(expression, str) or not expression.strip() or len(expression) > 500:
        raise ValueError("Formula must contain between 1 and 500 characters")
    sample_variables = {
        name: [1.0, 2.0] if name.endswith(("costs", "totals")) else
        20.0 if name == "margin_percent" else
        10.0 if name in {"quantity", "input_sheets", "wrapper_final_sheets", "unit_count"} else 2.0
        for name in FORMULA_DEFINITIONS[key]["variables"]
    }
    evaluate_formula(key, sample_variables, {**DEFAULT_FORMULAS, key: expression.strip()})
    return expression.strip()


def validate_formula_set(formulas):
    unknown = set(formulas) - set(FORMULA_DEFINITIONS)
    if unknown:
        raise ValueError(f"Unknown formulas: {', '.join(sorted(unknown))}")
    validated = dict(DEFAULT_FORMULAS)
    for key, expression in formulas.items():
        validated[key] = validate_formula(key, expression)
    return validated