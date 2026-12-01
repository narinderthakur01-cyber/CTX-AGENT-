import logging
import re
import sys

_SECRET_PATTERN = re.compile(r"(postgresql(?:\+\w+)?://[^:@/\s]+:)([^@/\s]+)(@)", re.IGNORECASE)


class SanitizedFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        msg = super().format(record)
        return _SECRET_PATTERN.sub(r"\1***\3", msg)


def setup_logging(level: int = logging.INFO) -> logging.Logger:
    logger = logging.getLogger("contextai")
    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(
            SanitizedFormatter("%(asctime)s | %(levelname)s | %(name)s | %(message)s")
        )
        logger.addHandler(handler)
    logger.setLevel(level)
    logger.propagate = False
    return logger


logger = setup_logging()
