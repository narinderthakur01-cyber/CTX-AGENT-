from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

from app.core.logging import logger


class AppError(Exception):
    def __init__(self, message: str, status_code: int = 400, code: str = "bad_request"):
        self.message = message
        self.status_code = status_code
        self.code = code
        super().__init__(message)


class NotFoundError(AppError):
    def __init__(self, message: str = "Resource not found"):
        super().__init__(message=message, status_code=404, code="not_found")


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Authentication required"):
        super().__init__(message=message, status_code=401, code="unauthorized")


class ForbiddenError(AppError):
    def __init__(self, message: str = "Access denied"):
        super().__init__(message=message, status_code=403, code="forbidden")


class RateLimitError(AppError):
    def __init__(self, message: str = "Too many requests. Please slow down."):
        super().__init__(message=message, status_code=429, code="rate_limited")


class ServiceUnavailableError(AppError):
    def __init__(
        self,
        message: str = "Upstream service unavailable",
        code: str = "service_unavailable",
        stage: str | None = None,
    ):
        self.stage = stage
        super().__init__(message=message, status_code=503, code=code)


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
        if exc.status_code >= 500:
            logger.error(
                "AppError %s on %s %s (code=%s, stage=%s, request_id=%s): %s",
                exc.status_code,
                request.method,
                request.url.path,
                exc.code,
                getattr(exc, "stage", None),
                request_id,
                exc.message,
                exc_info=True,
            )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "request_id": request_id,
                }
            },
        )

    @app.exception_handler(OperationalError)
    async def db_operational_error_handler(request: Request, exc: OperationalError) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
        logger.error(
            "Database OperationalError on %s %s (request_id=%s): %s",
            request.method,
            request.url.path,
            request_id,
            type(exc).__name__,
            exc_info=True,
        )
        return JSONResponse(
            status_code=503,
            content={
                "error": {
                    "code": "DATABASE_UNAVAILABLE",
                    "message": "Database connection temporarily unavailable. Please try again in a moment.",
                    "request_id": request_id,
                }
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
        logger.error(
            "Unhandled %s on %s %s (request_id=%s)",
            type(exc).__name__,
            request.method,
            request.url.path,
            request_id,
            exc_info=True,
        )
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected internal error occurred. Please try again.",
                    "request_id": request_id,
                }
            },
        )
