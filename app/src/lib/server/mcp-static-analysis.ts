import type { StaticAnalysisEnrichedResult } from '@/types/static-analysis'

const RAG_SERVICE_URL = process.env.RAG_SERVICE_URL ?? 'http://localhost:8000'

type McpToolResult = Partial<StaticAnalysisEnrichedResult> & { error?: string }

export async function callMcpStaticAnalysis(params: {
  repoId: number
  target: 'repo' | 'file'
  filePath?: string
}): Promise<McpToolResult> {
  const res = await fetch(`${RAG_SERVICE_URL}/mcp/tools/run_static_analysis`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      repo_id: String(params.repoId),
      target: params.target,
      file_path: params.filePath ?? null,
    }),
  })

  if (!res.ok) throw new Error(`MCP call failed: ${res.status}`)

  const raw = await res.json()

  // Il tool MCP risponde con findings in snake_case → normalizza in camelCase
  if (raw.error) return { error: raw.error }

  return {
    findings: (raw.findings ?? []).map((f: Record<string, unknown>) => ({
      severity: f.severity,
      category: f.category,
      filePath: f.file_path,
      line: f.line,
      description: f.description,
      explanation: f.explanation,
      suggestedFix: f.suggested_fix,
    })),
    summary: raw.summary,
    analyzedFiles: raw.analyzed_files,
    analyzedLines: raw.analyzed_lines,
  }
}
