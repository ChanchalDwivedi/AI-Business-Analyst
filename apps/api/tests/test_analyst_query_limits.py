import pytest

from app.routes.analyst import _query_result


def test_duckdb_query_rejects_result_over_response_byte_budget():
    with pytest.raises(ValueError, match="1 MiB response limit"):
        _query_result("SELECT repeat('x', 1100000) AS payload FROM dataset", ["source"], [["x"]])
