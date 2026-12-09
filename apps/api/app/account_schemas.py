from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Appearance = Literal["light", "dark"]
Theme = Literal["minimal", "dark", "glass", "neumorphic", "corporate", "gradient", "pastel", "brutalist"]
Email = Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")]
Password = Annotated[str, StringConstraints(min_length=12, max_length=128)]
DisplayName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=80, pattern=r"^[^\p{Cc}]+$"),
]
RecoveryToken = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RecoveryRequest(Contract):
    email: Email


class PasswordConfirmation(Contract):
    password: Password


class Credentials(Contract):
    email: Email
    password: Password


class PasswordReset(PasswordConfirmation):
    token: RecoveryToken


class RecoveryResult(Contract):
    ok: Literal[True] = True


class Account(Contract):
    email: str
    appearance: Appearance | None
    display_name: str | None


class SessionState(Contract):
    account: Account | None


class Preference(Contract):
    appearance: Appearance


class Profile(Contract):
    display_name: DisplayName | None


SemanticLabel = Annotated[str, StringConstraints(min_length=1, max_length=120, pattern=r"^[^\p{Cc}]+$")]
SemanticText = Annotated[str, StringConstraints(max_length=120, pattern=r"^[^\p{Cc}]*$")]


class SemanticField(Contract):
    name: Annotated[str, StringConstraints(min_length=1, max_length=120)]
    kind: SemanticLabel
    role: SemanticLabel
    semantic: SemanticText
    unit: SemanticText


class DatasetSemantic(Contract):
    domain: SemanticLabel
    classification: SemanticLabel
    fields: list[SemanticField] = Field(min_length=1, max_length=30)


class Dataset(Contract):
    semantic: DatasetSemantic | None = None
    name: Annotated[str, StringConstraints(min_length=1, max_length=255)]
    columns: list[Annotated[str, StringConstraints(min_length=1, max_length=120)]] = Field(min_length=1, max_length=30)
    rows: list[Annotated[list[Annotated[str, StringConstraints(max_length=2000)]], Field(max_length=30)]] = Field(min_length=1, max_length=3000)

    @model_validator(mode="after")
    def check_table(self):
        if self.semantic and [field.name for field in self.semantic.fields] != self.columns:
            raise ValueError("Semantic fields must match dataset columns.")
        ncols = len(self.columns)
        if len(set(self.columns)) != ncols or any(len(row) != ncols for row in self.rows):
            raise ValueError("Rows must match unique headers.")
        return self


ColumnIndex = Annotated[int, Field(strict=True, ge=0, le=29)]


class DashboardChart(Contract):
    kind: Literal["line", "bar"]
    measure: ColumnIndex


class DashboardView(Contract):
    filter: str = Field(max_length=200)
    sort: Literal["source", "ascending", "descending"]
    sortColumn: ColumnIndex
    layout: Literal["grid", "stack"]
    charts: list[DashboardChart] | None = Field(default=None, max_length=6)


class Draft(Contract):
    version: Literal[1]
    id: UUID
    dataset: Dataset
    theme: Theme
    measure: int = Field(strict=True, ge=0)
    view: DashboardView | None = None

    @model_validator(mode="after")
    def check_measure(self):
        count = len(self.dataset.columns)
        if self.measure >= count or (self.view and (
            self.view.sortColumn >= count
            or any(chart.measure >= count for chart in self.view.charts or [])
        )):
            raise ValueError("Invalid dashboard column.")
        return self


class SavedDashboard(Contract):
    id: UUID
    name: str
    theme: Theme
    row_count: int
