import uuid
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import Actor, get_current_actor
from app.core.exceptions import AppError
from app.db.models import Document, Workspace
from app.db.session import get_db
from app.schemas.knowledge import WorkspaceCreate, WorkspaceResponse, WorkspaceUpdate
from app.services.ingestion import get_owned_workspace

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


def _to_response(db: Session, ws: Workspace) -> WorkspaceResponse:
    doc_count = (
        db.query(func.count(Document.id)).filter(Document.workspace_id == ws.id).scalar() or 0
    )
    return WorkspaceResponse(
        id=ws.id,
        name=ws.name,
        description=ws.description,
        document_count=int(doc_count),
        created_at=ws.created_at,
        updated_at=ws.updated_at,
    )


@router.post("", response_model=WorkspaceResponse, status_code=201)
def create_workspace(
    payload: WorkspaceCreate,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    ws = Workspace(
        **actor.owner_kwargs(),
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
    )
    db.add(ws)
    db.commit()
    db.refresh(ws)
    return _to_response(db, ws)


@router.get("", response_model=list[WorkspaceResponse])
def list_workspaces(
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> list[WorkspaceResponse]:
    q = actor.apply_owner_filter(db.query(Workspace), Workspace).order_by(Workspace.created_at.asc())
    return [_to_response(db, ws) for ws in q.all()]


@router.get("/{workspace_id}", response_model=WorkspaceResponse)
def get_workspace(
    workspace_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    ws = get_owned_workspace(db, actor, workspace_id)
    return _to_response(db, ws)


@router.patch("/{workspace_id}", response_model=WorkspaceResponse)
def update_workspace(
    workspace_id: uuid.UUID,
    payload: WorkspaceUpdate,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> WorkspaceResponse:
    ws = get_owned_workspace(db, actor, workspace_id)
    if payload.name is not None:
        ws.name = payload.name.strip()
    if payload.description is not None:
        ws.description = payload.description.strip()
    db.add(ws)
    db.commit()
    db.refresh(ws)
    return _to_response(db, ws)


@router.delete("/{workspace_id}")
def delete_workspace(
    workspace_id: uuid.UUID,
    actor: Actor = Depends(get_current_actor),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    ws = get_owned_workspace(db, actor, workspace_id)
    total = actor.apply_owner_filter(db.query(func.count(Workspace.id)), Workspace).scalar() or 0
    if total <= 1:
        raise AppError("Cannot delete your only remaining workspace.", status_code=400, code="last_workspace")
    db.delete(ws)
    db.commit()
    return {"status": "deleted"}
