import { describe, it, expect } from 'vitest'
import { resolveRequestTarget } from '../../src/utils/request'

describe('resolveRequestTarget', () => {
  it('reads method and path from a payload format 1.0 event', () => {
    const event = {
      version: '1.0',
      httpMethod: 'GET',
      path: '/api/admin/auth/me',
      requestContext: { stage: '$default', httpMethod: 'GET' }
    }
    expect(resolveRequestTarget(event)).toEqual({ method: 'GET', path: '/api/admin/auth/me' })
  })

  it('reads method and path from a payload format 2.0 event', () => {
    const event = {
      version: '2.0',
      rawPath: '/api/admin/auth/login',
      requestContext: { stage: '$default', http: { method: 'POST' } }
    }
    expect(resolveRequestTarget(event)).toEqual({ method: 'POST', path: '/api/admin/auth/login' })
  })

  it('strips a named stage prefix from a 1.0 path', () => {
    const event = {
      httpMethod: 'GET',
      path: '/v1/api/admin/auth/me',
      requestContext: { stage: 'v1' }
    }
    expect(resolveRequestTarget(event)).toEqual({ method: 'GET', path: '/api/admin/auth/me' })
  })

  it('strips a named stage prefix from a 2.0 rawPath', () => {
    const event = {
      rawPath: '/v1/api/admin/repos',
      requestContext: { stage: 'v1', http: { method: 'GET' } }
    }
    expect(resolveRequestTarget(event)).toEqual({ method: 'GET', path: '/api/admin/repos' })
  })

  it('keeps the path when the named stage is not part of it', () => {
    const event = {
      httpMethod: 'GET',
      path: '/api/admin/auth/me',
      requestContext: { stage: 'v1' }
    }
    expect(resolveRequestTarget(event)).toEqual({ method: 'GET', path: '/api/admin/auth/me' })
  })

  it('does not strip a segment that merely starts with the stage name', () => {
    const event = {
      httpMethod: 'GET',
      path: '/v1beta/api/admin/health',
      requestContext: { stage: 'v1' }
    }
    expect(resolveRequestTarget(event)).toEqual({ method: 'GET', path: '/v1beta/api/admin/health' })
  })

  it('falls back to requestContext.httpMethod on a 1.0 event', () => {
    const event = { path: '/api/admin/health', requestContext: { httpMethod: 'GET' } }
    expect(resolveRequestTarget(event)).toEqual({ method: 'GET', path: '/api/admin/health' })
  })

  it('returns undefined for events that are not HTTP requests', () => {
    expect(resolveRequestTarget(undefined)).toBeUndefined()
    expect(resolveRequestTarget({})).toBeUndefined()
    expect(resolveRequestTarget({ requestContext: {} })).toBeUndefined()
  })
})
