import type { ParticipantProfile } from '../types';

export interface SelfRevealMatch {
  kind: 'name' | 'email' | 'phone';
  matchedText: string;
  label: string;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Inspects an outbound message written by a Secret Santa to their Recipient
 * to catch accidental self-reveal of their own name, @accenture.com email, or phone.
 */
export function detectAccidentalSelfReveal(
  draft: string,
  profile: ParticipantProfile,
): SelfRevealMatch[] {
  const trimmed = draft.trim();
  if (!trimmed) return [];

  const matches: SelfRevealMatch[] = [];
  const lowerDraft = trimmed.toLowerCase();

  // 1. Check full email or local-part email handle
  const emailLower = profile.email.trim().toLowerCase();
  if (emailLower && lowerDraft.includes(emailLower)) {
    matches.push({
      kind: 'email',
      matchedText: profile.email,
      label: 'your email address',
    });
  } else {
    const localPart = emailLower.split('@')[0] || '';
    if (localPart.length >= 5 && lowerDraft.includes(localPart)) {
      matches.push({
        kind: 'email',
        matchedText: localPart,
        label: 'your email handle',
      });
    }
  }

  // 2. Check full name and significant name parts (>= 3 chars, whole-word)
  const fullName = profile.fullName.trim();
  if (fullName.length >= 3 && new RegExp(`\\b${escapeRegex(fullName)}\\b`, 'i').test(trimmed)) {
    matches.push({
      kind: 'name',
      matchedText: fullName,
      label: 'your full name',
    });
  } else {
    const tokens = fullName
      .split(/[\s.-]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3);
    for (const token of tokens) {
      if (new RegExp(`\\b${escapeRegex(token)}\\b`, 'i').test(trimmed)) {
        matches.push({
          kind: 'name',
          matchedText: token,
          label: `your name ("${token}")`,
        });
        break;
      }
    }
  }

  // 3. Check phone number digits (last 10 or full digits)
  const ownDigits = profile.phone.replace(/\D/g, '');
  if (ownDigits.length >= 7) {
    const draftDigitRuns = trimmed.match(/\d[\d\s\-().]{6,}\d/g) || [];
    const lastTen = ownDigits.slice(-10);
    for (const run of draftDigitRuns) {
      const normalizedRun = run.replace(/\D/g, '');
      if (
        normalizedRun.length >= 7 &&
        (normalizedRun.includes(lastTen) ||
          ownDigits.includes(normalizedRun) ||
          (ownDigits.length >= 8 && normalizedRun.includes(ownDigits.slice(-8))))
      ) {
        matches.push({
          kind: 'phone',
          matchedText: run.trim(),
          label: 'your phone number',
        });
        break;
      }
    }
  }

  return matches;
}
