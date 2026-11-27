export type GiftStatus = 'not_started' | 'chosen' | 'ordered' | 'shipped' | 'delivered';

export type UserRole = 'participant' | 'organiser' | 'admin';

export interface PublicEventState {
  eventTitle: string;
  giftBudget: string;
  allowedDomain: string;
  registrationCutoffAt: number;
  matchRevealAt: number;
  santaRevealAt: number;
  isMatched: boolean;
  registrationOpen: boolean;
  matchRevealed: boolean;
  santaRevealed: boolean;
  participantCount: number;
  serverNow: number;
  adminNeedsSetup: boolean;
}

export interface ParticipantProfile {
  email: string;
  fullName: string;
  phone: string;
  address: string;
  wishes: string;
  preferences: string;
  interests: string;
  giftStatus: GiftStatus;
  createdAt: number;
  updatedAt: number;
}

export interface RecipientDossier {
  fullName: string;
  firstName: string;
  email: string;
  phone: string;
  address: string;
  wishes: string;
  preferences: string;
  interests: string;
}

export interface ParticipantWorkspaceData {
  event: PublicEventState;
  hasAssignment: boolean;
  chatUnlocked: boolean;
  profile: ParticipantProfile;
  recipient: RecipientDossier | null;
  santaReveal: { fullName: string } | null;
}

export type ChatChannel = 'my-santa' | 'my-recipient';

export interface MaskedChatMessage {
  id: string;
  channel: ChatChannel;
  senderRole: 'santa' | 'recipient';
  senderLabel: string;
  isMine: boolean;
  body: string;
  createdAt: number;
}

export interface OrganiserSupportRow {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  profileComplete: boolean;
  isAssigned: boolean;
  giftStatus: GiftStatus;
  createdAt: number;
  updatedAt: number;
}

export interface OrganiserOverviewData {
  organiser: {
    fullName: string;
    email: string;
  };
  event: PublicEventState;
  statusSummary: Record<GiftStatus, number>;
  participants: OrganiserSupportRow[];
}

export interface AdminParticipantRow {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  address: string;
  wishes: string;
  preferences: string;
  interests: string;
  giftStatus: GiftStatus;
  createdAt: number;
  updatedAt: number;
}

export interface AdminAssignmentRow {
  id: string;
  santaId: string;
  santaName: string;
  santaEmail: string;
  recipientId: string;
  recipientName: string;
  recipientEmail: string;
  createdAt: number;
}

export interface AdminOrganiserRow {
  id: string;
  fullName: string;
  email: string;
  createdAt: number;
}

export interface AdminInviteFormat {
  baseUrl: string;
  urlTemplate: string;
  codePattern: string;
  sampleEmail: string;
  sampleCode: string;
  sampleUrl: string;
  excelFormula: string;
}

export interface AdminOverviewData {
  event: PublicEventState;
  inviteFormat: AdminInviteFormat;
  participants: AdminParticipantRow[];
  assignments: AdminAssignmentRow[];
  organisers: AdminOrganiserRow[];
}

export interface GeneratedInviteRow {
  email: string;
  code: string;
  personalUrl: string;
  alreadyRegistered: boolean;
}

export interface GeneratedInviteBatch {
  rows: GeneratedInviteRow[];
  rejected: Array<{ raw: string; reason: string }>;
  csv: string;
}
