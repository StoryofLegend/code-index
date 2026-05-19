from __future__ import annotations
import logging
from dataclasses import dataclass
from typing import Literal
from codeindex_rag.db.chroma import get_chroma_client

logger = logging.getLogger(__name__)

class RepositoryNotIndexedError(Exception):
    pass

@dataclass
class RawFinding:
    severity: str
    category: str
    file_path: str
    line: int
    description: str

@dataclass
class AnalysisResult:
    findings: list[RawFinding]
    analyzed_files: int
    analyzed_lines: int

class StaticAnalysisPipeline:
    def run(
        self,
        repo_id: str,
        target: Literal["repo", "file"],
        file_path: str | None = None,
    ) -> AnalysisResult:
        client = get_chroma_client()
        collection = client.get_collection(f"repo_{repo_id}")
        # Se la collection non esiste, ChromaDB lancia eccezione:
        # catturala e rilancia come RepositoryNotIndexedError
        try:
            collection = client.get_collection(f"repo_{repo_id}")
        except Exception:
            raise RepositoryNotIndexedError(f"Repository {repo_id} is not indexed")
        if target == "file":
            # Filtra i chunk per file_path usando i metadati ChromaDB
            results = collection.get(
                where={"file_path": {"$eq": file_path}},
                include=["documents", "metadatas"],
            )
        else:
            # Recupera tutti i chunk del repo
            results = collection.get(
                include=["documents", "metadatas"],
            )

        if not results["documents"]:
            # Nessun chunk trovato: repo non indicizzato o file non esistente
            raise RepositoryNotIndexedError(f"No chunks found for repo {repo_id}")

        findings = self._analyze_chunks(results)
        analyzed_files = len({m["file_path"] for m in results["metadatas"]})
        analyzed_lines = sum(
            (m.get("end_line", 0) - m.get("start_line", 0))
            for m in results["metadatas"]
        )

        return AnalysisResult(
            findings=findings,
            analyzed_files=analyzed_files,
            analyzed_lines=analyzed_lines,
        )

    def _analyze_chunks(self, results) -> list[RawFinding]:
        """
        Analisi statica sui chunk. Per lo spike: implementa regole semplici
        (pattern matching sul testo). In produzione: integrare un tool
        come semgrep o ast-grep sui sorgenti raw.
        """
        findings = []
        for doc, meta in zip(results["documents"], results["metadatas"]):
            findings.extend(self._check_chunk(doc, meta))
        return findings

    def _check_chunk(self, source: str, meta: dict) -> list[RawFinding]:
        # Esempio di regole base per lo spike:
        rules = [
            ("TODO", "medium", "maintainability", "TODO non risolto nel codice"),
            ("password", "high", "security", "Possibile hardcoded credential"),
            ("eval(", "critical", "security", "Uso di eval() pericoloso"),
        ]
        results = []
        for pattern, severity, category, description in rules:
            if pattern.lower() in source.lower():
                results.append(RawFinding(
                    severity=severity,
                    category=category,
                    file_path=meta.get("file_path", "unknown"),
                    line=meta.get("start_line", 0),
                    description=description,
                ))
        return results
