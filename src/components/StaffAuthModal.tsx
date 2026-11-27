import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, KeyRound, Shield, Users } from 'lucide-react';
import { api } from '../lib/api';

interface StaffAuthModalProps {
  onBack: () => void;
  onAdminAuthenticated: (token: string) => void;
  onOrganiserAuthenticated: (token: string) => void;
}

export function StaffAuthModal({
  onBack,
  onAdminAuthenticated,
  onOrganiserAuthenticated,
}: StaffAuthModalProps) {
  const [roleTab, setRoleTab] = useState<'admin' | 'organiser'>('admin');
  const [adminNeedsSetup, setAdminNeedsSetup] = useState(false);
  const [adminEnvOverride, setAdminEnvOverride] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(true);

  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');

  const [orgEmail, setOrgEmail] = useState('');
  const [orgPassword, setOrgPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getAdminStatus()
      .then((res) => {
        if (!active) return;
        setAdminNeedsSetup(res.needsSetup);
        setAdminEnvOverride(res.envOverride);
      })
      .catch(() => {
        if (active) setError('Unable to check Admin status.');
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleAdminSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (adminNeedsSetup) {
      if (adminPassword.trim().length < 8) {
        setError('Choose an Admin password of at least 8 characters.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setError('Admin passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        const res = await api.claimAdminPassword(adminPassword.trim());
        onAdminAuthenticated(res.token);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await api.loginAdmin(adminPassword);
      onAdminAuthenticated(res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleOrganiserSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = orgEmail.trim().toLowerCase();
    if (!trimmed.endsWith('@accenture.com')) {
      setError('Organiser accounts use an @accenture.com email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.loginOrganiser(trimmed, orgPassword);
      onOrganiserAuthenticated(res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="max-w-lg mx-auto px-4 sm:px-6 py-10 lg:py-16">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#5E6862] hover:text-[#1D2420] mb-5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Participant Access</span>
      </button>

      <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 sm:p-8 space-y-6">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#5E6862]">Role-Based Staff Access</p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#1D2420]">
            Event Staff Portal
          </h1>
          <p className="text-sm text-[#5E6862]">
            Sign in as Admin for full configuration or as Organiser for view-only participant support.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3EDE3] rounded-lg">
          <button
            type="button"
            onClick={() => {
              setRoleTab('admin');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              roleTab === 'admin'
                ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
                : 'text-[#5E6862] hover:text-[#1D2420]'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span>Admin</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRoleTab('organiser');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              roleTab === 'organiser'
                ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
                : 'text-[#5E6862] hover:text-[#1D2420]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Organiser</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="px-4 py-3 rounded-lg border border-[#E6B8B8] bg-[#FBF1F1] text-sm text-[#832222]"
          >
            {error}
          </div>
        )}

        {roleTab === 'admin' ? (
          checkingStatus ? (
            <p className="text-sm text-[#5E6862] py-4">Checking Admin configuration...</p>
          ) : (
            <form onSubmit={handleAdminSubmit} className="space-y-4">
              {adminNeedsSetup ? (
                <div className="p-3.5 rounded-lg border border-[#D8C7A4] bg-[#FDF9F0] text-xs text-[#5E4A1E] leading-relaxed">
                  <strong>First-Run Admin Setup:</strong> No Admin password has been claimed yet.
                  Set your organizer password below to lock Admin access (you can also override this
                  anytime via the <span className="font-mono">ADMIN_PASSCODE</span> environment
                  variable).
                </div>
              ) : (
                <p className="text-xs text-[#5E6862]">
                  {adminEnvOverride
                    ? 'Admin access is configured via server environment secret.'
                    : 'Enter your Admin password to manage invite codes, schedules, pairings, and organisers.'}
                </p>
              )}

              <div>
                <label htmlFor="admin-pass" className="block text-sm font-medium text-[#1D2420] mb-1.5">
                  {adminNeedsSetup ? 'Create Admin Password (min 8 chars)' : 'Admin Password'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#5E6862] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-pass"
                    type="password"
                    required
                    minLength={adminNeedsSetup ? 8 : 1}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder={adminNeedsSetup ? 'Choose a strong password' : 'Enter Admin password'}
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>
              </div>

              {adminNeedsSetup && (
                <div>
                  <label
                    htmlFor="admin-pass-confirm"
                    className="block text-sm font-medium text-[#1D2420] mb-1.5"
                  >
                    Confirm Admin Password
                  </label>
                  <input
                    id="admin-pass-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={adminConfirmPassword}
                    onChange={(e) => setAdminConfirmPassword(e.target.value)}
                    placeholder="Re-enter Admin password"
                    className="w-full px-4 py-2.5 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full px-5 py-2.5 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading
                  ? 'Verifying...'
                  : adminNeedsSetup
                    ? 'Claim & Open Admin Console'
                    : 'Sign In as Admin'}
              </button>
            </form>
          )
        ) : (
          <form onSubmit={handleOrganiserSubmit} className="space-y-4">
            <p className="text-xs text-[#5E6862] leading-relaxed">
              Organisers get a view-only participant support dashboard with Secret Santa pairings
              strictly hidden so you can register separately and play without spoilers.
            </p>

            <div>
              <label htmlFor="org-email" className="block text-sm font-medium text-[#1D2420] mb-1.5">
                Organiser Email (@accenture.com)
              </label>
              <input
                id="org-email"
                type="email"
                required
                value={orgEmail}
                onChange={(e) => setOrgEmail(e.target.value)}
                placeholder="organiser.name@accenture.com"
                className="w-full px-4 py-2.5 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
              />
            </div>

            <div>
              <label htmlFor="org-pass" className="block text-sm font-medium text-[#1D2420] mb-1.5">
                Organiser Password
              </label>
              <input
                id="org-pass"
                type="password"
                required
                value={orgPassword}
                onChange={(e) => setOrgPassword(e.target.value)}
                placeholder="Password assigned by Admin"
                className="w-full px-4 py-2.5 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full px-5 py-2.5 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Signing In...' : 'Sign In as Organiser'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
