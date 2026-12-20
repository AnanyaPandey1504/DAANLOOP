import { useState } from 'react';
import { Outlet, useLocation, useOutletContext } from 'react-router-dom';
import type { DonationItem } from '@/types/donation';
import type { DonationReceipt } from './donation-api';

export type SubmittedReceipt = DonationReceipt & {
  locationName: string;
  declaredItems: DonationItem[];
};

interface ReceiptContext {
  receipt?: SubmittedReceipt;
  saveReceipt: (receipt: SubmittedReceipt) => void;
}

// Keep the token in memory while moving between the receipt and tracking.
// Only the originating navigation key goes into browser history.
export function DonationFlow() {
  const { key, state } = useLocation();
  const [saved, setSaved] = useState<{ key: string; receipt: SubmittedReceipt }>();
  const context: ReceiptContext = {
    receipt: saved && (saved.key === key || saved.key === state?.receiptKey)
      ? saved.receipt
      : undefined,
    saveReceipt: (receipt) => setSaved({ key, receipt }),
  };
  return <Outlet context={context} />;
}

export function useDonationFlow() {
  return useOutletContext<ReceiptContext>();
}
