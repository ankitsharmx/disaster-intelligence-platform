"""
Rate limiting and login brute-force protection with Redis backend and in-memory fallback.

1. LoginThrottle:
   - Tracks FAILED attempts per (client ip, email) in a sliding window and locks out for
     LOGIN_LOCKOUT_SECONDS after LOGIN_MAX_FAILURES failures (429 + Retry-After).
   - Tracks aggregate IP failures across all emails (LOGIN_IP_MAX_FAILURES) to stop
     credential stuffing while avoiding trivial single-typo lockouts behind shared NAT.
2. EndpointRateLimiter:
   - Reusable sliding-window per-client limiter for anonymous report spam and AI cost caps.
3. get_client_ip(request):
   - Extracts X-Forwarded-For / X-Real-IP ONLY when settings.TRUST_PROXY_HEADERS is True
     to avoid client header spoofing.
"""
import time
from collections import defaultdict, deque
from typing import Deque, Dict, Optional, Tuple
from fastapi import Request

from app.core.config import settings

try:
    import redis as redis_lib
except ImportError:  # pragma: no cover
    redis_lib = None


def get_client_ip(request: Optional[Request]) -> str:
    if request is None:
        return "unknown"
    if settings.TRUST_PROXY_HEADERS:
        xff = request.headers.get("x-forwarded-for")
        if xff:
            first = xff.split(",")[0].strip()
            if first:
                return first
        x_real = request.headers.get("x-real-ip")
        if x_real and x_real.strip():
            return x_real.strip()
    return request.client.host if request.client else "unknown"


class _RedisMixin:
    def __init__(self, use_redis: bool = True) -> None:
        self._redis_client: Optional[object] = None
        self._use_redis: bool = use_redis
        self._next_retry_at: float = 0.0

    def _get_redis(self):
        if not self._use_redis or redis_lib is None:
            return None
        now = time.monotonic()
        if self._redis_client is None:
            if now < self._next_retry_at:
                return None
            try:
                client = redis_lib.Redis.from_url(
                    settings.REDIS_URL,
                    decode_responses=True,
                    socket_connect_timeout=0.25,
                    socket_timeout=0.25,
                )
                client.ping()
                self._redis_client = client
            except Exception:
                # Retry Redis after 30s instead of disabling permanently on transient startup delay
                self._next_retry_at = now + 30.0
                return None
        return self._redis_client


class LoginThrottle(_RedisMixin):
    def __init__(self, use_redis: bool = True) -> None:
        super().__init__(use_redis=use_redis)
        self._fails: Dict[Tuple[str, str], Deque[float]] = defaultdict(deque)
        self._ip_fails: Dict[str, Deque[float]] = defaultdict(deque)

    @staticmethod
    def _key(ip: str, email: str) -> Tuple[str, str]:
        return (ip or "unknown", (email or "").strip().lower())

    @staticmethod
    def _redis_key(ip: str, email: str) -> str:
        norm_ip = ip or "unknown"
        norm_email = (email or "").strip().lower()
        return f"login_throttle:{norm_ip}:{norm_email}"

    @staticmethod
    def _redis_ip_key(ip: str) -> str:
        return f"login_ip_throttle:{ip or 'unknown'}"

    def _prune(self, q: Deque[float], now: float) -> None:
        window = settings.LOGIN_LOCKOUT_SECONDS
        while q and now - q[0] > window:
            q.popleft()

    def retry_after(self, ip: str, email: str) -> int:
        """Seconds the caller must wait (0 = allowed)."""
        r = self._get_redis()
        if r is not None:
            try:
                rkey = self._redis_key(ip, email)
                count = r.get(rkey)
                if count is not None and int(count) >= settings.LOGIN_MAX_FAILURES:
                    ttl = r.ttl(rkey)
                    return max(1, int(ttl if ttl and ttl > 0 else settings.LOGIN_LOCKOUT_SECONDS))

                ip_key = self._redis_ip_key(ip)
                ip_count = r.get(ip_key)
                if ip_count is not None and int(ip_count) >= settings.LOGIN_IP_MAX_FAILURES:
                    ttl = r.ttl(ip_key)
                    return max(1, int(ttl if ttl and ttl > 0 else settings.LOGIN_LOCKOUT_SECONDS))
                return 0
            except Exception:
                self._redis_client = None

        now = time.monotonic()
        q = self._fails[self._key(ip, email)]
        self._prune(q, now)
        if len(q) >= settings.LOGIN_MAX_FAILURES:
            return max(1, int(settings.LOGIN_LOCKOUT_SECONDS - (now - q[0])))

        iq = self._ip_fails[ip or "unknown"]
        self._prune(iq, now)
        if len(iq) >= settings.LOGIN_IP_MAX_FAILURES:
            return max(1, int(settings.LOGIN_LOCKOUT_SECONDS - (now - iq[0])))
        return 0

    def record_failure(self, ip: str, email: str) -> None:
        r = self._get_redis()
        if r is not None:
            try:
                rkey = self._redis_key(ip, email)
                ip_key = self._redis_ip_key(ip)
                pipe = r.pipeline()
                pipe.incr(rkey)
                pipe.expire(rkey, settings.LOGIN_LOCKOUT_SECONDS)
                pipe.incr(ip_key)
                pipe.expire(ip_key, settings.LOGIN_LOCKOUT_SECONDS)
                pipe.execute()
                return
            except Exception:
                self._redis_client = None

        now = time.monotonic()
        self._fails[self._key(ip, email)].append(now)
        self._ip_fails[ip or "unknown"].append(now)

    def reset(self, ip: str, email: str) -> None:
        r = self._get_redis()
        if r is not None:
            try:
                r.delete(self._redis_key(ip, email))
            except Exception:
                self._redis_client = None
        self._fails.pop(self._key(ip, email), None)

    def clear_all(self) -> None:
        r = self._get_redis()
        if r is not None:
            try:
                for prefix in ("login_throttle:*", "login_ip_throttle:*"):
                    keys = list(r.scan_iter(prefix))
                    if keys:
                        r.delete(*keys)
            except Exception:
                self._redis_client = None
        self._fails.clear()
        self._ip_fails.clear()


class EndpointRateLimiter(_RedisMixin):
    """Fixed/sliding-window endpoint rate limiter with Redis + in-memory fallback."""

    def __init__(self, prefix: str, max_requests: int, window_seconds: int = 60, use_redis: bool = True) -> None:
        super().__init__(use_redis=use_redis)
        self.prefix = prefix
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)

    def check_and_consume(self, key: str, limit: Optional[int] = None) -> int:
        """Consumes one slot for `key`. Returns 0 if permitted, or retry-after seconds (>0) if limited."""
        effective_limit = limit if limit is not None else self.max_requests
        norm_key = key or "unknown"

        r = self._get_redis()
        if r is not None:
            try:
                rkey = f"ratelimit:{self.prefix}:{norm_key}"
                current = r.incr(rkey)
                if current == 1:
                    r.expire(rkey, self.window_seconds)
                if int(current) > effective_limit:
                    ttl = r.ttl(rkey)
                    return max(1, int(ttl if ttl and ttl > 0 else self.window_seconds))
                return 0
            except Exception:
                self._redis_client = None

        now = time.monotonic()
        q = self._buckets[norm_key]
        while q and now - q[0] >= self.window_seconds:
            q.popleft()
        if len(q) >= effective_limit:
            return max(1, int(self.window_seconds - (now - q[0])))
        q.append(now)
        return 0

    def clear_all(self) -> None:
        r = self._get_redis()
        if r is not None:
            try:
                keys = list(r.scan_iter(f"ratelimit:{self.prefix}:*"))
                if keys:
                    r.delete(*keys)
            except Exception:
                self._redis_client = None
        self._buckets.clear()


login_throttle = LoginThrottle()
report_submit_limiter = EndpointRateLimiter(
    "report_submit", max_requests=settings.REPORT_RATE_LIMIT_PER_MINUTE, window_seconds=60
)
media_upload_limiter = EndpointRateLimiter(
    "media_upload", max_requests=settings.MEDIA_UPLOAD_RATE_LIMIT_PER_MINUTE, window_seconds=60
)
mitra_rate_limiter = EndpointRateLimiter(
    "mitra_chat", max_requests=settings.MITRA_RATE_LIMIT_PER_MINUTE, window_seconds=60
)
