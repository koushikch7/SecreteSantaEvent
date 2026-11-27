import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import {
  ArrowLeftRight,
  Calendar,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  KeyRound,
  RefreshCw,
  Search,
  Shuffle,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  AdminOverviewData,
  GeneratedInviteBatch,
  GiftStatus,
} from '../types';
import { formatShortDateTime } from './CountdownBar';

type AdminTab = 'invites' | 'schedule' | 'pairings' | 'organisers';

const GIFT_STATUS_LABELS: Record<GiftStatus, string> = {
  not_started: 'Planning',
  chosen: 'Gift Chosen',
  ordered: 'Ordered',
  shipped: 'Shipped',
  delivered: 'Delivered',
};

function toDateTimeLocal(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function triggerCsvDownload(csvText: string, filename: string) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

interface AdminDashboardProps {
  token: string;
  onToast: (message: string) => void;
  onEventUpdated: () => void;
}

export function AdminDashboard({ token, onToast, onEventUpdated }: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('invites');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Schedule state
  const [eventTitle, setEventTitle] = useState('');
  const [giftBudget, setGiftBudget] = useState('');
  const [cutoffInput, setCutoffInput] = useState('');
  const [matchInput, setMatchInput] = useState('');
  const [revealInput, setRevealInput] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Invite generator state
  const [singleEmail, setSingleEmail] = useState('');
  const [singleResult, setSingleResult] = useState<{
    email: string;
    code: string;
    personalUrl: string;
    alreadyRegistered: boolean;
  } | null>(null);
  const [bulkInput, setBulkInput] = useState('');
  const [batchResult, setBatchResult] = useState<GeneratedInviteBatch | null>(null);
  const [generatingInvites, setGeneratingInvites] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Pairings & Participants state
  const [searchQuery, setSearchQuery] = useState('');
  const [matchingBusy, setMatchingBusy] = useState(false);
  const [swapSantaA, setSwapSantaA] = useState('');
  const [swapSantaB, setSwapSantaB] = useState('');
  const [swapping, setSwapping] = useState(false);
  const [resetPinTarget, setResetPinTarget] = useState<string | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');

  // Organisers state
  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgEmail, setNewOrgEmail] = useState('');
  const [newOrgPass, setNewOrgPass] = useState('');
  const [creatingOrg, setCreatingOrg] = useState(false);

  // QA testing helpers
  const [seeding, setSeeding] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [lastSeedInfo, setLastSeedInfo] = useState<{
    pin: string;
    emails: string[];
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminOverview(token);
      setData(res);
      setEventTitle(res.event.eventTitle);
      setGiftBudget(res.event.giftBudget);
      setCutoffInput(toDateTimeLocal(res.event.registrationCutoffAt));
      setMatchInput(toDateTimeLocal(res.event.matchRevealAt));
      setRevealInput(toDateTimeLocal(res.event.santaRevealAt));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function copyText(id: string, value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      onToast(`Copied ${label}.`);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onToast('Clipboard unavailable—copy manually.');
    }
  }

  // ---- Invite Generation ----
  async function handleSingleGenerate(e: FormEvent) {
    e.preventDefault();
    setGeneratingInvites(true);
    setError(null);
    try {
      const res = await api.generateInviteBatch(token, [singleEmail.trim()]);
      if (res.rows.length === 0) {
        setError(res.rejected[0]?.reason || 'Enter a valid @accenture.com email.');
        setSingleResult(null);
      } else {
        setSingleResult(res.rows[0]);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGeneratingInvites(false);
    }
  }

  async function handleBulkGenerate(e: FormEvent) {
    e.preventDefault();
    const rawItems = bulkInput
      .split(/[\r\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawItems.length === 0) {
      setError('Paste at least one @accenture.com email address or upload a CSV file.');
      return;
    }
    setGeneratingInvites(true);
    setError(null);
    try {
      const res = await api.generateInviteBatch(token, rawItems);
      setBatchResult(res);
      onToast(
        `Generated ${res.rows.length} unique ACC invite code${res.rows.length === 1 ? '' : 's'}.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGeneratingInvites(false);
    }
  }

  function handleCsvFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const extracted = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
      setBulkInput(extracted.join('\n'));
      onToast(`Loaded ${extracted.length} email addresses from ${file.name}.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  // ---- Schedule & Testing ----
  async function handleSaveSchedule(e: FormEvent) {
    e.preventDefault();
    setSavingSchedule(true);
    setError(null);
    try {
      await api.updateAdminSettings(token, {
        eventTitle,
        giftBudget,
        registrationCutoffAt: new Date(cutoffInput).getTime(),
        matchRevealAt: new Date(matchInput).getTime(),
        santaRevealAt: new Date(revealInput).getTime(),
      });
      await loadOverview();
      onEventUpdated();
      onToast('Schedule and event settings saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingSchedule(false);
    }
  }

  async function applyQaPreset(phase: 'registration' | 'match_live' | 'final_reveal') {
    if (!data) return;
    const now = Date.now();
    const hour = 60 * 60 * 1000;
    const day = 24 * hour;

    let registrationCutoffAt = now + 7 * day;
    let matchRevealAt = now + 10 * day;
    let santaRevealAt = now + 24 * day;

    if (phase === 'match_live') {
      registrationCutoffAt = now - 2 * hour;
      matchRevealAt = now - 1 * hour;
      santaRevealAt = now + 7 * day;
    } else if (phase === 'final_reveal') {
      registrationCutoffAt = now - 3 * day;
      matchRevealAt = now - 2 * day;
      santaRevealAt = now - 1 * hour;
    }

    setSavingSchedule(true);
    try {
      await api.updateAdminSettings(token, {
        eventTitle: eventTitle || data.event.eventTitle,
        giftBudget: giftBudget || data.event.giftBudget,
        registrationCutoffAt,
        matchRevealAt,
        santaRevealAt,
      });
      await loadOverview();
      onEventUpdated();
      onToast('Applied QA testing milestone schedule.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingSchedule(false);
    }
  }

  async function handleSeedSamples() {
    setSeeding(true);
    setError(null);
    try {
      const res = await api.seedSampleParticipants(token);
      setLastSeedInfo({ pin: res.samplePin, emails: res.sampleEmails });
      await loadOverview();
      onEventUpdated();
      onToast(`Loaded ${res.inserted} sample @accenture.com test participants (PIN: ${res.samplePin}).`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSeeding(false);
    }
  }

  async function handleClearAllData() {
    setSeeding(true);
    setError(null);
    try {
      await api.clearSampleParticipants(token);
      setConfirmClear(false);
      setLastSeedInfo(null);
      await loadOverview();
      onEventUpdated();
      onToast('Cleared all participants, pairings, and chat messages.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSeeding(false);
    }
  }

  // ---- Auto-Assign, Manual Swap, PIN Reset & CSV Export ----
  async function handleAutoAssign() {
    setMatchingBusy(true);
    setError(null);
    try {
      const res = await api.runAutoAssign(token);
      await loadOverview();
      onEventUpdated();
      onToast(`Auto-assigned ${res.matchedCount} Secret Santas with zero self-matches.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setMatchingBusy(false);
    }
  }

  async function handleManualSwap(e: FormEvent) {
    e.preventDefault();
    if (!swapSantaA || !swapSantaB) return;
    setSwapping(true);
    setError(null);
    try {
      await api.swapRecipients(token, swapSantaA, swapSantaB);
      setSwapSantaA('');
      setSwapSantaB('');
      await loadOverview();
      onToast('Swapped Recipients cleanly between both Santas.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSwapping(false);
    }
  }

  async function handleResetPin(participantId: string) {
    if (resetPinValue.trim().length < 4) {
      setError('Temporary PIN must be at least 4 characters.');
      return;
    }
    try {
      await api.resetParticipantPin(token, participantId, resetPinValue.trim());
      setResetPinTarget(null);
      setResetPinValue('');
      onToast('Temporary PIN updated for participant.');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleDeleteParticipant(participantId: string) {
    try {
      await api.deleteParticipant(token, participantId);
      await loadOverview();
      onEventUpdated();
      onToast('Participant removed.');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleExportCsv(includePairings: boolean) {
    try {
      const csv = await api.downloadAdminCsv(token, includePairings);
      triggerCsvDownload(
        csv,
        `secret-santa-${includePairings ? 'with-pairings' : 'participants'}.csv`,
      );
      onToast('Exported participant CSV.');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // ---- Organisers ----
  async function handleCreateOrganiser(e: FormEvent) {
    e.preventDefault();
    setCreatingOrg(true);
    setError(null);
    try {
      await api.createOrganiser(token, {
        fullName: newOrgName,
        email: newOrgEmail,
        password: newOrgPass,
      });
      setNewOrgName('');
      setNewOrgEmail('');
      setNewOrgPass('');
      await loadOverview();
      onToast('Organiser account created (view-only support access).');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreatingOrg(false);
    }
  }

  async function handleDeleteOrganiser(id: string) {
    try {
      await api.deleteOrganiser(token, id);
      await loadOverview();
      onToast('Organiser account removed.');
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const filteredParticipants = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.participants;
    return data.participants.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q),
    );
  }, [data, searchQuery]);

  const filteredAssignments = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.assignments;
    return data.assignments.filter(
      (a) =>
        a.santaName.toLowerCase().includes(q) ||
        a.santaEmail.toLowerCase().includes(q) ||
        a.recipientName.toLowerCase().includes(q) ||
        a.recipientEmail.toLowerCase().includes(q),
    );
  }, [data, searchQuery]);

  const swapPreview = useMemo(() => {
    if (!data || !swapSantaA || !swapSantaB || swapSantaA === swapSantaB) return null;
    const rowA = data.assignments.find((a) => a.santaId === swapSantaA);
    const rowB = data.assignments.find((a) => a.santaId === swapSantaB);
    if (!rowA || !rowB) return null;
    const selfConflict = rowA.santaId === rowB.recipientId || rowB.santaId === rowA.recipientId;
    return { rowA, rowB, selfConflict };
  }, [data, swapSantaA, swapSantaB]);

  if (loading && !data) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <p className="text-sm text-[#5E6862]">Loading Admin Console...</p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="p-5 rounded-lg border border-[#E6B8B8] bg-[#FBF1F1] text-sm text-[#832222]">
          {error || 'Failed to load Admin Console.'}
        </div>
      </main>
    );
  }

  const emailTemplateText = `Hi Team,\n\nYou are invited to join ${data.event.eventTitle} (Budget: ${data.event.giftBudget}).\n\nOpen your personal invite link:\n${data.inviteFormat.urlTemplate}\n\nYour unique code: {{UNIQUE_CODE}}\n\nWhen prompted, enter your @accenture.com email to verify your code and create your personal PIN for future logins.`;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header + Stats */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5E6862]">
            Admin Console · Full Access · @accenture.com Enforced
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#1D2420] mt-1">
            {data.event.eventTitle}
          </h1>
          <p className="text-xs text-[#5E6862] mt-1 font-mono tabular-nums">
            {data.participants.length} Registered · {data.assignments.length} Pairings ·{' '}
            {data.organisers.length} Organisers ·{' '}
            {data.event.santaRevealed
              ? 'Final Reveal Live'
              : data.event.matchRevealed
                ? 'Matches Revealed'
                : data.event.registrationOpen
                  ? 'Registration Open'
                  : 'Registration Closed'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D9CFC0] bg-[#FFFFFF] text-sm font-medium text-[#1D2420] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#F3EDE3] rounded-lg border border-[#E5DDD0] overflow-x-auto">
        <button
          type="button"
          onClick={() => {
            setTab('invites');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'invites'
              ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
              : 'text-[#5E6862] hover:text-[#1D2420]'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>ACC Codes &amp; Excel Guide</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('schedule');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'schedule'
              ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
              : 'text-[#5E6862] hover:text-[#1D2420]'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>Schedule &amp; QA Testing</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('pairings');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'pairings'
              ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
              : 'text-[#5E6862] hover:text-[#1D2420]'
          }`}
        >
          <Shuffle className="w-4 h-4" />
          <span>Registrations &amp; Pairings ({data.participants.length})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('organisers');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'organisers'
              ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
              : 'text-[#5E6862] hover:text-[#1D2420]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Organisers ({data.organisers.length})</span>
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

      {/* ===================================================================== */}
      {/* TAB 1: ACC INVITE CODE FORMAT, EXCEL GUIDE & 300+ GENERATOR           */}
      {/* ===================================================================== */}
      {tab === 'invites' && (
        <div className="space-y-6">
          {/* Email-Free URL Template + Excel Guide */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-6 border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 space-y-4">
              <div>
                <p className="text-xs font-medium text-[#164233]">Email-Free Personal Link Format</p>
                <h2 className="font-editorial text-xl font-semibold text-[#1D2420] mt-0.5">
                  Copyable Invite URL Template
                </h2>
                <p className="text-sm text-[#5E6862] mt-1">
                  Colleague emails are never placed in the URL. When opened, the app reads only the{' '}
                  <span className="font-mono text-xs text-[#1D2420]">ACC-XXXX-XXXX-XXXX</span> code
                  and verifies it against the <span className="font-mono text-xs text-[#1D2420]">@accenture.com</span> email they enter.
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-3.5 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#5E6862]">
                      URL Template (replace placeholder)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        copyText('tpl', data.inviteFormat.urlTemplate, 'invite URL template')
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#164233] hover:underline cursor-pointer"
                    >
                      {copiedId === 'tpl' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy Template
                    </button>
                  </div>
                  <code className="block font-mono text-xs text-[#1D2420] break-all">
                    {data.inviteFormat.urlTemplate}
                  </code>
                </div>

                <div className="p-3.5 rounded-lg border border-[#EFE9DF] bg-[#FAF7F2]/60 space-y-1">
                  <span className="text-xs font-medium text-[#5E6862]">
                    Live Example ({data.inviteFormat.sampleEmail})
                  </span>
                  <code className="block font-mono text-xs text-[#164233] break-all">
                    {data.inviteFormat.sampleUrl}
                  </code>
                </div>

                <div className="p-3.5 rounded-lg border border-[#EFE9DF] bg-[#FAF7F2]/60 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#5E6862]">
                      Outlook / Teams Message Template
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('msg', emailTemplateText, 'message template')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#164233] hover:underline cursor-pointer"
                    >
                      {copiedId === 'msg' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      Copy Message
                    </button>
                  </div>
                  <pre className="text-xs text-[#5E6862] whitespace-pre-wrap font-sans leading-relaxed">
                    {emailTemplateText}
                  </pre>
                </div>
              </div>
            </section>

            {/* Built-In Excel Instructions */}
            <section className="lg:col-span-6 border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 space-y-4">
              <div>
                <p className="text-xs font-medium text-[#164233]">Zero-Macro Mail-Merge Workflow</p>
                <h2 className="font-editorial text-xl font-semibold text-[#1D2420] mt-0.5">
                  How to Generate Codes for 300+ Colleagues in Excel
                </h2>
                <p className="text-sm text-[#5E6862] mt-1">
                  Because standard Excel blocks cryptographic HMAC macros under corporate policy,
                  use the 10-second bulk generator below so your server signing key never leaves the
                  server:
                </p>
              </div>

              <ol className="space-y-3 text-sm text-[#1D2420] list-decimal list-inside">
                <li className="leading-relaxed">
                  <span className="font-medium">Copy Column A from Excel:</span> Select all 300+{' '}
                  <span className="font-mono text-xs">@accenture.com</span> addresses from your team
                  sheet and paste (or upload CSV) into the <strong>Bulk Generator</strong> below.
                </li>
                <li className="leading-relaxed">
                  <span className="font-medium">Download Excel-Ready CSV:</span> Click{' '}
                  <strong>Download Excel CSV</strong>. It contains ready-made columns:{' '}
                  <span className="font-mono text-xs">Email</span> (Col A),{' '}
                  <span className="font-mono text-xs">UniqueCode</span> (Col B), and{' '}
                  <span className="font-mono text-xs">PersonalInviteURL</span> (Col C).
                </li>
                <li className="leading-relaxed">
                  <span className="font-medium">Send via Outlook Mail Merge / Power Automate:</span>{' '}
                  Open the CSV in Excel and map <span className="font-mono text-xs">Email</span> to
                  the recipient and <span className="font-mono text-xs">PersonalInviteURL</span> +{' '}
                  <span className="font-mono text-xs">UniqueCode</span> into your message body.
                </li>
              </ol>

              <div className="p-3.5 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#5E6862]">
                    Excel Formula (if rebuilding Col C from Col B UniqueCode)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText('excel', data.inviteFormat.excelFormula, 'Excel formula')
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#164233] hover:underline cursor-pointer"
                  >
                    {copiedId === 'excel' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy Formula
                  </button>
                </div>
                <code className="block font-mono text-xs text-[#1D2420] break-all">
                  {data.inviteFormat.excelFormula}
                </code>
                <p className="text-xs text-[#5E6862]">
                  Paste into cell <span className="font-mono">C2</span> and double-click the fill
                  handle to apply across all 300+ rows.
                </p>
              </div>
            </section>
          </div>

          {/* Single Email Quick Generator */}
          <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 space-y-4">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-[#1D2420]">
                Single-Colleague Invite Lookup
              </h2>
              <p className="text-sm text-[#5E6862]">
                Generate or verify the exact <span className="font-mono text-xs">ACC-XXXX</span>{' '}
                code and personal URL for one <span className="font-mono text-xs">@accenture.com</span> colleague.
              </p>
            </div>

            <form onSubmit={handleSingleGenerate} className="flex flex-col sm:flex-row gap-3">
              <input
                type="email"
                required
                value={singleEmail}
                onChange={(e) => setSingleEmail(e.target.value)}
                placeholder="colleague.name@accenture.com"
                className="flex-1 px-4 py-2.5 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
              />
              <button
                type="submit"
                disabled={generatingInvites}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>Generate ACC Code</span>
              </button>
            </form>

            {singleResult && (
              <div className="p-4 rounded-lg border border-[#D8C7A4] bg-[#FDF9F0] grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                <div>
                  <p className="text-xs text-[#5E6862]">Email · {singleResult.alreadyRegistered ? 'Already Registered' : 'Pending'}</p>
                  <p className="font-mono text-xs font-medium text-[#1D2420] mt-0.5 break-all">
                    {singleResult.email}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#5E6862]">Unique Code</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <code className="font-mono text-sm font-semibold text-[#9F2B2B]">
                      {singleResult.code}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText('single-code', singleResult.code, 'ACC code')}
                      className="text-xs text-[#164233] hover:underline cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                </div>
                <div>
                  <p className="text-xs text-[#5E6862]">Email-Free Personal URL</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    <code className="font-mono text-xs text-[#164233] truncate">
                      {singleResult.personalUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        copyText('single-url', singleResult.personalUrl, 'personal invite URL')
                      }
                      className="text-xs font-medium text-[#164233] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Copy Link
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Bulk 300+ Generator */}
          <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-editorial text-xl font-semibold text-[#1D2420]">
                  Bulk 300+ Excel Invite Code Generator
                </h2>
                <p className="text-sm text-[#5E6862]">
                  Paste up to 2,000 <span className="font-mono text-xs">@accenture.com</span> emails
                  (one per line or comma-separated) or upload a CSV file.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm font-medium text-[#1D2420] hover:bg-[#F3EDE3] whitespace-nowrap shrink-0 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Load CSV / TXT</span>
                <input
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleCsvFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <form onSubmit={handleBulkGenerate} className="space-y-3">
              <textarea
                rows={5}
                value={bulkInput}
                onChange={(e) => setBulkInput(e.target.value)}
                placeholder={'ananya.sharma@accenture.com\nrohan.mehta@accenture.com\npriya.nair@accenture.com'}
                className="w-full px-4 py-3 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-[#5E6862]">
                  Non-@accenture.com addresses are automatically filtered out and reported.
                </span>
                <button
                  type="submit"
                  disabled={generatingInvites}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] whitespace-nowrap cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>{generatingInvites ? 'Generating...' : 'Generate Signed Codes'}</span>
                </button>
              </div>
            </form>

            {batchResult && (
              <div className="pt-4 border-t border-[#EFE9DF] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-[#1D2420]">
                    Generated <strong className="font-mono">{batchResult.rows.length}</strong> valid{' '}
                    <span className="font-mono text-xs">@accenture.com</span> codes
                    {batchResult.rejected.length > 0 && (
                      <span className="text-[#9F2B2B]">
                        {' '}
                        · Skipped {batchResult.rejected.length} invalid entr
                        {batchResult.rejected.length === 1 ? 'y' : 'ies'}
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      triggerCsvDownload(batchResult.csv, 'accenture-secret-santa-invite-codes.csv')
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#9F2B2B] text-[#FFFFFF] text-sm font-medium hover:bg-[#832222] whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Excel CSV</span>
                  </button>
                </div>

                {batchResult.rejected.length > 0 && (
                  <div className="p-3 rounded-lg border border-[#E6B8B8] bg-[#FBF1F1] text-xs text-[#832222]">
                    Skipped non-@accenture.com entries:{' '}
                    {batchResult.rejected.slice(0, 10).map((r) => r.raw).join(', ')}
                    {batchResult.rejected.length > 10
                      ? ` (+${batchResult.rejected.length - 10} more)`
                      : ''}
                  </div>
                )}

                <div className="max-h-72 overflow-auto border border-[#EFE9DF] rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#FAF7F2] border-b border-[#EFE9DF] text-[#5E6862]">
                      <tr>
                        <th className="py-2.5 px-3">Email</th>
                        <th className="py-2.5 px-3">Unique Code</th>
                        <th className="py-2.5 px-3">Email-Free Personal URL</th>
                        <th className="py-2.5 px-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE9DF] font-mono">
                      {batchResult.rows.slice(0, 100).map((r) => (
                        <tr key={r.email}>
                          <td className="py-2 px-3 text-[#1D2420]">{r.email}</td>
                          <td className="py-2 px-3 font-semibold text-[#9F2B2B]">{r.code}</td>
                          <td className="py-2 px-3 text-[#164233]">{r.personalUrl}</td>
                          <td className="py-2 px-3 text-right font-sans text-[#5E6862]">
                            {r.alreadyRegistered ? 'Registered' : 'Pending'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {batchResult.rows.length > 100 && (
                  <p className="text-xs text-[#5E6862]">
                    Showing first 100 rows above—all {batchResult.rows.length} rows are included in
                    the downloaded Excel CSV.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: SCHEDULE MILESTONES & QA FINAL TESTING                         */}
      {/* ===================================================================== */}
      {tab === 'schedule' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 space-y-5">
            <div>
              <p className="text-xs font-medium text-[#164233]">Server-Clock Enforced Dates</p>
              <h2 className="font-editorial text-xl font-semibold text-[#1D2420] mt-0.5">
                Event Details &amp; Three Reveal Milestones
              </h2>
            </div>

            <form onSubmit={handleSaveSchedule} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ev-title" className="block text-xs font-medium text-[#1D2420] mb-1">
                    Event Title
                  </label>
                  <input
                    id="ev-title"
                    type="text"
                    required
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>
                <div>
                  <label htmlFor="ev-budget" className="block text-xs font-medium text-[#1D2420] mb-1">
                    Gift Budget Guidance
                  </label>
                  <input
                    id="ev-budget"
                    type="text"
                    required
                    value={giftBudget}
                    onChange={(e) => setGiftBudget(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>
              </div>

              <div className="space-y-3.5 pt-2 border-t border-[#EFE9DF]">
                <div>
                  <label htmlFor="dt-cutoff" className="block text-xs font-medium text-[#1D2420] mb-1">
                    1. Registration Cutoff Date &amp; Time
                  </label>
                  <input
                    id="dt-cutoff"
                    type="datetime-local"
                    required
                    value={cutoffInput}
                    onChange={(e) => setCutoffInput(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>

                <div>
                  <label htmlFor="dt-match" className="block text-xs font-medium text-[#1D2420] mb-1">
                    2. Match &amp; Recipient Details Reveal Date (unlocks Recipient info + Chat)
                  </label>
                  <input
                    id="dt-match"
                    type="datetime-local"
                    required
                    value={matchInput}
                    onChange={(e) => setMatchInput(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>

                <div>
                  <label htmlFor="dt-reveal" className="block text-xs font-medium text-[#1D2420] mb-1">
                    3. Final Secret Santa Identity Reveal Date (unlocks who each user's Santa is)
                  </label>
                  <input
                    id="dt-reveal"
                    type="datetime-local"
                    required
                    value={revealInput}
                    onChange={(e) => setRevealInput(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSchedule}
                className="px-5 py-2.5 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {savingSchedule ? 'Saving Schedule...' : 'Save Schedule & Settings'}
              </button>
            </form>
          </section>

          <section className="lg:col-span-5 space-y-6">
            {/* QA Phase Presets */}
            <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 space-y-4">
              <div>
                <p className="text-xs font-medium text-[#9A732E]">Final Testing Controls</p>
                <h2 className="font-editorial text-xl font-semibold text-[#1D2420] mt-0.5">
                  Instant Phase Presets
                </h2>
                <p className="text-xs text-[#5E6862] mt-1 leading-relaxed">
                  Quickly shift the three real server timestamps to verify every participant phase
                  end to end before rolling out to 300+ colleagues.
                </p>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={() => void applyQaPreset('registration')}
                  className="w-full text-left px-4 py-3 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] hover:border-[#164233] transition-colors cursor-pointer"
                >
                  <p className="text-sm font-medium text-[#1D2420]">Phase 1 · Registration Open</p>
                  <p className="text-xs text-[#5E6862]">
                    Cutoff +7d, Match +10d, Final Santa Reveal +24d (all reveals sealed).
                  </p>
                </button>
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={() => void applyQaPreset('match_live')}
                  className="w-full text-left px-4 py-3 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] hover:border-[#164233] transition-colors cursor-pointer"
                >
                  <p className="text-sm font-medium text-[#1D2420]">
                    Phase 2 · Match Revealed (Santa Hidden)
                  </p>
                  <p className="text-xs text-[#5E6862]">
                    Unlocks Recipient details &amp; anonymous chat now; keeps Santa locked +7d.
                  </p>
                </button>
                <button
                  type="button"
                  disabled={savingSchedule}
                  onClick={() => void applyQaPreset('final_reveal')}
                  className="w-full text-left px-4 py-3 rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] hover:border-[#9F2B2B] transition-colors cursor-pointer"
                >
                  <p className="text-sm font-medium text-[#1D2420]">
                    Phase 3 · Final Santa Identity Reveal Live
                  </p>
                  <p className="text-xs text-[#5E6862]">
                    Unlocks the final Secret Santa identity reveal card immediately.
                  </p>
                </button>
              </div>
            </div>

            {/* Test Participants Seed / Clear */}
            <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 space-y-4">
              <div>
                <h2 className="font-editorial text-lg font-semibold text-[#1D2420]">
                  Pre-Launch Test Dataset
                </h2>
                <p className="text-xs text-[#5E6862] mt-1 leading-relaxed">
                  Load 6 sample <span className="font-mono">@accenture.com</span> participants (all
                  using PIN <span className="font-mono font-semibold text-[#1D2420]">248619</span>)
                  to test auto-matching, swaps, and two-way anonymous chat. Wipe cleanly before live
                  launch.
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => void handleSeedSamples()}
                  className="px-4 py-2 rounded-lg bg-[#164233] text-[#FFFFFF] text-xs font-medium hover:bg-[#103327] whitespace-nowrap cursor-pointer"
                >
                  {seeding ? 'Working...' : 'Seed 6 Sample Colleagues'}
                </button>
                {!confirmClear ? (
                  <button
                    type="button"
                    disabled={seeding || data.participants.length === 0}
                    onClick={() => setConfirmClear(true)}
                    className="px-4 py-2 rounded-lg border border-[#E6B8B8] bg-[#FBF1F1] text-[#832222] text-xs font-medium hover:bg-[#F6E2E2] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                  >
                    Clear All Test Data
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={seeding}
                      onClick={() => void handleClearAllData()}
                      className="px-3.5 py-2 rounded-lg bg-[#9F2B2B] text-[#FFFFFF] text-xs font-medium hover:bg-[#832222] whitespace-nowrap cursor-pointer"
                    >
                      Confirm Wipe
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="px-3 py-2 rounded-lg border border-[#D9CFC0] text-xs text-[#5E6862] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {lastSeedInfo && (
                <div className="p-3 rounded-lg bg-[#FAF7F2] border border-[#EFE9DF] text-xs space-y-1">
                  <p className="font-medium text-[#1D2420]">
                    Sample logins (PIN: <span className="font-mono">{lastSeedInfo.pin}</span>):
                  </p>
                  <p className="font-mono text-[#5E6862] break-all">
                    {lastSeedInfo.emails.join(', ')}
                  </p>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: REGISTRATIONS, AUTO-ASSIGN, MANUAL SWAP & CSV EXPORT           */}
      {/* ===================================================================== */}
      {tab === 'pairings' && (
        <div className="space-y-6">
          {/* Action Toolbar */}
          <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#5E6862] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search participants or pairings by name, email, phone..."
                className="w-full pl-10 pr-4 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={matchingBusy || data.participants.length < 2}
                onClick={() => void handleAutoAssign()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <Shuffle className="w-4 h-4" />
                <span>
                  {matchingBusy
                    ? 'Assigning...'
                    : data.event.isMatched
                      ? 'Re-Run Auto-Assign'
                      : 'Auto-Assign Secret Santas'}
                </span>
              </button>

              <button
                type="button"
                disabled={data.participants.length === 0}
                onClick={() => void handleExportCsv(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm font-medium text-[#1D2420] hover:bg-[#F3EDE3] disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export Roster CSV</span>
              </button>

              <button
                type="button"
                disabled={data.assignments.length === 0}
                onClick={() => void handleExportCsv(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm font-medium text-[#1D2420] hover:bg-[#F3EDE3] disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export CSV + Pairings</span>
              </button>
            </div>
          </div>

          {/* Manual Swap Panel (Visible once matched) */}
          {data.assignments.length >= 2 && (
            <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-[#164233]" />
                <h2 className="font-editorial text-lg font-semibold text-[#1D2420]">
                  Manual Assignment Swap
                </h2>
                <span className="text-xs text-[#5E6862]">
                  · Swap Recipients between any two Secret Santas safely
                </span>
              </div>

              <form onSubmit={handleManualSwap} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-5">
                  <label htmlFor="swap-a" className="block text-xs font-medium text-[#5E6862] mb-1">
                    First Santa
                  </label>
                  <select
                    id="swap-a"
                    value={swapSantaA}
                    onChange={(e) => setSwapSantaA(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25"
                  >
                    <option value="">Select first Santa...</option>
                    {data.assignments.map((a) => (
                      <option key={a.santaId} value={a.santaId}>
                        {a.santaName} (currently → {a.recipientName})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-5">
                  <label htmlFor="swap-b" className="block text-xs font-medium text-[#5E6862] mb-1">
                    Second Santa
                  </label>
                  <select
                    id="swap-b"
                    value={swapSantaB}
                    onChange={(e) => setSwapSantaB(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25"
                  >
                    <option value="">Select second Santa...</option>
                    {data.assignments.map((a) => (
                      <option key={a.santaId} value={a.santaId}>
                        {a.santaName} (currently → {a.recipientName})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={
                      swapping ||
                      !swapPreview ||
                      swapPreview.selfConflict
                    }
                    className="w-full px-4 py-2 rounded-lg bg-[#9F2B2B] text-[#FFFFFF] text-sm font-medium hover:bg-[#832222] disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {swapping ? 'Swapping...' : 'Swap Pair'}
                  </button>
                </div>
              </form>

              {swapPreview && (
                <div
                  className={`p-3 rounded-lg border text-xs ${
                    swapPreview.selfConflict
                      ? 'border-[#E6B8B8] bg-[#FBF1F1] text-[#832222]'
                      : 'border-[#EFE9DF] bg-[#FAF7F2] text-[#1D2420]'
                  }`}
                >
                  {swapPreview.selfConflict ? (
                    'Invalid swap: swapping these two would assign a participant to themselves.'
                  ) : (
                    <span>
                      Preview: <strong>{swapPreview.rowA.santaName}</strong> →{' '}
                      <strong>{swapPreview.rowB.recipientName}</strong> ·{' '}
                      <strong>{swapPreview.rowB.santaName}</strong> →{' '}
                      <strong>{swapPreview.rowA.recipientName}</strong>
                    </span>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Secret Santa Pairings Table (Admin-Only) */}
          {data.assignments.length > 0 && (
            <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg overflow-hidden">
              <header className="px-5 py-3.5 border-b border-[#EFE9DF] flex items-center justify-between">
                <h2 className="font-editorial text-lg font-semibold text-[#1D2420]">
                  Active Secret Santa Pairings (Admin Only)
                </h2>
                <span className="font-mono text-xs tabular-nums text-[#5E6862]">
                  {filteredAssignments.length} pairs
                </span>
              </header>
              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="sticky top-0 bg-[#FAF7F2] border-b border-[#EFE9DF] text-xs font-medium text-[#5E6862]">
                    <tr>
                      <th className="py-2.5 px-4">Secret Santa</th>
                      <th className="py-2.5 px-4">Santa Email</th>
                      <th className="py-2.5 px-4">Assigned Recipient</th>
                      <th className="py-2.5 px-4">Recipient Email</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE9DF]">
                    {filteredAssignments.map((a) => (
                      <tr key={a.id} className="hover:bg-[#FAF7F2]/70">
                        <td className="py-2.5 px-4 font-medium text-[#1D2420] whitespace-nowrap">
                          {a.santaName}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-[#5E6862] whitespace-nowrap">
                          {a.santaEmail}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-[#164233] whitespace-nowrap">
                          {a.recipientName}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs text-[#5E6862] whitespace-nowrap">
                          {a.recipientEmail}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* All Registered Participants Table */}
          <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg overflow-hidden">
            <header className="px-5 py-3.5 border-b border-[#EFE9DF] flex items-center justify-between">
              <h2 className="font-editorial text-lg font-semibold text-[#1D2420]">
                Registered Participants
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#5E6862]">
                {filteredParticipants.length} of {data.participants.length}
              </span>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE9DF] text-xs font-medium text-[#5E6862]">
                  <tr>
                    <th className="py-2.5 px-4">Participant</th>
                    <th className="py-2.5 px-4">Contact</th>
                    <th className="py-2.5 px-4">Wishes &amp; Address</th>
                    <th className="py-2.5 px-4">Gift Progress</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE9DF]">
                  {filteredParticipants.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 px-4 text-center text-sm text-[#5E6862]">
                        No participants registered yet. Share ACC invite links or load the sample
                        test dataset under Schedule &amp; QA Testing.
                      </td>
                    </tr>
                  ) : (
                    filteredParticipants.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FAF7F2]/60 align-top">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-medium text-[#1D2420]">{p.fullName}</p>
                          <p className="font-mono text-[11px] text-[#5E6862]">
                            {formatShortDateTime(p.createdAt)}
                          </p>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <p className="font-mono text-xs text-[#1D2420]">{p.email}</p>
                          <p className="font-mono text-xs tabular-nums text-[#5E6862]">{p.phone}</p>
                        </td>
                        <td className="py-3 px-4 max-w-sm">
                          <p className="text-xs text-[#1D2420] line-clamp-2">{p.wishes}</p>
                          <p className="text-xs text-[#5E6862] line-clamp-1 mt-0.5">{p.address}</p>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-[#164233] whitespace-nowrap">
                          {GIFT_STATUS_LABELS[p.giftStatus]}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {resetPinTarget === p.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="password"
                                autoComplete="new-password"
                                spellCheck={false}
                                value={resetPinValue}
                                onChange={(e) => setResetPinValue(e.target.value)}
                                placeholder="6+ char PIN"
                                className="w-28 px-2 py-1 rounded border border-[#D9CFC0] bg-[#FAF7F2] font-mono text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => void handleResetPin(p.id)}
                                className="px-2.5 py-1 rounded bg-[#164233] text-[#FFFFFF] text-xs font-medium cursor-pointer"
                              >
                                Set
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetPinTarget(null);
                                  setResetPinValue('');
                                }}
                                className="text-xs text-[#5E6862] hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setResetPinTarget(p.id);
                                  setResetPinValue('');
                                }}
                                className="text-xs font-medium text-[#164233] hover:underline cursor-pointer"
                              >
                                Reset PIN
                              </button>
                              {!data.event.isMatched && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteParticipant(p.id)}
                                  className="text-xs text-[#9F2B2B] hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: ORGANISER ACCOUNT MANAGEMENT (VIEW-ONLY SUPPORT TEAM)          */}
      {/* ===================================================================== */}
      {tab === 'organisers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-6 space-y-4">
            <div>
              <p className="text-xs font-medium text-[#164233]">Strictly View-Only Role</p>
              <h2 className="font-editorial text-xl font-semibold text-[#1D2420] mt-0.5">
                Add Organiser Account
              </h2>
              <p className="text-xs text-[#5E6862] mt-1 leading-relaxed">
                Organisers can search all registered participants and view event progress to handle
                team support, with zero edit/export access and zero visibility into Santa pairings
                so they can register separately as participants.
              </p>
            </div>

            <form onSubmit={handleCreateOrganiser} className="space-y-3.5">
              <div>
                <label htmlFor="org-add-name" className="block text-xs font-medium text-[#1D2420] mb-1">
                  Organiser Full Name
                </label>
                <input
                  id="org-add-name"
                  type="text"
                  required
                  value={newOrgName}
                  onChange={(e) => setNewOrgName(e.target.value)}
                  placeholder="e.g., Kavya Menon"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25"
                />
              </div>

              <div>
                <label htmlFor="org-add-email" className="block text-xs font-medium text-[#1D2420] mb-1">
                  Organiser Email (@accenture.com)
                </label>
                <input
                  id="org-add-email"
                  type="email"
                  required
                  value={newOrgEmail}
                  onChange={(e) => setNewOrgEmail(e.target.value)}
                  placeholder="kavya.menon@accenture.com"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25"
                />
              </div>

              <div>
                <label htmlFor="org-add-pass" className="block text-xs font-medium text-[#1D2420] mb-1">
                  Initial Password (min 6 chars)
                </label>
                <input
                  id="org-add-pass"
                  type="password"
                  required
                  minLength={6}
                  value={newOrgPass}
                  onChange={(e) => setNewOrgPass(e.target.value)}
                  placeholder="Share securely with this organiser"
                  className="w-full px-3.5 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25"
                />
              </div>

              <button
                type="submit"
                disabled={creatingOrg}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-50 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{creatingOrg ? 'Creating...' : 'Create Organiser Account'}</span>
              </button>
            </form>
          </section>

          <section className="lg:col-span-7 border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg overflow-hidden">
            <header className="px-5 py-3.5 border-b border-[#EFE9DF] flex items-center justify-between">
              <h2 className="font-editorial text-lg font-semibold text-[#1D2420]">
                Active Organisers
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#5E6862]">
                {data.organisers.length} accounts
              </span>
            </header>
            <div className="divide-y divide-[#EFE9DF]">
              {data.organisers.length === 0 ? (
                <p className="py-10 px-5 text-center text-sm text-[#5E6862]">
                  No Organiser accounts created yet. Add one on the left to delegate view-only
                  support oversight.
                </p>
              ) : (
                data.organisers.map((org) => (
                  <div
                    key={org.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAF7F2]/70"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1D2420] truncate">{org.fullName}</p>
                      <p className="font-mono text-xs text-[#5E6862] truncate">
                        {org.email} · Added {formatShortDateTime(org.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteOrganiser(org.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#9F2B2B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
