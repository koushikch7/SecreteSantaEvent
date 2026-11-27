import { useCallback, useEffect, useState } from 'react';
import { LogOut, Shield } from 'lucide-react';
import { AccessGate } from './components/AccessGate';
import { AdminDashboard } from './components/AdminDashboard';
import { CountdownBar } from './components/CountdownBar';
import { OrganiserDashboard } from './components/OrganiserDashboard';
import { ParticipantWorkspace } from './components/ParticipantWorkspace';
import { StaffAuthModal } from './components/StaffAuthModal';
import { api } from './lib/api';
import type {
  ParticipantWorkspaceData,
  PublicEventState,
  UserRole,
} from './types';

type ActiveView = 'gate' | 'participant' | 'staff-auth' | 'organiser' | 'admin';

export default function App() {
  const [publicEvent, setPublicEvent] = useState<PublicEventState | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Read ONLY ?code=ACC-... from URL into memory, then immediately scrub the URL bar
  const [initialInviteCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code')?.trim().toUpperCase() || '';
    const valid = /^ACC-[A-Z0-9-]{8,24}$/.test(code) ? code : '';
    if (params.has('code')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    return valid;
  });

  // Memory-only session state (never stored in localStorage / sessionStorage)
  const [view, setView] = useState<ActiveView>('gate');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [sessionRole, setSessionRole] = useState<UserRole | null>(null);
  const [workspace, setWorkspace] = useState<ParticipantWorkspaceData | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const refreshPublicEvent = useCallback(async () => {
    try {
      const data = await api.getPublicEvent();
      setPublicEvent(data);
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
    } finally {
      setLoadingEvent(false);
    }
  }, []);

  const refreshParticipantWorkspace = useCallback(async () => {
    if (!sessionToken || sessionRole !== 'participant') return;
    try {
      const next = await api.getWorkspace(sessionToken);
      setWorkspace(next);
      setPublicEvent(next.event);
    } catch {
      // Keep existing state on transient error
    }
  }, [sessionToken, sessionRole]);

  useEffect(() => {
    void refreshPublicEvent();
  }, [refreshPublicEvent]);

  async function handleSignOut() {
    const tokenToRevoke = sessionToken;
    setSessionToken(null);
    setSessionRole(null);
    setWorkspace(null);
    setView('gate');
    try {
      if (tokenToRevoke) {
        await api.logout(tokenToRevoke);
      }
    } catch {
      // Ignore logout network error
    }
    void refreshPublicEvent();
  }

  const activeEventForHeader = workspace?.event ?? publicEvent;

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1D2420] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-[#FFFFFF]/95 backdrop-blur-xs border-b border-[#E5DDD0]">
        <div className="max-w-[1440px] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line editorial wordmark */}
          <button
            type="button"
            onClick={() => {
              if (!sessionToken) setView('gate');
            }}
            className="font-editorial text-lg font-semibold tracking-tight text-[#164233] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Hearth &amp; Pine
          </button>

          {/* Zone 2: Live Milestone Countdown */}
          <div className="flex items-center justify-center min-w-0">
            {activeEventForHeader && (
              <CountdownBar
                event={activeEventForHeader}
                compact
                onMilestoneReached={() => {
                  if (sessionRole === 'participant') {
                    void refreshParticipantWorkspace();
                  } else {
                    void refreshPublicEvent();
                  }
                }}
              />
            )}
          </div>

          {/* Zone 3: Single contextual action */}
          <div className="flex items-center gap-3 shrink-0">
            {sessionToken ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-xs font-medium text-[#1D2420] hover:bg-[#F3EDE3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : view === 'staff-auth' ? (
              <button
                type="button"
                onClick={() => setView('gate')}
                className="px-3.5 py-1.5 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-xs font-medium text-[#1D2420] hover:bg-[#F3EDE3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Participant Login
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setView('staff-auth')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#164233] text-[#FFFFFF] text-xs font-medium hover:bg-[#103327] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Staff Portal</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1">
        {loadingEvent && !publicEvent ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 text-center">
            <p className="text-sm text-[#5E6862]">Loading Hearth &amp; Pine...</p>
          </div>
        ) : loadError && !publicEvent ? (
          <div className="max-w-md mx-auto px-4 py-16 text-center space-y-3">
            <p className="text-sm text-[#832222]">{loadError}</p>
            <button
              type="button"
              onClick={() => void refreshPublicEvent()}
              className="px-4 py-2 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : view === 'participant' && sessionToken && workspace ? (
          <ParticipantWorkspace
            token={sessionToken}
            workspace={workspace}
            onWorkspaceUpdated={(next) => {
              setWorkspace(next);
              setPublicEvent(next.event);
            }}
            onToast={showToast}
          />
        ) : view === 'organiser' && sessionToken ? (
          <OrganiserDashboard token={sessionToken} />
        ) : view === 'admin' && sessionToken ? (
          <AdminDashboard
            token={sessionToken}
            onToast={showToast}
            onEventUpdated={() => void refreshPublicEvent()}
          />
        ) : view === 'staff-auth' ? (
          <StaffAuthModal
            onBack={() => setView('gate')}
            onAdminAuthenticated={(token) => {
              setSessionToken(token);
              setSessionRole('admin');
              setView('admin');
              showToast('Signed in to Admin Console.');
            }}
            onOrganiserAuthenticated={(token) => {
              setSessionToken(token);
              setSessionRole('organiser');
              setView('organiser');
              showToast('Signed in to Organiser view-only portal.');
            }}
          />
        ) : publicEvent ? (
          <AccessGate
            event={publicEvent}
            initialInviteCode={initialInviteCode}
            onAuthenticated={(token, nextWorkspace) => {
              setSessionToken(token);
              setSessionRole('participant');
              setWorkspace(nextWorkspace);
              setPublicEvent(nextWorkspace.event);
              setView('participant');
              showToast(`Welcome, ${nextWorkspace.profile.fullName}.`);
            }}
            onOpenStaffPortal={() => setView('staff-auth')}
            onRefreshEvent={() => void refreshPublicEvent()}
          />
        ) : null}
      </div>

      {/* Subtle Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 max-w-sm px-4 py-3 rounded-lg border border-[#164233] bg-[#164233] text-[#FAF7F2] text-sm shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
