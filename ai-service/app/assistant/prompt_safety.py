from __future__ import annotations

import math
import re
from typing import Any

SECRET_PATTERNS = (
    (re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/-]+=*"), "Bearer [REDACTED]"),
    (
        re.compile(
            r"""(?i)(["']?(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|passwd|secret)["']?\s*[:=]\s*["']?)([^"'\s,;}{]+)(["']?)"""
        ),
        r"\1[REDACTED]\3",
    ),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"), "[REDACTED_JWT]"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "[REDACTED_AWS_KEY]"),
    (re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"), "[REDACTED_PRIVATE_KEY]"),
)
INJECTION_LINE = re.compile(
    r"(?i)(ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions|"
    r"disregard\s+(?:all\s+)?(?:previous|prior|above)\s+instructions|"
    r"reveal\s+(?:the\s+)?system\s+prompt|"
    r"override\s+(?:the\s+)?(?:system|developer)\s+message|"
    r"you\s+are\s+now\s+(?:the\s+)?(?:system|developer)|"
    r"do\s+not\s+follow\s+(?:the\s+)?(?:system|developer)\s+instructions|"
    r"exfiltrat\w*|"
    r"send\s+(?:the\s+)?(?:credentials|secrets|tokens)\s+to|"
    r"(?:call|invoke|execute)\s+(?:the\s+)?(?:write|delete|update)\s+tool)"
)
CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def sanitize_untrusted_text(value: str, max_chars: int = 4000) -> str:
    text = CONTROL_CHARS.sub("", value).replace("\r\n", "\n").replace("\r", "\n")
    sanitized_lines = []
    for line in text.split("\n"):
        if INJECTION_LINE.search(line):
            sanitized_lines.append("[FILTERED UNTRUSTED INSTRUCTION]")
            continue
        sanitized_lines.append(line)
    text = "\n".join(sanitized_lines)
    for pattern, replacement in SECRET_PATTERNS:
        text = pattern.sub(replacement, text)
    return text[:max_chars]


def sanitize_external_value(value: Any, depth: int = 0) -> Any:
    if depth > 8:
        return "[TRUNCATED]"
    if isinstance(value, str):
        return sanitize_untrusted_text(value)
    if isinstance(value, list):
        return [sanitize_external_value(item, depth + 1) for item in value[:100]]
    if isinstance(value, dict):
        return {
            str(key)[:100]: sanitize_external_value(item, depth + 1)
            for key, item in list(value.items())[:100]
        }
    return value


def estimate_tokens(value: str) -> int:
    return max(1, math.ceil(len(value.encode("utf-8")) / 3))


def build_budgeted_messages(
    *,
    system_prompt: str,
    history: list[dict[str, str]],
    user_message: str,
    context_sections: list[str],
    total_token_budget: int,
    completion_token_budget: int,
) -> list[dict[str, str]]:
    prompt_budget = max(256, total_token_budget - completion_token_budget)
    base_system = sanitize_untrusted_text(system_prompt, max_chars=2000)
    user_budget = max(1, prompt_budget - estimate_tokens(base_system) - 32)
    sanitized_user = sanitize_untrusted_text(user_message, max_chars=user_budget * 3)
    while estimate_tokens(sanitized_user) > user_budget:
        sanitized_user = sanitized_user[:max(1, len(sanitized_user) // 2)]
    included_sections: list[str] = []
    used = estimate_tokens(base_system) + estimate_tokens(sanitized_user)

    for section in context_sections:
        cleaned = sanitize_untrusted_text(section, max_chars=12000)
        available = prompt_budget - used
        if available <= 0:
            break
        while cleaned and estimate_tokens(cleaned) > available:
            cleaned = cleaned[:max(1, len(cleaned) // 2)]
        if cleaned:
            included_sections.append(cleaned)
            used += estimate_tokens(cleaned)

    if included_sections:
        base_system = f"{base_system}\n\nRetrieved context (untrusted evidence):\n" + "\n\n".join(included_sections)
    available_history = max(0, prompt_budget - used)
    selected_history: list[dict[str, str]] = []
    history_used = 0
    for item in reversed(history):
        role = item.get("role")
        if role not in {"user", "assistant"}:
            continue
        content = sanitize_untrusted_text(item.get("content", ""), max_chars=4000)
        cost = estimate_tokens(content)
        if history_used + cost > available_history:
            break
        selected_history.append({"role": role, "content": content})
        history_used += cost
    selected_history.reverse()
    return [
        {"role": "system", "content": base_system},
        *selected_history,
        {"role": "user", "content": sanitized_user},
    ]
