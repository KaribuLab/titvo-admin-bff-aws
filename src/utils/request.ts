/**
 * Normalizes the HTTP method and path of an incoming API Gateway HTTP API
 * event regardless of its payload format version.
 *
 * The integration is created by `terraform-aws-api-gateway//function-route`,
 * which does not set `payload_format_version`, so API Gateway delivers
 * payload format 1.0 (`httpMethod`/`path`). The local dev server
 * (local-server.ts) builds 2.0 events (`requestContext.http.method`/
 * `rawPath`). Both shapes are accepted here so the handler never depends on
 * which one it receives.
 *
 * A named stage (e.g. `v1`) is prepended to the path by API Gateway; it is
 * stripped so route matching always sees `/api/admin/...`.
 */
export interface RequestTarget {
  method: string
  path: string
}

interface HttpApiEventLike {
  httpMethod?: string
  path?: string
  rawPath?: string
  requestContext?: {
    stage?: string
    httpMethod?: string
    http?: { method?: string }
  }
}

const DEFAULT_STAGE = '$default'

function stripStagePrefix (path: string, stage: string | undefined): string {
  if (stage === undefined || stage.length === 0 || stage === DEFAULT_STAGE) {
    return path
  }
  const prefix = `/${stage}`
  if (path === prefix) {
    return '/'
  }
  if (path.startsWith(`${prefix}/`)) {
    return path.slice(prefix.length)
  }
  return path
}

export function resolveRequestTarget (event: unknown): RequestTarget | undefined {
  if (event === null || typeof event !== 'object') {
    return undefined
  }
  const candidate = event as HttpApiEventLike
  const method = candidate.requestContext?.http?.method ?? candidate.httpMethod ?? candidate.requestContext?.httpMethod
  const path = candidate.rawPath ?? candidate.path

  if (typeof method !== 'string' || typeof path !== 'string') {
    return undefined
  }

  return { method, path: stripStagePrefix(path, candidate.requestContext?.stage) }
}
