import type {
  AdminOverviewData,
  ChatChannel,
  GeneratedInviteBatch,
  GiftStatus,
  MaskedChatMessage,
  OrganiserOverviewData,
  ParticipantWorkspaceData,
  PublicEventState,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(
  url: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export const api = {
  getPublicEvent: () => requestJson<PublicEventState>('/api/event/public'),

  checkEmail: (email: string) =>
    requestJson<{
      normalizedEmail: string;
      exists: boolean;
      registrationOpen: boolean;
    }>('/api/auth/check-email', {
      method: 'POST',
      body: { email },
    }),

  verifyInvite: (email: string, inviteCode: string) =>
    requestJson<{
      verified: boolean;
      normalizedEmail: string;
      verificationToken: string;
    }>('/api/auth/verify-invite', {
      method: 'POST',
      body: { email, inviteCode },
    }),

  registerParticipant: (payload: {
    email: string;
    verificationToken: string;
    fullName: string;
    phone: string;
    address: string;
    wishes: string;
    preferences: string;
    interests: string;
    pin: string;
  }) =>
    requestJson<{
      token: string;
      role: 'participant';
      workspace: ParticipantWorkspaceData;
    }>('/api/auth/register', {
      method: 'POST',
      body: payload,
    }),

  loginParticipant: (email: string, pin: string) =>
    requestJson<{
      token: string;
      role: 'participant';
      workspace: ParticipantWorkspaceData;
    }>('/api/auth/login', {
      method: 'POST',
      body: { email, pin },
    }),

  logout: (token: string | null) =>
    requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      token,
    }),

  getWorkspace: (token: string) =>
    requestJson<ParticipantWorkspaceData>('/api/workspace', { token }),

  updateProfile: (
    token: string,
    payload: {
      fullName: string;
      phone: string;
      address: string;
      wishes: string;
      preferences: string;
      interests: string;
    },
  ) =>
    requestJson<{ saved: boolean; workspace: ParticipantWorkspaceData }>('/api/profile', {
      method: 'PUT',
      token,
      body: payload,
    }),

  updateGiftStatus: (token: string, giftStatus: GiftStatus) =>
    requestJson<{ saved: boolean; giftStatus: GiftStatus }>('/api/gift-status', {
      method: 'PUT',
      token,
      body: { giftStatus },
    }),

  getChatMessages: (token: string, channel: ChatChannel) =>
    requestJson<{ unlocked: boolean; messages: MaskedChatMessage[] }>(
      `/api/chat/${channel}`,
      { token },
    ),

  sendChatMessage: (token: string, channel: ChatChannel, body: string) =>
    requestJson<{ message: MaskedChatMessage }>(`/api/chat/${channel}`, {
      method: 'POST',
      token,
      body: { body },
    }),

  // Organiser (Strictly View-Only)
  loginOrganiser: (email: string, password: string) =>
    requestJson<{
      token: string;
      role: 'organiser';
      organiser: { fullName: string; email: string };
    }>('/api/organiser/login', {
      method: 'POST',
      body: { email, password },
    }),

  getOrganiserOverview: (token: string) =>
    requestJson<OrganiserOverviewData>('/api/organiser/overview', { token }),

  // Admin (Full Access)
  getAdminStatus: () =>
    requestJson<{ needsSetup: boolean; envOverride: boolean }>('/api/admin/status'),

  claimAdminPassword: (password: string) =>
    requestJson<{ token: string; role: 'admin' }>('/api/admin/claim', {
      method: 'POST',
      body: { password },
    }),

  loginAdmin: (password: string) =>
    requestJson<{ token: string; role: 'admin' }>('/api/admin/login', {
      method: 'POST',
      body: { password },
    }),

  getAdminOverview: (token: string) =>
    requestJson<AdminOverviewData>('/api/admin/overview', { token }),

  updateAdminSettings: (
    token: string,
    payload: {
      eventTitle: string;
      giftBudget: string;
      registrationCutoffAt: number;
      matchRevealAt: number;
      santaRevealAt: number;
    },
  ) =>
    requestJson<{ saved: boolean; event: PublicEventState }>('/api/admin/settings', {
      method: 'PUT',
      token,
      body: payload,
    }),

  generateInviteBatch: (token: string, emails: string[]) =>
    requestJson<GeneratedInviteBatch>('/api/admin/invites/generate', {
      method: 'POST',
      token,
      body: { emails },
    }),

  runAutoAssign: (token: string) =>
    requestJson<{ ok: boolean; matchedCount: number }>('/api/admin/match/auto', {
      method: 'POST',
      token,
    }),

  swapRecipients: (token: string, santaIdA: string, santaIdB: string) =>
    requestJson<{ ok: boolean }>('/api/admin/match/swap', {
      method: 'POST',
      token,
      body: { santaIdA, santaIdB },
    }),

  resetParticipantPin: (token: string, participantId: string, newPin: string) =>
    requestJson<{ ok: boolean }>(`/api/admin/participants/${participantId}/reset-pin`, {
      method: 'POST',
      token,
      body: { newPin },
    }),

  deleteParticipant: (token: string, participantId: string) =>
    requestJson<{ ok: boolean }>(`/api/admin/participants/${participantId}`, {
      method: 'DELETE',
      token,
    }),

  createOrganiser: (
    token: string,
    payload: { fullName: string; email: string; password: string },
  ) =>
    requestJson<{ id: string; fullName: string; email: string }>('/api/admin/organisers', {
      method: 'POST',
      token,
      body: payload,
    }),

  deleteOrganiser: (token: string, organiserId: string) =>
    requestJson<{ ok: boolean }>(`/api/admin/organisers/${organiserId}`, {
      method: 'DELETE',
      token,
    }),

  seedSampleParticipants: (token: string) =>
    requestJson<{
      ok: boolean;
      inserted: number;
      samplePin: string;
      sampleEmails: string[];
    }>('/api/admin/testing/seed', {
      method: 'POST',
      token,
    }),

  clearSampleParticipants: (token: string) =>
    requestJson<{ ok: boolean }>('/api/admin/testing/clear', {
      method: 'POST',
      token,
    }),

  downloadAdminCsv: async (token: string, includePairings: boolean): Promise<string> => {
    const res = await fetch(
      `/api/admin/export.csv?includePairings=${includePairings ? 'true' : 'false'}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) {
      throw new ApiError('Unable to export CSV.', res.status);
    }
    return res.text();
  },
};
