from copy import deepcopy

import pytest
from pydantic import ValidationError

from app.account_schemas import Draft


@pytest.fixture
def draft():
    return {
        "version": 1, "id": "c475d01c-6042-4ce3-a69f-05dc546fe2d2",
        "dataset": {"name": "Test", "columns": ["Date"], "rows": [["2024-02-29"]]},
        "theme": "minimal", "measure": 0,
        "view": {"filter": "", "sort": "source", "sortColumn": 0, "layout": "grid", "filters": {
            "global": [{"column": 0, "from": "2024-02-29"}],
            "charts": {"0": [{"column": 0, "values": ["2024-02-29"]}]},
            "cross": {"column": 0, "values": [""]},
        }},
    }


def test_filters_keep_wire_names_when_serialized_for_storage(draft):
    assert Draft.model_validate(draft).model_dump(mode="json", exclude_unset=True) == draft
    legacy = deepcopy(draft)
    del legacy["view"]["filters"]
    assert Draft.model_validate(legacy).model_dump(mode="json", exclude_unset=True) == legacy


@pytest.mark.parametrize("rule", [
    {"column": 1, "values": ["x"]},
    {"column": 0, "values": ["x"], "from": "2024-01-01"},
    {"column": 0, "from": "2023-02-29"},
    {"column": 0, "from": "2024-02-29", "to": "2024-02-28"},
    {"column": 0, "values": []},
])
def test_rejects_invalid_rule(draft, rule):
    draft["view"]["filters"]["global"] = [rule]
    with pytest.raises(ValidationError):
        Draft.model_validate(draft)
