from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra='forbid')

    role: Literal['user', 'assistant', 'system']
    content: str


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')

    repo_id: int | str
    messages: list[ChatMessage] = Field(min_length=1)

    def last_user_question(self) -> str | None:
        for message in reversed(self.messages):
            if message.role == 'user':
                question = message.content.strip()
                return question or None
        return None


class ChatSource(BaseModel):
    model_config = ConfigDict(extra='forbid', populate_by_name=True)

    file_path: str = Field(min_length=1, alias='filePath')
    start_line: int | None = Field(default=None, alias='startLine')
    end_line: int | None = Field(default=None, alias='endLine')


class RetrievedChunk(BaseModel):
    model_config = ConfigDict(extra='forbid')

    text: str = Field(min_length=1)
    source: ChatSource
    score: float | None = None
