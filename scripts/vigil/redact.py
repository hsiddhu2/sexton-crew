"""Make a line safe to store. Pure. Requirements 4.3, 14.4 and 19.2."""
import re

CONTROL = re.compile(r"[\x00-\x1f\x7f]")
URL_CREDENTIALS = re.compile(r"(\w+://)[^/\s@]+@")
LONG_TOKEN = re.compile(r"\b[A-Za-z0-9_\-]{32,}\b")
ASSIGNMENT = re.compile(r"(?i)\b([A-Za-z0-9_.-]*(token|secret|password|passwd|apikey|api_key|authorization)[A-Za-z0-9_.-]*)\s*[=:]\s*(?:(?:bearer|basic)\s+)?\S+")
BEARER = re.compile(r"(?i)\bbearer\s+\S+")
HOME = re.compile(r"(/Users|/home)/[^/\s]+")


def safe_line(text, limit=300):
    """One plain line: no control characters, no credentials in a URL, no assignment of a secret, no long token, no home path."""
    out = CONTROL.sub(" ", str(text))
    out = URL_CREDENTIALS.sub(r"\1", out)
    out = BEARER.sub("Bearer [removed]", out)
    out = ASSIGNMENT.sub(r"\1=[removed]", out)
    out = LONG_TOKEN.sub("[removed]", out)
    out = HOME.sub(r"\1/~", out)
    out = re.sub(r"\s+", " ", out).strip()
    return out[:limit]
