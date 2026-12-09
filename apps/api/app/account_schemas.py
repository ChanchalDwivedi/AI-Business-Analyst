from datetime import date, datetime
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
AnalysisTimestamp = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$")]


class AnalysisSettings(Contract):
    measure: ColumnIndex
    date: ColumnIndex | None = None
    compare: ColumnIndex | None = None
    group: ColumnIndex | None = None
    horizon: int = Field(strict=True, ge=1, le=12)


class AnalysisEvidence(Contract):
    id: str = Field(min_length=1, max_length=80)
    label: str = Field(min_length=1, max_length=160)
    detail: str = Field(min_length=1, max_length=600)


class AnalysisRun(Contract):
    id: UUID
    createdAt: AnalysisTimestamp
    measure: str = Field(min_length=1, max_length=120)
    filter: str = Field(max_length=200)
    settings: AnalysisSettings
    evidence: list[AnalysisEvidence] = Field(max_length=24)
    limitations: list[Annotated[str, StringConstraints(min_length=1, max_length=500)]] = Field(max_length=12)

    @model_validator(mode="after")
    def check_timestamp(self):
        datetime.fromisoformat(self.createdAt)
        return self


MetricName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80, pattern=r"^[^\p{Cc}]+$")]
MetricFormula = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300, pattern=r"^[^\p{Cc}]+$")]


class CalculatedColumn(Contract):
    name: MetricName
    formula: MetricFormula


class MetricDefinition(CalculatedColumn):
    description: Annotated[str, StringConstraints(max_length=240, pattern=r"^[^\p{Cc}]*$")]
    dateColumn: ColumnIndex | None = None
    period: Literal["month", "quarter", "year"] | None = None
    comparison: Literal["change", "growth"] | None = None

    @model_validator(mode="after")
    def check_period(self):
        provided = (self.dateColumn is not None, self.period is not None, self.comparison is not None)
        if any(provided) and not all(provided):
            raise ValueError("A period comparison requires a date column, period, and comparison type.")
        return self


class DashboardMetrics(Contract):
    columns: list[CalculatedColumn] = Field(max_length=8)
    kpis: list[MetricDefinition] = Field(max_length=8)

    @model_validator(mode="after")
    def check_names(self):
        if len({item.name for item in self.kpis}) != len(self.kpis):
            raise ValueError("KPI names must be unique.")
        if len({item.name for item in self.columns}) != len(self.columns):
            raise ValueError("Calculated column names must be unique.")
        return self


class DashboardChart(Contract):
    kind: Literal["line", "bar", "pie", "donut", "area", "scatter", "funnel", "waterfall", "map", "histogram"]
    measure: ColumnIndex
    x: ColumnIndex | None = None
    title: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, max_length=400)
    page: str | None = Field(default=None, min_length=1, max_length=80)
    width: int | None = Field(default=None, strict=True, ge=1, le=2)
    height: int | None = Field(default=None, strict=True, ge=180, le=600)
    aggregation: Literal["sum", "avg", "count", "distinct", "min", "max"] | None = None
    xLabel: str | None = Field(default=None, max_length=80)
    yLabel: str | None = Field(default=None, max_length=80)
    legend: bool | None = Field(default=None, strict=True)


FilterValue = Annotated[str, Field(max_length=2000)]
FilterDate = Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$")]
ChartFilterIndex = Annotated[str, Field(pattern=r"^(?:[0-9]|1[01])$")]


class FilterRule(Contract):
    model_config = ConfigDict(serialize_by_alias=True)
    column: ColumnIndex
    values: list[FilterValue] | None = Field(default=None, min_length=1, max_length=30)
    from_date: FilterDate | None = Field(default=None, alias="from")
    to: FilterDate | None = None

    @model_validator(mode="after")
    def validate_kind(self):
        for key in ("values", "from_date", "to"):
            if key in self.model_fields_set and getattr(self, key) is None:
                raise ValueError("Omit unused filter fields.")
        if self.values is not None:
            if self.from_date or self.to:
                raise ValueError("Choose one filter type.")
            return self
        start = date.fromisoformat(self.from_date) if self.from_date else None
        end = date.fromisoformat(self.to) if self.to else None
        if (start is None and end is None) or (start and end and start > end):
            raise ValueError("Choose valid date bounds.")
        return self


FilterRules = Annotated[list[FilterRule], Field(max_length=10)]


class DashboardFilters(Contract):
    model_config = ConfigDict(serialize_by_alias=True)
    global_rules: FilterRules = Field(alias="global")
    charts: dict[ChartFilterIndex, FilterRules] = Field(max_length=12)
    cross: FilterRule | None = None


class KpiCardStyle(Contract):
    name: str = Field(min_length=1, max_length=160)
    label: str | None = Field(default=None, min_length=1, max_length=80)
    hidden: bool | None = Field(default=None, strict=True)


class DashboardView(Contract):
    filter: str = Field(max_length=200)
    sort: Literal["source", "ascending", "descending"]
    sortColumn: ColumnIndex
    layout: Literal["grid", "stack"]
    charts: list[DashboardChart] | None = Field(default=None, max_length=12)
    filters: DashboardFilters | None = None
    pages: list[Annotated[str, Field(min_length=1, max_length=80)]] | None = Field(default=None, max_length=12)
    kpiCards: list[KpiCardStyle] | None = Field(default=None, max_length=20)

    @model_validator(mode="after")
    def check_editor_names(self):
        names = [name.strip().lower() for name in self.pages or []]
        if any(name in ("", "overview") for name in names) or len(set(names)) != len(names):
            raise ValueError("Dashboard page names must be unique and cannot be Overview.")
        cards = [card.name for card in self.kpiCards or []]
        if len(set(cards)) != len(cards):
            raise ValueError("KPI card names must be unique.")
        return self


class ChatMessage(Contract):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=1000)


class Draft(Contract):
    version: Literal[1]
    id: UUID
    dataset: Dataset
    theme: Theme
    measure: int = Field(strict=True, ge=0)
    view: DashboardView | None = None
    metrics: DashboardMetrics | None = None
    analysisHistory: list[AnalysisRun] | None = Field(default=None, max_length=10)
    chatHistory: list[ChatMessage] | None = Field(default=None, max_length=30)

    @model_validator(mode="after")
    def check_measure(self):
        columns = list(self.dataset.columns)
        if self.metrics:
            columns.extend(item.name for item in self.metrics.columns)
        count = len(columns)
        if count > 30 or len(set(columns)) != count:
            raise ValueError("Dashboard columns must have unique names and fit within the 30-column limit.")
        if self.metrics and any(item.dateColumn is not None and item.dateColumn >= count for item in self.metrics.kpis):
            raise ValueError("Invalid KPI date column.")
        filters = self.view.filters if self.view else None
        if filters and (
            any(rule.column >= count for rule in filters.global_rules)
            or any(rule.column >= count for rules in filters.charts.values() for rule in rules)
            or (filters.cross and filters.cross.column >= count)
        ):
            raise ValueError("Invalid filter column.")
        if self.measure >= count or (self.view and (
            self.view.sortColumn >= count
            or any(chart.measure >= count or (chart.x is not None and chart.x >= count) for chart in self.view.charts or [])
        )):
            raise ValueError("Invalid dashboard column.")
        return self


class SavedDashboard(Contract):
    id: UUID
    name: str
    theme: Theme
    row_count: int
    updated_at: datetime | None = None
