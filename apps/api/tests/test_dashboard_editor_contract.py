import pytest
from pydantic import ValidationError

from app.account_schemas import DashboardView


def test_editor_layout_round_trips_filters():
    view = {
        "filter": "12", "sort": "source", "sortColumn": 0, "layout": "grid",
        "charts": [{
            "kind": "bar", "measure": 0, "width": 2, "height": 400, "aggregation": "sum",
            "xLabel": None, "yLabel": "Total", "legend": True,
        }],
        "pages": ["Details"],
        "kpiCards": [{"name": "Rows", "label": "Orders", "hidden": False}],
        "filters": {"global": [{"column": 0, "values": ["12"]}], "charts": {}},
    }
    assert DashboardView.model_validate(view).model_dump(mode="json", exclude_unset=True) == view


@pytest.mark.parametrize("invalid", [
    {"pages": ["Details", "details"]},
    {"pages": ["Overview"]},
    {"charts": [{"kind": "bar", "measure": 0, "height": 601}]},
    {"kpiCards": [{"name": "Rows"}, {"name": "Rows"}]},
])
def test_editor_layout_rejects_invalid_config(invalid):
    with pytest.raises(ValidationError):
        DashboardView.model_validate({"filter": "", "sort": "source", "sortColumn": 0, "layout": "grid", **invalid})
