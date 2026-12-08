import re
from typing import Any

_VAR_PATTERN = re.compile(r"\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}")


def extract_template_variables(text: str | None) -> list[str]:
    """Return sorted unique placeholder variable names found in a template string."""
    if not text:
        return []
    found = _VAR_PATTERN.findall(text)
    seen: set[str] = set()
    ordered: list[str] = []
    for key in found:
        if key not in seen:
            seen.add(key)
            ordered.append(key)
    return ordered


def render_template_text(template_text: str, variables: dict[str, Any] | None) -> str:
    """Substitute {{variable}} placeholders using provided values, leaving missing ones intact."""
    if not variables:
        return template_text

    def _replace(match: re.Match[str]) -> str:
        key = match.group(1)
        if key in variables and variables[key] is not None:
            return str(variables[key])
        return match.group(0)

    return _VAR_PATTERN.sub(_replace, template_text)
