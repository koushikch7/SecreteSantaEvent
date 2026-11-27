import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertTriangle, Lock, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import { detectAccidentalSelfReveal } from '../lib/selfRevealGuard';
import type {
  ChatChannel,
  MaskedChatMessage,
  ParticipantWorkspaceData,
} from '../types';
import { formatShortDateTime } from './CountdownBar';

const QUICK_PROMPTS: Record<ChatChannel, string[]> = {
  'my-recipient': [
    'Hi! Confirming if your delivery address is ready for a package this week.',
    'Quick question: do you have a favorite color or size preference?',
    'Heads up — your gift has been ordered and is on the way!',
  ],
  'my-santa': [
    'Hi Secret Santa! Happy to answer any questions about my wishlist.',
    'Let me know if you need an alternate delivery time or contact note.',
    'Thank you so much — I received my gift!',
  ],
};

interface AnonymousChatColumnProps {
  token: string;
  workspace: ParticipantWorkspaceData;
}

export function AnonymousChatColumn({ token, workspace }: AnonymousChatColumnProps) {
  const { event, chatUnlocked, profile, recipient } = workspace;
  const [channel, setChannel] = useState<ChatChannel>('my-santa');
  const [messagesByChannel, setMessagesByChannel] = useState<
    Record<ChatChannel, MaskedChatMessage[]>
  >({
    'my-santa': [],
    'my-recipient': [],
  });
  const [unreadByChannel, setUnreadByChannel] = useState<Record<ChatChannel, number>>({
    'my-santa': 0,
    'my-recipient': 0,
  });
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSelfReveal, setConfirmSelfReveal] = useState(false);

  const activeChannelRef = useRef<ChatChannel>(channel);
  activeChannelRef.current = channel;
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Accidental self-reveal check runs ONLY when acting as Secret Santa (my-recipient channel)
  const selfRevealWarnings = useMemo(() => {
    if (channel !== 'my-recipient') return [];
    return detectAccidentalSelfReveal(draft, profile);
  }, [channel, draft, profile]);

  useEffect(() => {
    if (selfRevealWarnings.length === 0) {
      setConfirmSelfReveal(false);
    }
  }, [selfRevealWarnings.length]);

  const appendMessageIdempotent = useCallback((msg: MaskedChatMessage) => {
    setMessagesByChannel((prev) => {
      const list = prev[msg.channel];
      if (list.some((item) => item.id === msg.id)) {
        return prev;
      }
      return {
        ...prev,
        [msg.channel]: [...list, msg],
      };
    });

    if (!msg.isMine && activeChannelRef.current !== msg.channel) {
      setUnreadByChannel((prev) => ({
        ...prev,
        [msg.channel]: prev[msg.channel] + 1,
      }));
    }
  }, []);

  const loadHistory = useCallback(async () => {
    if (!chatUnlocked) return;
    setLoading(true);
    try {
      const [santaRes, recipientRes] = await Promise.all([
        api.getChatMessages(token, 'my-santa'),
        api.getChatMessages(token, 'my-recipient'),
      ]);
      setMessagesByChannel({
        'my-santa': santaRes.messages,
        'my-recipient': recipientRes.messages,
      });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [chatUnlocked, token]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // Real-time WebSocket subscription with auto-reconnect and history resync
  useEffect(() => {
    if (!chatUnlocked) return;
    let closedByCleanup = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;

    const connect = () => {
      if (closedByCleanup) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}/ws/chat`);

      socket.onopen = () => {
        socket?.send(JSON.stringify({ type: 'auth', token }));
        pingTimer = window.setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      socket.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as {
            type?: string;
            message?: MaskedChatMessage;
          };
          if (parsed.type === 'auth:ok') {
            void loadHistory();
          } else if (parsed.type === 'chat:message' && parsed.message) {
            appendMessageIdempotent(parsed.message);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (pingTimer !== null) window.clearInterval(pingTimer);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      socket?.close();
    };
  }, [chatUnlocked, token, appendMessageIdempotent, loadHistory]);

  const activeMessages = messagesByChannel[channel];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, channel]);

  async function dispatchMessage(forceSend = false) {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    if (channel === 'my-recipient' && selfRevealWarnings.length > 0 && !forceSend) {
      setConfirmSelfReveal(true);
      return;
    }

    setError(null);
    setSending(true);
    try {
      const res = await api.sendChatMessage(token, channel, trimmed);
      appendMessageIdempotent(res.message);
      setDraft('');
      setConfirmSelfReveal(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void dispatchMessage(false);
  }

  function switchChannel(next: ChatChannel) {
    setChannel(next);
    setConfirmSelfReveal(false);
    setError(null);
    setUnreadByChannel((prev) => ({ ...prev, [next]: 0 }));
  }

  return (
    <section className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg flex flex-col lg:h-full overflow-hidden">
      <header className="px-5 py-4 border-b border-[#EFE9DF] space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#5E6862]">
              Column 3 · Metadata-Masked Messaging
            </p>
            <h2 className="font-editorial text-xl font-semibold text-[#1D2420] truncate">
              Anonymous Live Chat
            </h2>
          </div>
          <MessageSquare className="w-5 h-5 text-[#164233] shrink-0 stroke-[1.6]" />
        </div>

        {/* Two-Channel Segmented Switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3EDE3] rounded-lg">
          <button
            type="button"
            onClick={() => switchChannel('my-santa')}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
              channel === 'my-santa'
                ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
                : 'text-[#5E6862] hover:text-[#1D2420]'
            }`}
          >
            Chat with My Santa
            {unreadByChannel['my-santa'] > 0 ? ` (${unreadByChannel['my-santa']})` : ''}
          </button>
          <button
            type="button"
            onClick={() => switchChannel('my-recipient')}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
              channel === 'my-recipient'
                ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
                : 'text-[#5E6862] hover:text-[#1D2420]'
            }`}
          >
            {recipient ? `My Recipient (${recipient.firstName})` : 'Chat with My Recipient'}
            {unreadByChannel['my-recipient'] > 0 ? ` (${unreadByChannel['my-recipient']})` : ''}
          </button>
        </div>

        <p className="text-xs text-[#5E6862]">
          {channel === 'my-santa'
            ? 'Your Santa sees your name, while their identity stays masked as "Secret Santa".'
            : 'Messages you send here appear strictly as "Secret Santa" with zero personal metadata.'}
        </p>
      </header>

      {!chatUnlocked ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
          <Lock className="w-7 h-7 text-[#9F2B2B] stroke-[1.5]" />
          <h3 className="font-editorial text-lg font-semibold text-[#1D2420]">
            Chat Opens on Match Reveal
          </h3>
          <p className="text-sm text-[#5E6862] max-w-xs leading-relaxed">
            Once matches unlock on{' '}
            <strong className="font-medium text-[#1D2420]">
              {formatShortDateTime(event.matchRevealAt)}
            </strong>
            , you can chat live with both your Secret Santa and your assigned Recipient here.
          </p>
        </div>
      ) : (
        <>
          {/* Message Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#FAF7F2]/60 min-h-[260px]">
            {loading && activeMessages.length === 0 ? (
              <p className="text-xs text-[#5E6862] text-center py-8">Loading conversation...</p>
            ) : activeMessages.length === 0 ? (
              <div className="py-6 space-y-4">
                <p className="text-xs text-[#5E6862] text-center">
                  No messages yet. Start with a quick note about gift preferences or delivery timing:
                </p>
                <div className="space-y-2">
                  {QUICK_PROMPTS[channel].map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      onClick={() => {
                        setDraft(promptText);
                        inputRef.current?.focus();
                      }}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-[#E5DDD0] bg-[#FFFFFF] text-xs text-[#1D2420] hover:border-[#164233] transition-colors cursor-pointer"
                    >
                      {promptText}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-[#5E6862] mb-1 px-1">
                    <span className="font-medium text-[#1D2420]">{msg.senderLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div
                    className={`max-w-[85%] px-3.5 py-2.5 rounded-lg text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      msg.isMine
                        ? 'bg-[#164233] text-[#FFFFFF]'
                        : 'bg-[#FFFFFF] border border-[#E5DDD0] text-[#1D2420]'
                    }`}
                  >
                    {msg.body}
                  </div>
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          {/* Accidental Self-Reveal Warning Banner */}
          {channel === 'my-recipient' && selfRevealWarnings.length > 0 && (
            <div
              role="alert"
              className="mx-4 mt-3 p-3 rounded-lg border border-[#E6B8B8] bg-[#FBF1F1] space-y-2 shrink-0"
            >
              <div className="flex items-start gap-2">
                {confirmSelfReveal ? (
                  <ShieldAlert className="w-4 h-4 text-[#9F2B2B] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[#9F2B2B] shrink-0 mt-0.5" />
                )}
                <div className="text-xs text-[#832222] leading-relaxed">
                  <p className="font-semibold">Accidental Self-Reveal Warning</p>
                  <p>
                    Your draft appears to include{' '}
                    <strong>{selfRevealWarnings.map((w) => w.label).join(', ')}</strong>. Sending
                    this could give away that you are their Secret Santa.
                  </p>
                </div>
              </div>
              {confirmSelfReveal && (
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmSelfReveal(false);
                      inputRef.current?.focus();
                    }}
                    className="px-3 py-1.5 rounded-md bg-[#FFFFFF] border border-[#D9CFC0] text-xs font-medium text-[#1D2420] hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    Edit Message
                  </button>
                  <button
                    type="button"
                    onClick={() => void dispatchMessage(true)}
                    disabled={sending}
                    className="px-3 py-1.5 rounded-md bg-[#9F2B2B] text-[#FFFFFF] text-xs font-medium hover:bg-[#832222] cursor-pointer"
                  >
                    Send Anyway
                  </button>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="mx-4 mt-2 text-xs text-[#832222]">{error}</div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 border-t border-[#EFE9DF] bg-[#FFFFFF] flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              maxLength={1000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                channel === 'my-santa'
                  ? 'Write anonymously to your Secret Santa...'
                  : 'Write anonymously as Secret Santa...'
              }
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg border border-[#D9CFC0] bg-[#FAF7F2] text-sm text-[#1D2420] placeholder:text-[#8E9690] focus:outline-none focus:ring-2 focus:ring-[#164233]/25 focus:border-[#164233]"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#164233] text-[#FFFFFF] text-sm font-medium hover:bg-[#103327] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </>
      )}
    </section>
  );
}
