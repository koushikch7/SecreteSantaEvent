import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import type { GiftStatus, OrganiserOverviewData } from '../types';
import { CountdownBar, formatShortDateTime } from './CountdownBar';

const GIFT_STATUS_LABELS: Record<GiftStatus, string> = {
  not_started: 'Planning',
  chosen: 'Gift Chosen',
  ordered: 'Ordered',
  shipped: 'Shipped',
  delivered: 'Delivered',
};

interface OrganiserDashboardProps {
  token: string;
}

export function OrganiserDashboard({ token }: OrganiserDashboardProps) {
  const [data, setData] = useState<OrganiserOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | GiftStatus>('all');

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getOrganiserOverview(token);
      setData(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.participants.filter((p) => {
      if (statusFilter !== 'all' && p.giftStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
      );
    });
  }, [data, query, statusFilter]);

  if (loading && !data) {
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <p className="text-sm text-[#5E6862]">Loading Organiser support view...</p>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <div className="p-5 rounded-lg border border-[#E6B8B8] bg-[#FBF1F1] text-sm text-[#832222]">
          {error || 'Unable to load Organiser dashboard.'}
        </div>
      </main>
    );
  }

  const completedProfiles = data.participants.filter((p) => p.profileComplete).length;
  const shippedOrDelivered = data.statusSummary.shipped + data.statusSummary.delivered;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5E6862]">
            Organiser Support View · {data.organiser.fullName} ({data.organiser.email})
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#1D2420] mt-1">
            Participant Directory &amp; Event Status
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void fetchOverview()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D9CFC0] bg-[#FFFFFF] text-sm font-medium text-[#1D2420] hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Privacy Notice */}
      <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg px-5 py-3.5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#164233] shrink-0 mt-0.5" />
        <div className="text-sm text-[#5E6862]">
          <strong className="text-[#1D2420] font-semibold">Strictly View-Only Support Access:</strong>{' '}
          You can view registered colleagues and their gift progress to help with event questions.
          Secret Santa pairings, edits, and CSV exports are restricted to Admin so you can also
          participate separately without spoilers.
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-4">
          <p className="text-xs text-[#5E6862]">Registered Participants</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1D2420] mt-1">
            {data.participants.length}
          </p>
        </div>
        <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-4">
          <p className="text-xs text-[#5E6862]">Complete Profiles</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#164233] mt-1">
            {completedProfiles}
          </p>
        </div>
        <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-4">
          <p className="text-xs text-[#5E6862]">Matching Status</p>
          <p className="text-lg font-semibold text-[#1D2420] mt-1.5">
            {data.event.isMatched ? 'Paired' : 'Pending Match'}
          </p>
        </div>
        <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg p-4">
          <p className="text-xs text-[#5E6862]">Gifts Shipped / Delivered</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#9A732E] mt-1">
            {shippedOrDelivered}
          </p>
        </div>
      </div>

      <CountdownBar event={data.event} />

      {/* Searchable Read-Only Directory */}
      <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg overflow-hidden">
        <div className="p-4 border-b border-[#EFE9DF] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#5E6862] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, @accenture.com email, or phone..."
              className="w-full pl-10 pr-4 py-2 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F3EDE3] rounded-lg overflow-x-auto">
            {(['all', 'not_started', 'chosen', 'ordered', 'shipped', 'delivered'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
                      : 'text-[#5E6862] hover:text-[#1D2420]'
                  }`}
                >
                  {st === 'all' ? 'All' : GIFT_STATUS_LABELS[st]}
                </button>
              ),
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#EFE9DF] bg-[#FAF7F2] text-xs font-medium text-[#5E6862]">
                <th className="py-3 px-4">Colleague</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Match Status</th>
                <th className="py-3 px-4">Gift Progress</th>
                <th className="py-3 px-4 text-right">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE9DF]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-4 text-center text-sm text-[#5E6862]">
                    {data.participants.length === 0
                      ? 'No colleagues have registered yet.'
                      : 'No participants match your current search or filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-[#FAF7F2]/70 transition-colors">
                    <td className="py-3 px-4 font-medium text-[#1D2420] whitespace-nowrap">
                      {p.fullName}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#5E6862] whitespace-nowrap">
                      {p.email}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#5E6862] whitespace-nowrap">
                      {p.phone}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#1D2420] whitespace-nowrap">
                      {p.isAssigned ? 'Assigned' : 'Unmatched'} ·{' '}
                      {p.profileComplete ? 'Complete' : 'Incomplete'}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-[#164233] whitespace-nowrap">
                      {GIFT_STATUS_LABELS[p.giftStatus]}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#5E6862] whitespace-nowrap">
                      {formatShortDateTime(p.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <footer className="px-4 py-3 border-t border-[#EFE9DF] bg-[#FAF7F2] flex items-center justify-between text-xs text-[#5E6862]">
          <span className="inline-flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" />
            Read-only mode · Showing {filtered.length} of {data.participants.length} colleagues
          </span>
          <span>Pairings hidden</span>
        </footer>
      </section>
    </main>
  );
}
