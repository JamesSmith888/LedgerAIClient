import React from 'react';

interface LedgerMembersProps {
    ledgerId: number;
    maxDisplay?: number;
    showName?: boolean;
    avatarSize?: number;
}

/**
 * LedgerMembers — offline mode stub
 * Members require server API; renders nothing in local-only mode.
 */
export const LedgerMembers: React.FC<LedgerMembersProps> = () => {
    return null;
};
