import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import type { ParticipantWorkspaceData, PublicEventState } from '../types';
import { CountdownBar } from './CountdownBar';
import { EditorialImage } from './EditorialImage';

const STATIONERY_BANNER = '/src/assets/images/winter_stationery_banner_1795755263971.jpg';
const WAX_SEAL_IMAGE = '/src/assets/images/wax_seal_emblem_1795755263278.jpg';

type FlowStep = 'email' | 'login-pin' | 'verify-code' | 'complete-profile' | 'closed';

interface AccessGateProps {
  event: PublicEventState;
  initialInviteCode: string;
  onAuthenticated: (token: string, workspace: ParticipantWorkspaceData) => void;
  onOpenStaffPortal: () => void;
  onRefreshEvent: () => void;
}

export function AccessGate({
  event,
  initialInviteCode,
  onAuthenticated,
  onOpenStaffPortal,
  onRefreshEvent,
}: AccessGateProps) {
  const [step, setStep] = useState<FlowStep>('email');
  const [email, setEmail] = useState('');

  // Masked secure inputs
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [showInviteCode, setShowInviteCode] = useState(false);
  const [verificationToken, setVerificationToken] = useState('');

  const [loginPin, setLoginPin] = useState('');
  const [showLoginPin, setShowLoginPin] = useState(false);

  // Registration Step 3 fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [wishes, setWishes] = useState('');
  const [preferences, setPreferences] = useState('');
  const [interests, setInterests] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resetToEmail() {
    setStep('email');
    setLoginPin('');
    setVerificationToken('');
    setPin('');
    setConfirmPin('');
    setError(null);
  }

  async function handleEmailContinue(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed.endsWith('@accenture.com')) {
      setError('Only @accenture.com email addresses are permitted for this exchange.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.checkEmail(trimmed);
      setEmail(res.normalizedEmail);
      if (res.exists) {
        setStep('login-pin');
      } else if (!res.registrationOpen) {
        setStep('closed');
      } else {
        setStep('verify-code');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePinLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!loginPin.trim()) {
      setError('Enter your Secret PIN to continue.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.loginParticipant(email, loginPin.trim());
      onAuthenticated(res.token, res.workspace);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyCode(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!inviteCode.trim()) {
      setError('Enter the unique one-time ACC invite code from your invitation.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.verifyInvite(email, inviteCode.trim());
      setEmail(res.normalizedEmail);
      setVerificationToken(res.verificationToken);
      setStep('complete-profile');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleCompleteRegistration(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (pin.trim().length < 6) {
      setError('Choose a Secret PIN of at least 6 characters.');
      return;
    }
    if (pin.trim() !== confirmPin.trim()) {
      setError('Your Secret PIN and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.registerParticipant({
        email,
        verificationToken,
        fullName,
        phone,
        address,
        wishes,
        preferences,
        interests,
        pin: pin.trim(),
      });
      onAuthenticated(res.token, res.workspace);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 lg:py-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Editorial Column */}
        <section className="lg:col-span-5 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="relative overflow-hidden rounded-lg border border-[#E5DDD0] bg-[#F3EDE3] aspect-[16/9]">
              <EditorialImage
                src={STATIONERY_BANNER}
                alt="Warm winter cotton envelopes, pine branch, and crimson wax seal on stone table"
                className="w-full h-full object-cover"
                fallbackLabel="Hearth & Pine Stationery"
              />
            </div>

            <div className="space-y-3">
              <p className="text-xs font-medium text-[#5E6862]">
                Private Team Exchange · {event.giftBudget} · {event.participantCount} Registered
              </p>
              <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D2420] leading-[1.15]">
                {event.eventTitle}
              </h1>
              <p className="text-[15px] text-[#5E6862] leading-relaxed">
                Enter your <span className="font-mono text-[#1D2420] text-[13px]">@accenture.com</span> email to get started. Returning colleagues sign in with their Secret PIN; new participants verify their unique one-time code once.
              </p>
            </div>

            <CountdownBar event={event} onMilestoneReached={onRefreshEvent} />
          </div>

          <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-5 space-y-3">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#164233] shrink-0 mt-0.5" />
              <div className="text-sm text-[#5E6862] space-y-1">
                <p className="font-semibold text-[#1D2420]">Hardened Privacy &amp; Access Security</p>
                <p>
                  No corporate SSO or external cloud storage is used. All PINs and one-time codes are masked, rate-limited against brute force, verified in constant time, and kept strictly off URL history.
                </p>
              </div>
            </div>
            <div className="pt-2 border-t border-[#EFE9DF] flex items-center justify-between text-xs text-[#5E6862]">
              <span>Managing or supporting this event?</span>
              <button
                type="button"
                onClick={onOpenStaffPortal}
                className="font-medium text-[#164233] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Admin / Organiser Portal
              </button>
            </div>
          </div>
        </section>

        {/* Right Unified Single-Flow Access Card */}
        <section className="lg:col-span-7 border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 sm:p-8 flex flex-col justify-between">
          <div>
            {/* Header Strip */}
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-[#EFE9DF]">
              <div>
                <p className="text-xs font-medium text-[#5E6862]">
                  {step === 'email' && 'Single Access Flow · Sign In or Register'}
                  {step === 'login-pin' && 'Returning Participant · Enter Secret PIN'}
                  {step === 'verify-code' && 'New Participant · Step 1 of 2'}
                  {step === 'complete-profile' && 'New Participant · Step 2 of 2'}
                  {step === 'closed' && 'Registration Closed'}
                </p>
                <h2 className="font-editorial text-2xl font-semibold text-[#1D2420] mt-0.5">
                  {step === 'email' && 'Enter Your @accenture.com Email'}
                  {step === 'login-pin' && 'Welcome Back'}
                  {step === 'verify-code' && 'Verify Your Unique One-Time Code'}
                  {step === 'complete-profile' && 'Complete Your Profile & Secret PIN'}
                  {step === 'closed' && 'New Registrations Are Closed'}
                </h2>
              </div>

              <div className="hidden sm:block w-11 h-11 rounded-full overflow-hidden border border-[#E5DDD0] shrink-0">
                <EditorialImage
                  src={WAX_SEAL_IMAGE}
                  alt="Crimson pine wax seal"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-5 px-4 py-3 rounded-lg border border-[#E6B8B8] bg-[#FBF1F1] text-sm text-[#832222]"
              >
                {error}
              </div>
            )}

            {/* STEP 1: UNIFIED EMAIL ENTRY */}
            {step === 'email' && (
              <form onSubmit={handleEmailContinue} className="mt-6 space-y-5">
                {initialInviteCode && (
                  <div className="px-4 py-3 rounded-lg border border-[#D4E2DC] bg-[#ECF3F0] text-xs text-[#164233] flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>
                      Personal invite code securely loaded from your link and removed from the URL bar. Enter your @accenture.com email below to verify.
                    </span>
                  </div>
                )}

                <div>
                  <label htmlFor="unified-email" className="block text-sm font-medium text-[#1D2420] mb-1.5">
                    Work Email (@accenture.com only)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#5E6862] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="unified-email"
                      type="email"
                      required
                      autoFocus
                      autoComplete="email"
                      spellCheck={false}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="first.last@accenture.com"
                      className="w-full pl-10 pr-4 py-3 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm text-[#1D2420] placeholder:text-[#8E9690] focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                    />
                  </div>
                  <p className="text-xs text-[#5E6862] mt-2 leading-relaxed">
                    We automatically detect whether you already have an account. Registered colleagues will be asked for their Secret PIN; new participants will verify their unique <span className="font-mono text-[#1D2420]">ACC</span> code.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <span>{loading ? 'Checking Email...' : 'Continue'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {/* BRANCH A: RETURNING PARTICIPANT -> SECRET PIN */}
            {step === 'login-pin' && (
              <form onSubmit={handlePinLogin} className="mt-6 space-y-5">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE9DF]">
                  <span className="font-mono text-xs text-[#1D2420] truncate">{email}</span>
                  <button
                    type="button"
                    onClick={resetToEmail}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#164233] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Change email
                  </button>
                </div>

                <div>
                  <label htmlFor="secret-login-pin" className="block text-sm font-medium text-[#1D2420] mb-1.5">
                    Personal Secret PIN
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#5E6862] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="secret-login-pin"
                      type={showLoginPin ? 'text' : 'password'}
                      required
                      autoFocus
                      autoComplete="current-password"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="off"
                      value={loginPin}
                      onChange={(e) => setLoginPin(e.target.value)}
                      placeholder="Enter your Secret PIN"
                      className="w-full pl-10 pr-11 py-3 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm text-[#1D2420] placeholder:text-[#8E9690] focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPin((v) => !v)}
                      aria-label={showLoginPin ? 'Hide Secret PIN' : 'Show Secret PIN'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#5E6862] hover:text-[#1D2420] cursor-pointer"
                    >
                      {showLoginPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-[#5E6862] mt-1.5">
                    Forgot your PIN? Ask the event Admin to set a temporary PIN for your account.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <span>{loading ? 'Signing In...' : 'Sign In to Workspace'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {/* BRANCH B: NEW PARTICIPANT -> SECURE ONE-TIME ACC CODE */}
            {step === 'verify-code' && (
              <form onSubmit={handleVerifyCode} className="mt-6 space-y-5">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-[#FAF7F2] border border-[#EFE9DF]">
                  <span className="font-mono text-xs text-[#1D2420] truncate">{email}</span>
                  <button
                    type="button"
                    onClick={resetToEmail}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#164233] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Change email
                  </button>
                </div>

                <div>
                  <label htmlFor="secure-invite-code" className="block text-sm font-medium text-[#1D2420] mb-1.5">
                    Unique One-Time Invite Code
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#5E6862] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="secure-invite-code"
                      type={showInviteCode ? 'text' : 'password'}
                      required
                      autoFocus
                      autoComplete="off"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="off"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="ACC-XXXX-XXXX-XXXX"
                      className="w-full pl-10 pr-11 py-3 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] font-mono text-sm tracking-wide text-[#1D2420] placeholder:text-[#8E9690] focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowInviteCode((v) => !v)}
                      aria-label={showInviteCode ? 'Hide invite code' : 'Show invite code'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#5E6862] hover:text-[#1D2420] cursor-pointer"
                    >
                      {showInviteCode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-xs text-[#5E6862] mt-1.5 leading-relaxed">
                    {initialInviteCode
                      ? 'Your one-time code was pre-filled securely from your invite link. Click Verify to continue.'
                      : 'Enter the unique ACC code sent to your inbox. It is cryptographically bound to this email and works once.'}
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <span>{loading ? 'Verifying Code...' : 'Verify Code & Continue'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {/* BRANCH C: REGISTRATION CUTOFF PASSED FOR UNREGISTERED EMAIL */}
            {step === 'closed' && (
              <div className="py-10 text-center space-y-4">
                <Lock className="w-8 h-8 text-[#9F2B2B] mx-auto stroke-[1.5]" />
                <p className="text-sm text-[#5E6862] max-w-md mx-auto leading-relaxed">
                  No existing account was found for <span className="font-mono text-xs text-[#1D2420]">{email}</span>, and the registration cutoff has passed. If you registered under a different spelling or need assistance, contact your event organizer.
                </p>
                <button
                  type="button"
                  onClick={resetToEmail}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm font-medium text-[#1D2420] hover:bg-[#F3EDE3] cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Try Another Email
                </button>
              </div>
            )}

            {/* STEP 3: COMPLETE PROFILE & SET STRONG SECRET PIN */}
            {step === 'complete-profile' && (
              <form onSubmit={handleCompleteRegistration} className="mt-5 space-y-4">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-[#ECF3F0] border border-[#D4E2DC]">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#164233] truncate">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    Verified {email}
                  </span>
                  <button
                    type="button"
                    onClick={resetToEmail}
                    className="text-xs font-medium text-[#164233] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Start Over
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="p-name" className="block text-xs font-medium text-[#1D2420] mb-1">
                      Full Name *
                    </label>
                    <input
                      id="p-name"
                      type="text"
                      required
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g., Ananya Sharma"
                      className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                    />
                  </div>

                  <div>
                    <label htmlFor="p-phone" className="block text-xs font-medium text-[#1D2420] mb-1">
                      Phone Number (for gift delivery) *
                    </label>
                    <input
                      id="p-phone"
                      type="tel"
                      required
                      maxLength={32}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="p-address" className="block text-xs font-medium text-[#1D2420] mb-1">
                    Delivery Address / Office Desk Details *
                  </label>
                  <textarea
                    id="p-address"
                    rows={2}
                    required
                    maxLength={500}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Full shipping address with pincode, or office building and desk location"
                    className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>

                <div>
                  <label htmlFor="p-wishes" className="block text-xs font-medium text-[#1D2420] mb-1">
                    Gift Wishes / Wishlist Ideas *
                  </label>
                  <textarea
                    id="p-wishes"
                    rows={2}
                    required
                    maxLength={1000}
                    value={wishes}
                    onChange={(e) => setWishes(e.target.value)}
                    placeholder="2–4 thoughtful gift ideas within the team budget"
                    className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="p-pref" className="block text-xs font-medium text-[#1D2420] mb-1">
                      Preferences, Sizes &amp; Dislikes *
                    </label>
                    <textarea
                      id="p-pref"
                      rows={2}
                      required
                      maxLength={1000}
                      value={preferences}
                      onChange={(e) => setPreferences(e.target.value)}
                      placeholder="Favorite colors, shirt size, dietary notes, or allergies"
                      className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                    />
                  </div>

                  <div>
                    <label htmlFor="p-interests" className="block text-xs font-medium text-[#1D2420] mb-1">
                      Interests &amp; Hobbies *
                    </label>
                    <textarea
                      id="p-interests"
                      rows={2}
                      required
                      maxLength={1000}
                      value={interests}
                      onChange={(e) => setInterests(e.target.value)}
                      placeholder="Coffee, books, board games, desk gadgets, plants..."
                      className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[#EFE9DF] grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="p-pin" className="block text-xs font-medium text-[#1D2420] mb-1">
                      Create Secret PIN (min 6 chars) *
                    </label>
                    <div className="relative">
                      <input
                        id="p-pin"
                        type={showRegPin ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={32}
                        autoComplete="new-password"
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="off"
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        placeholder="Non-sequential 6+ char PIN"
                        className="w-full pl-3.5 pr-10 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPin((v) => !v)}
                        aria-label={showRegPin ? 'Hide Secret PIN' : 'Show Secret PIN'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#5E6862] hover:text-[#1D2420] cursor-pointer"
                      >
                        {showRegPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="p-pin-confirm" className="block text-xs font-medium text-[#1D2420] mb-1">
                      Confirm Secret PIN *
                    </label>
                    <input
                      id="p-pin-confirm"
                      type={showRegPin ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={32}
                      autoComplete="new-password"
                      spellCheck={false}
                      autoCorrect="off"
                      autoCapitalize="off"
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value)}
                      placeholder="Re-enter your PIN"
                      className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                    />
                  </div>
                </div>
                <p className="text-xs text-[#5E6862]">
                  Avoid predictable patterns like <span className="font-mono">123456</span> or <span className="font-mono">000000</span>. Next time, just enter your @accenture.com email and this PIN to sign in.
                </p>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {loading ? 'Creating Your Account...' : 'Complete Registration'}
                </button>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
