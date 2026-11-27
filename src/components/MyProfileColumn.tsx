import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Save } from 'lucide-react';
import { api } from '../lib/api';
import type { ParticipantProfile, ParticipantWorkspaceData } from '../types';

interface MyProfileColumnProps {
  token: string;
  profile: ParticipantProfile;
  onUpdated: (workspace: ParticipantWorkspaceData) => void;
  onToast: (message: string) => void;
}

export function MyProfileColumn({
  token,
  profile,
  onUpdated,
  onToast,
}: MyProfileColumnProps) {
  const [fullName, setFullName] = useState(profile.fullName);
  const [phone, setPhone] = useState(profile.phone);
  const [address, setAddress] = useState(profile.address);
  const [wishes, setWishes] = useState(profile.wishes);
  const [preferences, setPreferences] = useState(profile.preferences);
  const [interests, setInterests] = useState(profile.interests);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    setFullName(profile.fullName);
    setPhone(profile.phone);
    setAddress(profile.address);
    setWishes(profile.wishes);
    setPreferences(profile.preferences);
    setInterests(profile.interests);
  }, [profile]);

  const isDirty =
    fullName !== profile.fullName ||
    phone !== profile.phone ||
    address !== profile.address ||
    wishes !== profile.wishes ||
    preferences !== profile.preferences ||
    interests !== profile.interests;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await api.updateProfile(token, {
        fullName,
        phone,
        address,
        wishes,
        preferences,
        interests,
      });
      onUpdated(res.workspace);
      setSavedAt(Date.now());
      onToast('Your preferences were saved and synced for your Secret Santa.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg flex flex-col lg:h-full overflow-hidden">
      <header className="px-5 py-4 border-b border-[#EFE9DF] flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#5E6862]">Column 1 · Personal Profile</p>
          <h2 className="font-editorial text-xl font-semibold text-[#1D2420] truncate">
            My Preferences &amp; Delivery
          </h2>
        </div>
        {isDirty && (
          <span className="text-xs font-medium text-[#9A732E] whitespace-nowrap shrink-0">
            Unsaved edits
          </span>
        )}
      </header>

      <form
        onSubmit={handleSave}
        className="flex-1 overflow-y-auto p-5 space-y-4"
      >
        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-lg border border-[#E6B8B8] bg-[#FBF1F1] text-xs text-[#832222]"
          >
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#5E6862] mb-1">
            Verified Email (locked)
          </label>
          <div className="px-3.5 py-2 rounded-lg border border-[#EFE9DF] bg-[#FAF7F2] font-mono text-xs text-[#5E6862] truncate">
            {profile.email}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="my-name" className="block text-xs font-medium text-[#1D2420] mb-1">
              Full Name
            </label>
            <input
              id="my-name"
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
            />
          </div>

          <div>
            <label htmlFor="my-phone" className="block text-xs font-medium text-[#1D2420] mb-1">
              Phone Number
            </label>
            <input
              id="my-phone"
              type="tel"
              required
              maxLength={32}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="my-address" className="block text-xs font-medium text-[#1D2420] mb-1">
            Delivery Address / Desk Drop-Off
          </label>
          <textarea
            id="my-address"
            rows={2}
            required
            maxLength={500}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
          />
        </div>

        <div>
          <label htmlFor="my-wishes" className="block text-xs font-medium text-[#1D2420] mb-1">
            Wishes &amp; Wishlist Ideas
          </label>
          <textarea
            id="my-wishes"
            rows={3}
            required
            maxLength={1000}
            value={wishes}
            onChange={(e) => setWishes(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
          />
        </div>

        <div>
          <label htmlFor="my-preferences" className="block text-xs font-medium text-[#1D2420] mb-1">
            Preferences, Sizes &amp; Allergies
          </label>
          <textarea
            id="my-preferences"
            rows={2}
            required
            maxLength={1000}
            value={preferences}
            onChange={(e) => setPreferences(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
          />
        </div>

        <div>
          <label htmlFor="my-interests" className="block text-xs font-medium text-[#1D2420] mb-1">
            Interests &amp; Hobbies
          </label>
          <textarea
            id="my-interests"
            rows={2}
            required
            maxLength={1000}
            value={interests}
            onChange={(e) => setInterests(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
          />
        </div>

        <div className="pt-2 flex items-center justify-between gap-3">
          <p className="text-xs text-[#5E6862]">
            {savedAt && !isDirty ? (
              <span className="inline-flex items-center gap-1 text-[#164233] font-medium">
                <Check className="w-3.5 h-3.5" /> Up to date
              </span>
            ) : (
              'Shared only with your anonymous Santa.'
            )}
          </p>
          <button
            type="submit"
            disabled={saving || !isDirty}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
