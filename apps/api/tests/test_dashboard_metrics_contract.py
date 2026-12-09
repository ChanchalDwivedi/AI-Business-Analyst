import pytest
from pydantic import ValidationError

from app.account_schemas import Draft


def dashboard_payload():
    return {
        "id": "dc605b60-757c-4567-81ee-fd1132c1531d",
        "version": 1,
        "theme": "minimal",
        "measure": 0,
        "dataset": {"name": "Orders", "columns": ["Total"], "rows": [["12"]]},
    }


def test_legacy_and_metric_drafts_round_trip_as_json():
    payload = dashboard_payload()
    assert Draft.model_validate(payload).model_dump(mode="json", exclude_unset=True) == payload
    payload["metrics"] = {
        "columns": [{"name": "Double", "formula": "[Total] * 2"}],
        "kpis": [{"name": "Total", "description": "", "formula": "SUM([Double])"}],
    }
    payload["measure"] = 1
    assert Draft.model_validate(payload).model_dump(mode="json", exclude_unset=True) == payload


@pytest.mark.parametrize("period", [
    {"dateColumn": 0},
    {"dateColumn": 1, "period": "month", "comparison": "growth"},
])
def test_rejects_incomplete_or_out_of_range_comparisons(period):
    payload = dashboard_payload()
    payload["metrics"] = {
        "columns": [],
        "kpis": [{"name": "Growth", "description": "", "formula": "SUM([Total])", **period}],
    }
    with pytest.raises(ValidationError):
        Draft.model_validate(payload)
