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
    def __init__(self, message: str = "Upstream service unavailable"):
        super().__init__(message=message, status_code=503, code="service_unavailable")


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
        request_id = getattr(request.state, "request_id", None)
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
                    "code": "database_unavailable",
                    "message": "Database connection temporarily unavailable. Please try again in a moment.",
                    "request_id": request_id,
                }
            },
        )
