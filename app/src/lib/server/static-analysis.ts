import type { StaticAnalysisEnrichedResult } from '@/types/static-analysis'

const RAG_SERVICE_URL = process.env.RAG_SERVICE_URL ?? 'http://localhost:8000'

export async function runStaticAnalysis(params: {
  repoId: number
  target: 'repo' | 'file'
  filePath?: string
}): Promise<StaticAnalysisEnrichedResult> {
  const res = await fetch(`${RAG_SERVICE_URL}/static-analysis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      repo_id: String(params.repoId),
      target: params.target,
      file_path: params.filePath ?? null,
    }),
  })

  if (res.status === 404) throw new StaticAnalysisError('repository_not_indexed')
  if (res.status === 422) throw new StaticAnalysisError('invalid_analysis_request')
  if (!res.ok) throw new StaticAnalysisError('rag_service_error')

  const data = await res.json()

  return {
    findings: data.findings.map((f: Record<string, unknown>) => ({
      severity: f.severity,
      category: f.category,
      filePath: f.file_path,         // snake_case → camelCase
      line: f.line,
      description: f.description,
      explanation: f.explanation,
      suggestedFix: f.suggested_fix, // snake_case → camelCase
    })),
    summary: data.summary,
    analyzedFiles: data.analyzed_files,
    analyzedLines: data.analyzed_lines,
  }
}

export class StaticAnalysisError extends Error {
  constructor(public readonly code: string) {
    super(code)
  }
}
