import type { User } from 'firebase/auth';

const configuredApiUrl = (import.meta.env.VITE_MASTER_API_URL || '/api').replace(/\/+$/, '');
const apiBase = configuredApiUrl.endsWith('/api') ? configuredApiUrl : `${configuredApiUrl}/api`;

export interface IntegrationCheck {
  name: string;
  configured: boolean;
  status: 'healthy' | 'error' | 'unreachable' | 'not_configured' | string;
  details?: Record<string, unknown> | null;
}

export interface ContentEntry {
  value: string;
  revision: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  actorUid: string;
  actorEmail?: string | null;
  target: string;
  result: string;
  timestamp: string;
}

export interface Overview {
  generatedAt: string;
  integrations: IntegrationCheck[];
  recentAudit: AuditEntry[];
}

async function request<T>(user: User, path: string, init: RequestInit = {}): Promise<T> {
  const token = await user.getIdToken();
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers
    }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.error === 'string' ? body.error : `API request failed (${response.status}).`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const masterApi = {
  getOverview: (user: User) => request<Overview>(user, '/v1/overview'),
  getContent: (user: User, site: string) => request<{ site: string; content: Record<string, ContentEntry> }>(user, `/v1/content/${site}`),
  saveContent: (user: User, site: string, key: string, value: string, revision: number) =>
    request<ContentEntry & { site: string; key: string }>(user, `/v1/content/${site}/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ value, revision })
    }),
  deleteContent: (user: User, site: string, key: string, revision: number) =>
    request<void>(user, `/v1/content/${site}/${encodeURIComponent(key)}`, {
      method: 'DELETE',
      body: JSON.stringify({ revision })
    }),
  getNetlifyDeployments: (user: User, site: string) =>
    request<{ deployments: Array<Record<string, unknown>> }>(user, `/v1/deployments/netlify/${site}`),
  deployNetlify: (user: User, site: string) =>
    request<{ deployment: Record<string, unknown> }>(user, `/v1/deployments/netlify/${site}`, {
      method: 'POST',
      body: JSON.stringify({ confirmation: `DEPLOY ${site.toUpperCase()}` })
    }),
  getRenderDeployments: (user: User) =>
    request<{ deployments: Array<Record<string, unknown>> }>(user, '/v1/deployments/render/bridge'),
  deployRender: (user: User) =>
    request<{ deployment: Record<string, unknown> }>(user, '/v1/deployments/render/bridge', {
      method: 'POST',
      body: JSON.stringify({ confirmation: 'DEPLOY BRIDGE' })
    }),
  getDiagnostics: (user: User) =>
    request<{ generatedAt: string; checks: IntegrationCheck[] }>(user, '/v1/diagnostics')
};
