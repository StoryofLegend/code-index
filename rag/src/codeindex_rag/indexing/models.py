from __future__ import annotations

from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field, HttpUrl


class IndexRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')

    repo_id: int | str
    git_url: str = Field(min_length=1)
    webhook_url: HttpUrl
    webhook_secret: str = Field(min_length=1)


class IndexAcceptedResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')

    job_id: str


class ErrorResponse(BaseModel):
    model_config = ConfigDict(extra='forbid')

    error: str


@dataclass(frozen=True, slots=True)
class IndexingJob:
    job_id: str
    repo_id: str
    git_url: str
    webhook_url: str
    webhook_secret: str

    @classmethod
    def from_request(cls, request: IndexRequest, job_id: str) -> 'IndexingJob':
        return cls(
            job_id=job_id,
            repo_id=str(request.repo_id),
            git_url=request.git_url.strip(),
            webhook_url=str(request.webhook_url),
            webhook_secret=request.webhook_secret,
        )
