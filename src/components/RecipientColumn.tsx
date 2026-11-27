import { useState } from 'react';
import { Check, Copy, Gift, Lock, Mail, MapPin, Phone, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import type { GiftStatus, ParticipantWorkspaceData } from '../types';
import { formatShortDateTime } from './CountdownBar';
import { EditorialImage } from './EditorialImage';

const WAX_SEAL_IMAGE = '/src/assets/images/wax_seal_emblem_1795755263278.jpg';

const GIFT_STEPS: Array<{ value: GiftStatus; label: string }> = [
  { value: 'not_started', label: 'Planning' },
  { value: 'chosen', label: 'Gift Chosen' },
  { value: 'ordered', label: 'Ordered' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
];

interface RecipientColumnProps {
  token: string;
  workspace: ParticipantWorkspaceData;
  onGiftStatusUpdated: (status: GiftStatus) => void;
  onToast: (message: string) => void;
}

export function RecipientColumn({
  token,
  workspace,
  onGiftStatusUpdated,
  onToast,
}: RecipientColumnProps) {
  const { event, recipient, santaReveal, profile } = workspace;
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  async function copyValue(key: string, text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast(`Copied Recipient ${label}.`);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('Clipboard unavailable—select and copy manually.');
    }
  }

  async function handleGiftStatus(status: GiftStatus) {
    setUpdatingStatus(true);
    try {
      await api.updateGiftStatus(token, status);
      onGiftStatusUpdated(status);
      onToast('Gift preparation status updated.');
    } catch (err) {
      onToast((err as Error).message);
    } finally {
      setUpdatingStatus(false);
    }
  }

  return (
    <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg flex flex-col lg:h-full overflow-hidden">
      <header className="px-5 py-4 border-b border-[#EFE9DF] flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#5E6862]">
            Column 2 · Gifting Assignment · {event.giftBudget}
          </p>
          <h2 className="font-editorial text-xl font-semibold text-[#1D2420] truncate">
            My Assigned Recipient
          </h2>
        </div>
        <Gift className="w-5 h-5 text-[#9F2B2B] shrink-0 stroke-[1.6]" />
      </header>

      <div className="flex-1 overflow-y-auto p-5 flex flex-col justify-between gap-5">
        {/* Top Section: Assigned Recipient Dossier or Sealed Envelope */}
        {recipient ? (
          <div className="space-y-5">
            <div className="pb-4 border-b border-[#EFE9DF]">
              <p className="text-xs font-medium text-[#164233]">You are Secret Santa for</p>
              <h3 className="font-editorial text-2xl font-semibold text-[#1D2420] mt-1">
                {recipient.fullName}
              </h3>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[#5E6862] min-w-0">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono text-xs text-[#1D2420] truncate">
                      {recipient.email}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue('email', recipient.email, 'email')}
                    className="text-xs text-[#164233] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'email' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copy
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[#5E6862] min-w-0">
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-mono text-xs tabular-nums text-[#1D2420]">
                      {recipient.phone}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue('phone', recipient.phone, 'phone')}
                    className="text-xs text-[#164233] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'phone' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copy
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs font-semibold text-[#1D2420] inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#164233]" />
                    Delivery Address
                  </p>
                  <button
                    type="button"
                    onClick={() => copyValue('address', recipient.address, 'address')}
                    className="text-xs text-[#164233] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'address' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copy Address
                  </button>
                </div>
                <p className="text-sm text-[#1D2420] bg-[#FAF7F2] border border-[#EFE9DF] rounded-lg px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap">
                  {recipient.address}
                </p>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#1D2420] mb-1">Wishes &amp; Gift Ideas</p>
                <p className="text-sm text-[#1D2420] leading-relaxed whitespace-pre-wrap">
                  {recipient.wishes}
                </p>
              </div>

              <div className="pt-3 border-t border-[#EFE9DF]">
                <p className="text-xs font-semibold text-[#1D2420] mb-1">
                  Preferences, Sizes &amp; Allergies
                </p>
                <p className="text-sm text-[#5E6862] leading-relaxed whitespace-pre-wrap">
                  {recipient.preferences}
                </p>
              </div>

              <div className="pt-3 border-t border-[#EFE9DF]">
                <p className="text-xs font-semibold text-[#1D2420] mb-1">Interests &amp; Hobbies</p>
                <p className="text-sm text-[#5E6862] leading-relaxed whitespace-pre-wrap">
                  {recipient.interests}
                </p>
              </div>
            </div>

            {/* Personal Gift Checklist */}
            <div className="pt-4 border-t border-[#EFE9DF]">
              <p className="text-xs font-semibold text-[#1D2420] mb-2">
                My Gift Progress (for your own tracking)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {GIFT_STEPS.map((step) => {
                  const active = profile.giftStatus === step.value;
                  return (
                    <button
                      key={step.value}
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleGiftStatus(step.value)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#164233] text-[#FFFFFF] border-[#164233]'
                          : 'bg-[#FAF7F2] text-[#5E6862] border-[#E5DDD0] hover:text-[#1D2420]'
                      }`}
                    >
                      {step.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="py-6 text-center space-y-4">
            <div className="w-28 h-28 mx-auto rounded-full overflow-hidden border border-[#E5DDD0]">
              <EditorialImage
                src={WAX_SEAL_IMAGE}
                alt="Sealed envelope with crimson pine wax seal"
                className="w-full h-full object-cover"
                fallbackLabel="Sealed"
              />
            </div>
            <div className="space-y-1.5 max-w-xs mx-auto">
              <h3 className="font-editorial text-xl font-semibold text-[#1D2420]">
                {event.isMatched ? 'Recipient Envelope Sealed' : 'Awaiting Team Match'}
              </h3>
              <p className="text-sm text-[#5E6862] leading-relaxed">
                {event.isMatched
                  ? `Your assigned Recipient's name, wishlist, contact info, and delivery address unlock automatically on ${formatShortDateTime(event.matchRevealAt)}.`
                  : `Your organizer will run automatic matching after registration closes. Matches are scheduled to reveal on ${formatShortDateTime(event.matchRevealAt)}.`}
              </p>
            </div>
          </div>
        )}

        {/* Bottom Section: Your Own Secret Santa Reveal Card */}
        <div className="pt-4 border-t border-[#E5DDD0]">
          {santaReveal ? (
            <div className="rounded-lg border border-[#D8C7A4] bg-[#FDF9F0] p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#9A732E]">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>Final Santa Identity Revealed</span>
              </div>
              <p className="text-xs text-[#5E6862]">Your Secret Santa this year was:</p>
              <p className="font-editorial text-2xl font-semibold text-[#1D2420]">
                {santaReveal.fullName}
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-4 flex items-start gap-3">
              <Lock className="w-4 h-4 text-[#9F2B2B] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-[#1D2420]">
                  Your Secret Santa Remains Anonymous
                </p>
                <p className="text-xs text-[#5E6862] leading-relaxed">
                  Their identity is locked on the server and will reveal on{' '}
                  <span className="font-medium text-[#1D2420]">
                    {formatShortDateTime(event.santaRevealAt)}
                  </span>
                  . You can still message them anonymously in Column 3 once matches open.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
