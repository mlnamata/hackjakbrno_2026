from datetime import date

from app.domain.orders import OrderContext, check, unacknowledged

TODAY = date(2026, 11, 27)
ENT_OK = {c: {"entitled_now": True, "due": "2026-01-01"} for c in ("maska", "filtry", "hadice", "zvlhcovac")}


def ctx(**kw) -> OrderContext:
    base = dict(today=TODAY, has_diagnosis=True, device_issued=date(2025, 1, 10), entitlements=ENT_OK,
                humidifier_used=True, adherence_pct=90.0, adherence_category="good", recent_orders=())
    base.update(kw)
    return OrderContext(**base)


def codes(ws):
    return [w["code"] for w in ws]


def test_sensible_order_has_no_warnings():
    assert check([{"code": "maska", "qty": 1, "size": "M"}, {"code": "filtry", "qty": 1}], ctx()) == []


def test_component_without_entitlement_warns_with_date():
    ent = {**ENT_OK, "maska": {"entitled_now": False, "due": "2027-03-15"}}
    ws = check([{"code": "maska", "qty": 1, "size": "M"}], ctx(entitlements=ent))
    assert codes(ws) == ["not_entitled"] and "15. 3. 2027" in ws[0]["text"] and ws[0]["key"] == "not_entitled:maska"


def test_components_without_device_and_diagnosis_are_high():
    ws = check([{"code": "hadice", "qty": 1}], ctx(device_issued=None, has_diagnosis=False))
    assert {"no_pap_device", "missing_diagnosis"} <= set(codes(ws))
    assert all(w["severity"] == "high" for w in ws[:2])


def test_new_device_too_early_and_old_device_ok():
    assert "device_too_new" in codes(check([{"code": "pristroj", "qty": 1}], ctx()))
    assert check([{"code": "pristroj", "qty": 1}], ctx(device_issued=date(2021, 6, 1))) == []


def test_quantity_mask_size_humidifier_duplicates_adherence():
    recent = ({"created_at": "2026-11-01T10:00:00+00:00", "items": [{"code": "zvlhcovac", "qty": 1}]},)
    ws = check([{"code": "maska", "qty": 3}, {"code": "zvlhcovac", "qty": 1}],
               ctx(humidifier_used=False, adherence_pct=30.0, adherence_category="poor", recent_orders=recent))
    assert set(codes(ws)) == {"qty_over_limit", "mask_size_missing", "humidifier_unused", "ordered_recently",
                              "low_adherence"}
    old = ({"created_at": "2026-05-01T10:00:00+00:00", "items": [{"code": "zvlhcovac", "qty": 1}]},)
    assert "ordered_recently" not in codes(check([{"code": "zvlhcovac", "qty": 1}], ctx(recent_orders=old)))


def test_empty_unknown_and_duplicate_items():
    assert codes(check([], ctx())) == ["empty"]
    assert set(codes(check([{"code": "x"}, {"code": "filtry"}, {"code": "filtry"}], ctx()))) == {"unknown_item",
                                                                                                  "duplicate_item"}


def test_acknowledgement_by_key():
    ws = check([{"code": "maska", "qty": 1}], ctx())
    assert unacknowledged(ws, []) == ws
    assert unacknowledged(ws, [w["key"] for w in ws]) == []
