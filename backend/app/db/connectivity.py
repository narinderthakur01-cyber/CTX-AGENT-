import json
import socket
import ssl
import time
import urllib.parse
import urllib.request
import certifi
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine, URL, make_url

from app.core.logging import logger


def resolve_via_google_doh(
    hostname: str,
    timeout: float = 5.0,
    max_retries: int = 2,
) -> list[str]:
    """Resolve IPv4 A records via Google Public DNS-over-HTTPS using stdlib."""
    params = urllib.parse.urlencode({"name": hostname, "type": "A"})
    doh_url = f"https://dns.google/resolve?{params}"
    ctx = ssl.create_default_context(cafile=certifi.where())
    last_err: Exception | None = None

    for attempt in range(1, max_retries + 2):
        try:
            req = urllib.request.Request(
                doh_url,
                headers={
                    "Accept": "application/dns-json",
                    "User-Agent": "ContextAI-DBConnectivity/1.0",
                },
            )
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            if data.get("Status") != 0:
                raise RuntimeError(f"DoH query returned status={data.get('Status')}")
            ips = [
                ans["data"]
                for ans in data.get("Answer", [])
                if ans.get("type") == 1 and ans.get("data")
            ]
            if not ips:
                raise RuntimeError(f"DoH returned no A records for {hostname}")
            return ips
        except Exception as exc:
            last_err = exc
            if attempt <= max_retries:
                time.sleep(0.4 * attempt)

    raise RuntimeError(f"Google DoH resolution failed for {hostname}: {last_err}")


def _pick_reachable_ipv4(ips: list[str], port: int = 5432, probe_timeout: float = 4.0) -> str:
    """Return the first IPv4 address that accepts a TCP connection within probe_timeout."""
    for ip in ips:
        try:
            with socket.create_connection((ip, port), timeout=probe_timeout):
                return ip
        except OSError as exc:
            logger.warning("Neon IPv4 probe failed for %s:%d (%s); trying next.", ip, port, exc)
    return ips[0]


def resolve_host_with_fallback(
    hostname: str,
    port: int = 5432,
    doh_timeout: float = 5.0,
) -> str | None:
    """
    Attempt system IPv4 DNS first; fall back to Google DoH (A record) if system DNS fails.
    Probes resolved IPv4 addresses to avoid unreachable IPs or IPv6 stalls,
    while preserving the original hostname for TLS verify-full verification.
    """
    try:
        infos = socket.getaddrinfo(hostname, port, family=socket.AF_INET, type=socket.SOCK_STREAM)
        ips = list(dict.fromkeys(info[4][0] for info in infos if info[4]))
        if ips:
            return _pick_reachable_ipv4(ips, port=port)
    except socket.gaierror as exc:
        logger.warning(
            "System DNS resolution failed for %s (%s); falling back to Google DoH.",
            hostname,
            exc,
        )
    ips = resolve_via_google_doh(hostname, timeout=doh_timeout)
    logger.info("Google DoH resolved %s to %d IPv4 address(es).", hostname, len(ips))
    return _pick_reachable_ipv4(ips, port=port)


def normalize_pg_url(raw_url: str) -> URL:
    url = make_url(raw_url)
    if url.drivername in ("postgres", "postgresql"):
        url = url.set(drivername="postgresql+psycopg")
    return url


def build_neon_engine(
    raw_url: str,
    pool_size: int = 5,
    max_overflow: int = 5,
    connect_timeout: int = 10,
    doh_timeout: float = 5.0,
) -> Engine:
    """
    Create a SQLAlchemy 2.x Engine for Neon PostgreSQL with:
    - Psycopg 3 driver
    - sslmode=verify-full + certifi CA bundle (strict TLS hostname verification)
    - Dynamic Google DoH hostaddr fallback if system DNS refuses the Neon host
    """
    url = normalize_pg_url(raw_url)
    connect_args: dict[str, object] = {
        "connect_timeout": connect_timeout,
        "sslmode": "verify-full",
        "sslrootcert": certifi.where(),
    }

    if url.host:
        hostaddr = resolve_host_with_fallback(
            url.host,
            port=url.port or 5432,
            doh_timeout=doh_timeout,
        )
        if hostaddr:
            connect_args["host"] = url.host
            connect_args["hostaddr"] = hostaddr

    return create_engine(
        url,
        connect_args=connect_args,
        pool_size=pool_size,
        max_overflow=max_overflow,
        pool_pre_ping=True,
        pool_recycle=300,
    )
