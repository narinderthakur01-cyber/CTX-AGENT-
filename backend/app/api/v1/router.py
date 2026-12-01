from fastapi import APIRouter

from app.api.v1 import ai, auth, conversations, documents, feedback, guest, health, workspaces

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(guest.router)
api_router.include_router(workspaces.router)
api_router.include_router(documents.router)
api_router.include_router(conversations.router)
api_router.include_router(ai.router)
api_router.include_router(feedback.router)
