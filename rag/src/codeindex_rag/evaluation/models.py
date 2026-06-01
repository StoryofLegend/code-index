from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class MetricScore(BaseModel):
    model_config = ConfigDict(extra='forbid')

    score: float = Field(ge=0.0, le=1.0)
    explanation: str


class RAGXplainScores(BaseModel):
    model_config = ConfigDict(extra='forbid')

    context_adherence: MetricScore
    answer_relevancy: MetricScore
    similarity: MetricScore


class FeatureAnalysis(BaseModel):
    model_config = ConfigDict(extra='forbid')

    query_identifiers: list[str]
    retrieved_identifiers: list[str]
    precision: float = Field(ge=0.0, le=1.0)
    recall: float = Field(ge=0.0, le=1.0)
    top_features: list[str]


class NecessityAnalysis(BaseModel):
    model_config = ConfigDict(extra='forbid')

    key_files: list[str]
    full_context_relevance: float = Field(ge=0.0, le=1.0)
    reduced_context_relevance: float = Field(ge=0.0, le=1.0)
    probability_of_necessity: float = Field(ge=0.0, le=1.0)
    performance_shift: float


class ChunkInput(BaseModel):
    model_config = ConfigDict(extra='forbid')

    text: str = Field(min_length=1)
    file_path: str = Field(min_length=1)
    start_line: int | None = None
    end_line: int | None = None
    score: float | None = None


class EvaluationRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')

    question: str = Field(min_length=1)
    answer: str = Field(min_length=1)
    chunks: list[ChunkInput]
    run_necessity: bool = False


class EvaluationReport(BaseModel):
    model_config = ConfigDict(extra='forbid')

    question: str
    answer: str
    retrieved_files: list[str]
    ragxplain: RAGXplainScores
    feature_analysis: FeatureAnalysis
    necessity: NecessityAnalysis | None = None
    narrative: str
