from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Final, Literal
from urllib.parse import urlparse

GitProvider = Literal['github', 'gitlab']

SUPPORTED_HOSTS: Final[dict[str, GitProvider]] = {
    'github.com': 'github',
    'gitlab.com': 'gitlab',
}
REPOSITORY_NAME_PATTERN = re.compile(r'^[A-Za-z0-9_.-]+$')


@dataclass(frozen=True, slots=True)
class GitRepositoryReference:
    provider: GitProvider
    owner: str
    name: str


def parse_git_repository_url(url: str) -> GitRepositoryReference | None:
    parsed_url = urlparse(url.strip())
    if parsed_url.scheme not in {'http', 'https'}:
        return None

    host = parsed_url.netloc.lower()
    if host.startswith('www.'):
        host = host[4:]

    provider = SUPPORTED_HOSTS.get(host)
    if provider is None:
        return None

    path_parts = [part for part in parsed_url.path.split('/') if part]
    if len(path_parts) != 2:
        return None

    owner, raw_repository_name = path_parts
    repository_name = (
        raw_repository_name[:-4] if raw_repository_name.endswith('.git') else raw_repository_name
    )

    if not REPOSITORY_NAME_PATTERN.fullmatch(owner):
        return None

    if not REPOSITORY_NAME_PATTERN.fullmatch(repository_name):
        return None

    return GitRepositoryReference(provider=provider, owner=owner, name=repository_name)


def is_valid_git_repository_url(url: str) -> bool:
    return parse_git_repository_url(url) is not None
