from typing import Annotated, Literal
from uuid import UUID

from pydantic import StringConstraints

from app.account_schemas import Contract

WorkspaceRole = Literal["admin", "editor", "viewer"]


class WorkspaceName(Contract):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class Workspace(WorkspaceName):
    id: UUID
    role: WorkspaceRole


class MemberEmail(Contract):
    email: Annotated[str, StringConstraints(
        strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$",
    )]


class WorkspaceMember(MemberEmail):
    role: WorkspaceRole
