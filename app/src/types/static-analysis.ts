export type StaticAnalysisTarget = 'repo' | 'file'

export type StaticAnalysisFinding = {
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info'
  category: string           // es. "security", "performance", "style"
  filePath: string
  line: number
  description: string       
}

export type StaticAnalysisRequest = {
  repoId: number
  target: StaticAnalysisTarget
  filePath?: string          // obbligatorio se target === 'file'
}

export type StaticAnalysisRawResult = {
  findings: StaticAnalysisFinding[]
  analyzedFiles: number
  analyzedLines: number
}

export type EnrichedFinding = StaticAnalysisFinding & {
  explanation: string        
  suggestedFix: string      
}

export type StaticAnalysisEnrichedResult = {
  findings: EnrichedFinding[]
  summary: string
  analyzedFiles: number
  analyzedLines: number
}
