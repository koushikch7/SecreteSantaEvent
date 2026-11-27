import { useState } from 'react';
import { Gift, MessageSquare, User } from 'lucide-react';
import type { GiftStatus, ParticipantWorkspaceData } from '../types';
import { AnonymousChatColumn } from './AnonymousChatColumn';
import { MyProfileColumn } from './MyProfileColumn';
import { RecipientColumn } from './RecipientColumn';

type MobileTab = 'profile' | 'recipient' | 'chat';

interface ParticipantWorkspaceProps {
  token: string;
  workspace: ParticipantWorkspaceData;
  onWorkspaceUpdated: (next: ParticipantWorkspaceData) => void;
  onToast: (message: string) => void;
}

export function ParticipantWorkspace({
  token,
  workspace,
  onWorkspaceUpdated,
  onToast,
}: ParticipantWorkspaceProps) {
  const [mobileTab, setMobileTab] = useState<MobileTab>('recipient');

  function handleGiftStatusUpdated(status: GiftStatus) {
    onWorkspaceUpdated({
      ...workspace,
      profile: {
        ...workspace.profile,
        giftStatus: status,
      },
    });
  }

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 lg:py-5">
      {/* Compact Mobile 3-Tab Switcher (< lg) */}
      <div className="lg:hidden mb-4 grid grid-cols-3 gap-1 p-1 bg-[#F3EDE3] rounded-lg border border-[#E5DDD0]">
        <button
          type="button"
          onClick={() => setMobileTab('profile')}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            mobileTab === 'profile'
              ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
              : 'text-[#5E6862] hover:text-[#1D2420]'
          }`}
        >
          <User className="w-3.5 h-3.5 shrink-0" />
          <span>My Profile</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('recipient')}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            mobileTab === 'recipient'
              ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
              : 'text-[#5E6862] hover:text-[#1D2420]'
          }`}
        >
          <Gift className="w-3.5 h-3.5 shrink-0" />
          <span>My Recipient</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('chat')}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            mobileTab === 'chat'
              ? 'bg-[#FFFFFF] text-[#1D2420] shadow-xs'
              : 'text-[#5E6862] hover:text-[#1D2420]'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          <span>Secret Chat</span>
        </button>
      </div>

      {/* Single-Screen 3-Column Layout on Desktop, Focused Full View on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:h-[calc(100vh-6.25rem)]">
        <div
          className={`lg:col-span-4 lg:h-full min-h-0 ${
            mobileTab === 'profile' ? 'block' : 'hidden lg:block'
          }`}
        >
          <MyProfileColumn
            token={token}
            profile={workspace.profile}
            onUpdated={onWorkspaceUpdated}
            onToast={onToast}
          />
        </div>

        <div
          className={`lg:col-span-4 lg:h-full min-h-0 ${
            mobileTab === 'recipient' ? 'block' : 'hidden lg:block'
          }`}
        >
          <RecipientColumn
            token={token}
            workspace={workspace}
            onGiftStatusUpdated={handleGiftStatusUpdated}
            onToast={onToast}
          />
        </div>

        <div
          className={`lg:col-span-4 lg:h-full min-h-0 ${
            mobileTab === 'chat' ? 'block' : 'hidden lg:block'
          }`}
        >
          <AnonymousChatColumn token={token} workspace={workspace} />
        </div>
      </div>
    </main>
  );
}
