import { useEffect, useMemo, useState } from 'react';
import type { PublicEventState } from '../types';

interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

export function computeCountdown(targetMs: number, nowMs: number): CountdownParts {
  const diff = Math.max(0, targetMs - nowMs);
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, expired: false };
}

export function formatShortDateTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

interface CountdownBarProps {
  event: PublicEventState;
  compact?: boolean;
  onMilestoneReached?: () => void;
}

export function CountdownBar({ event, compact = false, onMilestoneReached }: CountdownBarProps) {
  const clockOffset = useMemo(() => event.serverNow - Date.now(), [event.serverNow]);
  const [now, setNow] = useState(() => Date.now() + clockOffset);

  useEffect(() => {
    setNow(Date.now() + clockOffset);
    const id = window.setInterval(() => {
      setNow(Date.now() + clockOffset);
    }, 1000);
    return () => window.clearInterval(id);
  }, [clockOffset]);

  // Determine the active countdown target: always show Final Santa Reveal countdown prominently,
  // or next immediate milestone when registration/match hasn't opened yet.
  const activeTarget = useMemo(() => {
    if (now < event.registrationCutoffAt) {
      return {
        label: 'Registration closes',
        targetMs: event.registrationCutoffAt,
        finalTargetMs: event.santaRevealAt,
      };
    }
    if (now < event.matchRevealAt) {
      return {
        label: 'Match reveal',
        targetMs: event.matchRevealAt,
        finalTargetMs: event.santaRevealAt,
      };
    }
    if (now < event.santaRevealAt) {
      return {
        label: 'Final Santa reveal',
        targetMs: event.santaRevealAt,
        finalTargetMs: event.santaRevealAt,
      };
    }
    return {
      label: 'Final Santa reveal live',
      targetMs: event.santaRevealAt,
      finalTargetMs: event.santaRevealAt,
    };
  }, [now, event.registrationCutoffAt, event.matchRevealAt, event.santaRevealAt]);

  const parts = computeCountdown(activeTarget.targetMs, now);
  const finalParts = computeCountdown(activeTarget.finalTargetMs, now);

  useEffect(() => {
    if (!onMilestoneReached) return;
    if (
      (event.registrationOpen && now >= event.registrationCutoffAt) ||
      (!event.matchRevealed && event.isMatched && now >= event.matchRevealAt) ||
      (!event.santaRevealed && event.isMatched && now >= event.santaRevealAt)
    ) {
      onMilestoneReached();
    }
  }, [
    now,
    event.registrationOpen,
    event.registrationCutoffAt,
    event.matchRevealed,
    event.matchRevealAt,
    event.santaRevealed,
    event.santaRevealAt,
    event.isMatched,
    onMilestoneReached,
  ]);

  if (compact) {
    return (
      <div className="flex items-center gap-3 text-xs whitespace-nowrap shrink-0">
        <span className="text-[#5E6862] hidden sm:inline">{activeTarget.label}</span>
        {parts.expired ? (
          <span className="font-mono tabular-nums font-semibold text-[#164233]">
            Unlocked
          </span>
        ) : (
          <span className="font-mono tabular-nums font-semibold text-[#9F2B2B]">
            {parts.days}d {pad2(parts.hours)}h {pad2(parts.minutes)}m {pad2(parts.seconds)}s
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="border border-[#E5DDD0] bg-[#FFFFFF] rounded-lg px-5 py-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5E6862]">
            {finalParts.expired
              ? 'Grand Reveal Milestone'
              : 'Countdown to Final Santa Identity Reveal'}
          </p>
          <p className="text-sm text-[#1D2420] mt-0.5">
            {finalParts.expired
              ? 'Secret Santa identities are now unlocked.'
              : `Unlocks ${formatShortDateTime(event.santaRevealAt)}`}
          </p>
        </div>

        <div className="flex items-center gap-4 font-mono tabular-nums">
          {finalParts.expired ? (
            <span className="text-sm font-semibold text-[#164233]">Reveal Open</span>
          ) : (
            <>
              <div className="text-center">
                <div className="text-xl font-semibold text-[#9F2B2B] leading-none">
                  {pad2(finalParts.days)}
                </div>
                <div className="text-[11px] text-[#5E6862] mt-1">Days</div>
              </div>
              <span className="text-[#C8BEB0] select-none">:</span>
              <div className="text-center">
                <div className="text-xl font-semibold text-[#1D2420] leading-none">
                  {pad2(finalParts.hours)}
                </div>
                <div className="text-[11px] text-[#5E6862] mt-1">Hrs</div>
              </div>
              <span className="text-[#C8BEB0] select-none">:</span>
              <div className="text-center">
                <div className="text-xl font-semibold text-[#1D2420] leading-none">
                  {pad2(finalParts.minutes)}
                </div>
                <div className="text-[11px] text-[#5E6862] mt-1">Min</div>
              </div>
              <span className="text-[#C8BEB0] select-none">:</span>
              <div className="text-center">
                <div className="text-xl font-semibold text-[#1D2420] leading-none">
                  {pad2(finalParts.seconds)}
                </div>
                <div className="text-[11px] text-[#5E6862] mt-1">Sec</div>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mt-3 pt-3 border-t border-[#EFE9DF] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5E6862]">
        <span>
          Cutoff: <strong className="font-medium text-[#1D2420]">{formatShortDateTime(event.registrationCutoffAt)}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Match reveal: <strong className="font-medium text-[#1D2420]">{formatShortDateTime(event.matchRevealAt)}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Final reveal: <strong className="font-medium text-[#1D2420]">{formatShortDateTime(event.santaRevealAt)}</strong>
        </span>
      </div>
    </div>
  );
}
