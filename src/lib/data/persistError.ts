export class PersistStageError extends Error {
  stage: string;

  constructor(stage: string, message: string) {
    super(message);
    this.name = 'PersistStageError';
    this.stage = stage;
  }
}

export function redactSensitiveText(text: string): string {
  return text
    .replace(/eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g, '[redacted-token]')
    .replace(/(authorization|api[_-]?key|apikey|service_role|refresh_token|access_token|password|secret)(["']?\s*[:=]\s*["']?)([^,\s"'{}]+)/gi, '$1$2[redacted]');
}

export function formatPersistError(error: unknown): { message: string; stage: string } {
  const stage = error instanceof PersistStageError ? error.stage : 'saveRemoteSnapshot';
  const raw = error instanceof Error ? error.message : String(error);
  return {
    stage,
    message: redactSensitiveText(raw || '알 수 없는 오류'),
  };
}

export function restoreFailureMessage(result: {
  stage: string;
  error: string;
  recovered: boolean;
  recoverError?: string;
}): string {
  const detail = `복원에 실패해 기존 데이터를 유지합니다. (단계: ${result.stage}) ${result.error}`;
  if (result.recovered) return detail;
  return `${detail} 중앙 DB 재저장에도 실패했습니다: ${result.recoverError || '알 수 없는 오류'}`;
}
