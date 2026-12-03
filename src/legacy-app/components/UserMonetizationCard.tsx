// @ts-nocheck
import React, { useState, useEffect, useRef } from 'react';
import { MonetizationData, PayoutTransaction } from '../types.js';
import { api, formatDate } from '../services/api.js';
import { useToast } from './Toast.js';
import {
  Wallet,
  TrendingUp,
  Sparkles,
  IndianRupee,
  CheckCircle2,
  XCircle,
  Save,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  Smartphone,
  Lock,
  Unlock,
  ArrowDownToLine,
  Check,
  History,
  Send,
  Zap,
  Building2,
  QrCode
} from 'lucide-react';

interface UserMonetizationCardProps {
  userId: string;
  userName?: string;
  userEmail?: string;
  userAvatar?: string;
  initialData?: MonetizationData | null;
  onUpdate?: (updated: MonetizationData) => void;
  canControl?: boolean;
  defaultOpenEdit?: boolean;
}

export const UserMonetizationCard: React.FC<UserMonetizationCardProps> = ({
  userId,
  userName = 'Creator',
  userEmail,
  userAvatar,
  initialData,
  onUpdate,
  canControl = true,
  defaultOpenEdit = false
}) => {
  const [data, setData] = useState<MonetizationData | null>(initialData || null);
  const [loading, setLoading] = useState(!initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [showWithdrawDrawer, setShowWithdrawDrawer] = useState(false);
  const [lastSyncedTime, setLastSyncedTime] = useState<string>('Just now');

  // Withdrawal form state
  const [withdrawAmount, setWithdrawAmount] = useState<string>('');
  const [withdrawMethod, setWithdrawMethod] = useState<'upi' | 'bank_transfer' | 'paytm'>('upi');
  const [withdrawAccountInfo, setWithdrawAccountInfo] = useState<string>('');
  const [withdrawAccountHolderName, setWithdrawAccountHolderName] = useState<string>('');
  const [withdrawBankName, setWithdrawBankName] = useState<string>('');
  const [withdrawAccountNumber, setWithdrawAccountNumber] = useState<string>('');
  const [withdrawIfsc, setWithdrawIfsc] = useState<string>('');
  const [withdrawUpiId, setWithdrawUpiId] = useState<string>('');
  const [withdrawPanNumber, setWithdrawPanNumber] = useState<string>('');
  const [withdrawPanHolderName, setWithdrawPanHolderName] = useState<string>('');
  const [withdrawSuccessInfo, setWithdrawSuccessInfo] = useState<PayoutTransaction | null>(null);

  // Simple unified controls state
  const [customAdjustAmount, setCustomAdjustAmount] = useState<string>('50');
  const [rate10kInput, setRate10kInput] = useState<string>(
    initialData ? ((Number(initialData.rpm ?? 1)) * 10).toFixed(2) : '10.00'
  );
  const [savedBalanceMsg, setSavedBalanceMsg] = useState<string>('');
  const [savedRateMsg, setSavedRateMsg] = useState<string>('');

  const { showToast } = useToast();
  const pollTimerRef = useRef<any>(null);
  const isRateEditingRef = useRef<boolean>(false);
  const lastSyncedRpmRef = useRef<number | null>(
    initialData?.rpm !== undefined ? Number(initialData.rpm) : null
  );

  // Sync 10k rate input from server ONLY when user is not typing
  useEffect(() => {
    if (!data) return;
    const serverRpm = Number(data.rpm ?? 1);
    if (!isRateEditingRef.current && lastSyncedRpmRef.current !== serverRpm) {
      lastSyncedRpmRef.current = serverRpm;
      setRate10kInput((serverRpm * 10).toFixed(2));
    }
  }, [data]);

  const populateFields = (item: MonetizationData) => {
    const fallbackUpi = item.bankDetails?.upiId || '';
    if (!withdrawUpiId && fallbackUpi) setWithdrawUpiId(fallbackUpi);
    if (!withdrawAccountHolderName) setWithdrawAccountHolderName(item.bankDetails?.accountHolderName || userName || '');
    if (!withdrawBankName) setWithdrawBankName(item.bankDetails?.bankName || 'State Bank of India (SBI)');
    if (!withdrawAccountNumber) setWithdrawAccountNumber(item.bankDetails?.accountNumber || '');
    if (!withdrawIfsc) setWithdrawIfsc(item.bankDetails?.ifsc || '');
    if (!withdrawPanNumber && item.bankDetails?.panNumber) setWithdrawPanNumber(item.bankDetails.panNumber);
    if (!withdrawPanHolderName) setWithdrawPanHolderName(item.bankDetails?.panHolderName || item.bankDetails?.accountHolderName || userName || '');
    if (!withdrawAccountInfo && fallbackUpi) setWithdrawAccountInfo(fallbackUpi);
  };

  // Real-time fetch from Masti Video / Masti Bash shared backend
  const fetchLiveMonetization = async (silent: boolean = false) => {
    if (!userId) return;
    if (!silent) setRefreshing(true);
    try {
      const res = await api.getMonetization(userId);
      if (res.success && res.data) {
        setData(res.data);
        populateFields(res.data);
        setLastSyncedTime(new Date().toLocaleTimeString());
        if (onUpdate) onUpdate(res.data);
      }
    } catch (err) {
      console.error('Failed to load live monetization:', err);
    } finally {
      if (!silent) {
        setRefreshing(false);
        setLoading(false);
      }
    }
  };

  // Initial load + periodic polling for real-time live wallet sync
  useEffect(() => {
    isRateEditingRef.current = false;
    lastSyncedRpmRef.current = initialData?.rpm !== undefined ? Number(initialData.rpm) : null;
    if (initialData) {
      setData(initialData);
      setRate10kInput(((Number(initialData.rpm ?? 1)) * 10).toFixed(2));
      populateFields(initialData);
      setLoading(false);
    } else {
      fetchLiveMonetization(false);
    }

    // Auto-poll every 6 seconds to keep wallet balance 100% in sync with Masti Video app
    pollTimerRef.current = setInterval(() => {
      fetchLiveMonetization(true);
    }, 6000);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [userId]);

  // Handle Quick Earning Add / Cut (-₹100, -₹50, -₹10, +₹10, +₹50, +₹100, +₹500, custom)
  const handleQuickAdjustBalance = async (delta: number) => {
    if (saving || !Number.isFinite(delta) || delta === 0) return;
    setSaving(true);
    setSavedBalanceMsg('');
    try {
      const currentWallet = Number(data?.walletBalance ?? 0);
      const currentTotal = Number(data?.totalEarnings ?? 0);
      const nextWallet = Math.max(0, Number((currentWallet + delta).toFixed(2)));
      const nextTotal = Math.max(0, Number((currentTotal + delta).toFixed(2)));

      const res = await api.updateMonetizationControl(userId, {
        walletBalance: nextWallet,
        totalEarnings: nextTotal
      });

      if (res.success && res.data) {
        setData(res.data);
        const savedWallet = Number(res.data.walletBalance ?? nextWallet);
        setSavedBalanceMsg(`Saved! Live Wallet ab ₹${savedWallet.toFixed(2)} hai.`);
        showToast(
          'success',
          delta >= 0 ? `+₹${delta} Added & Saved` : `-₹${Math.abs(delta)} Deducted & Saved`,
          `${userName} ka live wallet ab ₹${savedWallet.toFixed(2)} hai.`
        );
        if (onUpdate) onUpdate(res.data);
      } else {
        showToast('error', 'Failed', res.error || 'Could not adjust earning');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Failed to adjust earning');
    } finally {
      setSaving(false);
    }
  };

  // Handle Save 10,000 Views Rate (₹)
  const handleSave10kRate = async (targetRate10k?: number) => {
    if (saving) return;
    const rawVal = targetRate10k !== undefined ? targetRate10k : parseFloat(rate10kInput);
    if (!Number.isFinite(rawVal) || rawVal < 0) {
      showToast('error', 'Invalid Rate', 'Kripya sahi rate (₹) dalein.');
      return;
    }
    const nextRpm = Number((rawVal / 10).toFixed(4));
    isRateEditingRef.current = false;
    setSaving(true);
    setSavedRateMsg('');
    try {
      const res = await api.updateMonetizationControl(userId, { rpm: nextRpm });
      if (res.success && res.data) {
        const savedRpm = Number(res.data.rpm ?? nextRpm);
        const savedRate10k = savedRpm * 10;
        lastSyncedRpmRef.current = savedRpm;
        setData(res.data);
        setRate10kInput(savedRate10k.toFixed(2));
        setSavedRateMsg(`Saved! Har 10,000 views par ab ₹${savedRate10k.toFixed(2)} milenge.`);
        showToast('success', 'Rate Saved', `Har 10,000 views par ab ₹${savedRate10k.toFixed(2)} milenge.`);
        if (onUpdate) onUpdate(res.data);
      } else {
        showToast('error', 'Failed', res.error || 'Could not save rate');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Failed to save rate');
    } finally {
      setSaving(false);
    }
  };

  // Handle Enable / Disable Toggle
  const handleToggleMonetization = async (enable: boolean) => {
    setSaving(true);
    try {
      const res = await api.updateMonetizationControl(userId, {
        isEnabled: enable,
        monetizationStatus: enable ? 'active' : 'disabled'
      });

      if (res.success && res.data) {
        setData(res.data);
        populateFields(res.data);
        showToast(
          'success',
          enable ? 'Monetization Activated' : 'Monetization Disabled',
          enable
            ? `Monetization for ${userName} is now ACTIVE on Masti Video App.`
            : `Monetization for ${userName} is now DISABLED on Masti Video App.`
        );
        if (onUpdate) onUpdate(res.data);
      } else {
        showToast('error', 'Update Failed', res.error || 'Could not update monetization status.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  };

  // Handle Withdrawal Request from Masti Bash
  const handleProcessWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountNum = parseFloat(withdrawAmount);

    if (isNaN(amountNum) || amountNum < 1) {
      showToast('error', 'Invalid Amount', 'Please enter a valid withdrawal amount (minimum ₹1.00).');
      return;
    }

    const currentBalance = data?.walletBalance || 0;
    if (amountNum > currentBalance) {
      showToast('error', 'Insufficient Balance', `Available wallet balance is ₹${currentBalance.toFixed(2)}.`);
      return;
    }

    const holderName = withdrawAccountHolderName.trim() || userName || 'Masti Creator';

    if (withdrawMethod === 'upi') {
      if (!withdrawUpiId.trim()) {
        showToast('error', 'UPI ID Required', 'Please enter a valid UPI ID (e.g. name@oksbi, 9876543210@paytm).');
        return;
      }
    } else {
      if (!withdrawAccountNumber.trim()) {
        showToast('error', 'Account Number Required', 'Bank Account Number dalna avashyak hai.');
        return;
      }
      if (!withdrawIfsc.trim()) {
        showToast('error', 'IFSC Code Required', 'Bank IFSC Code (FCI) dalna avashyak hai.');
        return;
      }
    }

    setWithdrawing(true);
    setWithdrawSuccessInfo(null);
    try {
      const cleanBankName = withdrawBankName.trim() || 'State Bank of India (SBI)';
      const cleanAcNum = withdrawAccountNumber.trim();
      const cleanIfsc = withdrawIfsc.trim().toUpperCase();
      const cleanUpi = withdrawUpiId.trim();
      const cleanPan = withdrawPanNumber.trim().toUpperCase().replace(/\s+/g, '');
      const cleanPanName = withdrawPanHolderName.trim() || holderName;

      if (!cleanPan || !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(cleanPan)) {
        setWithdrawing(false);
        showToast('error', 'Valid PAN Card Required', 'Kripya sahi 10-digit PAN Card Number dalein (e.g. ABCDE1234F).');
        return;
      }

      const summaryAccountInfo = withdrawMethod === 'upi'
        ? `UPI: ${cleanUpi} (${holderName}) | PAN: ${cleanPan}`
        : `Bank: ${cleanBankName}, A/C: ${cleanAcNum}, IFSC: ${cleanIfsc}, Holder: ${holderName} | PAN: ${cleanPan}`;

      const res = await api.requestPayout({
        userId,
        amount: amountNum,
        method: withdrawMethod,
        accountInfo: summaryAccountInfo,
        accountHolderName: holderName,
        bankName: withdrawMethod === 'bank_transfer' ? cleanBankName : undefined,
        accountNumber: withdrawMethod === 'bank_transfer' ? cleanAcNum : undefined,
        ifsc: withdrawMethod === 'bank_transfer' ? cleanIfsc : undefined,
        upiId: withdrawMethod === 'upi' ? cleanUpi : undefined,
        panNumber: cleanPan,
        panHolderName: cleanPanName,
      });

      if (res.success && res.data) {
        setWithdrawSuccessInfo(res.data);
        setWithdrawAmount('');
        showToast(
          'success',
          'Withdrawal Request Submitted!',
          `₹${amountNum.toFixed(2)} withdrawal request successfully recorded for ${holderName}. Admin approval ke baad turant credit ho jayega!`
        );

        // If backend returned updated monetization data, use it; otherwise refresh
        if (res.monetization) {
          setData(res.monetization);
          populateFields(res.monetization);
          if (onUpdate) onUpdate(res.monetization);
        } else {
          await fetchLiveMonetization(false);
        }
      } else {
        showToast('error', 'Withdrawal Failed', res.error || 'Could not process payout.');
      }
    } catch (err: any) {
      showToast('error', 'Error', err.message || 'Withdrawal processing failed.');
    } finally {
      setWithdrawing(false);
    }
  };

  const isMonetizationActive = data ? (data.isEnabled !== false && data.monetizationStatus !== 'disabled') : true;
  const currentWalletBalance = data?.walletBalance ?? 0;

  if (loading) {
    return (
      <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-center gap-3 text-xs text-slate-400">
        <div className="w-5 h-5 border-2 border-emerald-500/40 border-t-emerald-400 rounded-full animate-spin" />
        <span>Syncing live monetization data from Masti Video App...</span>
      </div>
    );
  }

  return (
    <div id={`monetize-card-${userId}`} className="space-y-3.5">
      {/* ---------------- LIVE STATUS & SYNC HEADER BAR ---------------- */}
      <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-800 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
          </span>
          <span className="font-bold text-white uppercase tracking-wider flex items-center gap-1">
            <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
            <span>Masti Video App • Live Sync Active</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-400 hidden sm:inline">
            Synced: <span className="font-mono text-slate-300">{lastSyncedTime}</span>
          </span>
          <button
            type="button"
            onClick={() => fetchLiveMonetization(false)}
            disabled={refreshing}
            className="p-1 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/60 text-slate-300 hover:text-white transition-all flex items-center gap-1 text-[10px] font-semibold cursor-pointer active:scale-95"
            title="Fetch latest wallet balance from server"
          >
            <RefreshCw className={`w-3 h-3 text-cyan-400 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        </div>
      </div>

      {/* ---------------- PRIMARY CONTROL CARD ---------------- */}
      <div className={`p-4 rounded-2xl border transition-all space-y-3.5 ${
        isMonetizationActive
          ? 'bg-gradient-to-br from-emerald-950/40 via-slate-950 to-slate-900 border-emerald-500/40 shadow-lg shadow-emerald-950/20'
          : 'bg-gradient-to-br from-rose-950/40 via-slate-950 to-slate-900 border-rose-500/40 shadow-lg shadow-rose-950/20'
      }`}>
        {/* Title & Status Badge */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isMonetizationActive
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
            }`}>
              {isMonetizationActive ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm sm:text-base font-bold text-white tracking-wide">
                  Creator Monetization
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider ${
                  isMonetizationActive
                    ? 'bg-emerald-500 text-slate-950 shadow-sm'
                    : 'bg-rose-500 text-white shadow-sm'
                }`}>
                  {isMonetizationActive ? 'Active' : 'Disabled'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-1">
                <div className="w-5 h-5 rounded-full overflow-hidden border border-purple-500/40 bg-slate-800 shrink-0 shadow-sm flex items-center justify-center text-[10px] font-bold text-white">
                  {userAvatar ? (
                    <img 
                      src={userAvatar} 
                      alt="DP" 
                      className="w-full h-full object-cover" 
                    />
                  ) : (
                    (userName || 'C').charAt(0).toUpperCase()
                  )}
                </div>
                <p className="text-[11px] text-slate-300 font-mono font-semibold">
                  User ID: <span className="text-purple-300">{userId}</span>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Informative Status Message */}
        <div className={`p-3 rounded-xl text-xs flex items-start gap-2.5 ${
          isMonetizationActive
            ? 'bg-emerald-950/60 border border-emerald-800/40 text-emerald-200'
            : 'bg-rose-950/60 border border-rose-800/40 text-rose-200'
        }`}>
          {isMonetizationActive ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <div className="text-[11px] leading-relaxed">
            {isMonetizationActive ? (
              <span>
                <strong className="font-bold text-emerald-300">Live Monetization Active:</strong> Video views on Masti Video App earn real ad revenue. Payouts can be withdrawn anytime to UPI.
              </span>
            ) : (
              <span>
                <strong className="font-bold text-rose-300">Monetization Disabled:</strong> Creator will <strong className="underline">NOT</strong> earn revenue from views. Withdrawals and payouts are locked on Masti Video App until enabled.
              </span>
            )}
          </div>
        </div>

        {/* Live Wallet Balance, Total Earnings & Views Summary RIGHT ON TOP */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Card 1: Live Available Wallet Balance */}
          <div className={`p-3.5 rounded-xl border space-y-1 transition-all ${
            isMonetizationActive
              ? 'bg-gradient-to-br from-emerald-950/60 via-slate-950 to-slate-900 border-emerald-500/40 shadow-md'
              : 'bg-slate-950 border-slate-800 opacity-90'
          }`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5" /> Live Wallet Balance
              </span>
              <span className={`px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase ${
                isMonetizationActive
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
              }`}>
                {isMonetizationActive ? 'Ready' : 'Disabled'}
              </span>
            </div>
            <div className="text-2xl font-black text-white font-mono tracking-tight flex items-center gap-0.5">
              <IndianRupee className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{currentWalletBalance.toFixed(2)}</span>
            </div>
            <p className="text-[10px] text-slate-400 truncate">
              {data?.bankDetails?.upiId ? `UPI: ${data.bankDetails.upiId}` : 'Live Wallet Earning'}
            </p>
          </div>

          {/* Card 2: Total Lifetime Earnings & 10k Rate */}
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-indigo-400" /> Total Earnings
            </span>
            <div className="text-2xl font-black text-indigo-300 font-mono tracking-tight flex items-center gap-0.5">
              <IndianRupee className="w-5 h-5 text-indigo-400 shrink-0" />
              <span>{(data?.totalEarnings ?? 0).toFixed(2)}</span>
            </div>
            <p className="text-[10px] text-cyan-300 font-mono truncate">
              10k Views Rate: ₹{((Number(data?.rpm ?? 1)) * 10).toFixed(2)}
            </p>
          </div>

          {/* Card 3: Monetized Views */}
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> Monetized Views
            </span>
            <div className="text-2xl font-black text-cyan-300 font-mono tracking-tight">
              {data?.monetizedViews?.toLocaleString() || '0'}
            </div>
            <p className="text-[10px] text-slate-400 truncate">
              Total Views: {data?.totalViews?.toLocaleString() || '0'}
            </p>
          </div>
        </div>

        {/* Display Bank/UPI Details for Admin */}
        {canControl && data?.bankDetails && (data.bankDetails.upiId || data.bankDetails.accountNumber) && (
          <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/20 text-xs">
            <h5 className="text-[10px] uppercase font-bold text-indigo-300 mb-1.5 flex items-center gap-1.5">
              <Building2 className="w-3 h-3" /> Registered Payment Details
            </h5>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-slate-300">
              {data.bankDetails.upiId && <p>UPI: {data.bankDetails.upiId}</p>}
              {data.bankDetails.accountNumber && <p>A/C: {data.bankDetails.accountNumber}</p>}
              {data.bankDetails.ifsc && <p>IFSC: {data.bankDetails.ifsc}</p>}
              {data.bankDetails.accountHolderName && <p>Holder: {data.bankDetails.accountHolderName}</p>}
            </div>
          </div>
        )}

        {/* ONLY ONE Easy Hinglish Earning Kam/Jyada & 10,000 Views Rate Panel */}
        {canControl && (
          <div className="space-y-3 pt-1">
            {/* Box 1: Earning Kam / Jyada Karein */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3">
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-emerald-400">Earning Kam / Jyada Karein</h4>
                <p className="text-xs text-slate-400">
                  Button dabate hi upar Wallet Earning turant kam ya jyada hokar save ho jayegi.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {[-100, -50, -10].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={saving || currentWalletBalance <= 0}
                    onClick={() => handleQuickAdjustBalance(amt)}
                    className="px-3 py-1.5 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-700/60 text-rose-200 text-xs font-bold font-mono cursor-pointer disabled:opacity-40 transition-colors"
                  >
                    -₹{Math.abs(amt)}
                  </button>
                ))}
                {[10, 50, 100, 500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={saving}
                    onClick={() => handleQuickAdjustBalance(amt)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-700/60 text-emerald-200 text-xs font-bold font-mono cursor-pointer disabled:opacity-40 transition-colors"
                  >
                    +₹{amt}
                  </button>
                ))}
              </div>

              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₹</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={customAdjustAmount}
                  onChange={(e) => setCustomAdjustAmount(e.target.value)}
                  placeholder="50"
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    const num = Math.abs(parseFloat(customAdjustAmount) || 0);
                    if (num > 0) handleQuickAdjustBalance(num);
                  }}
                  className="py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : '+ Badhao'}
                </button>
                <button
                  type="button"
                  disabled={saving || currentWalletBalance <= 0}
                  onClick={() => {
                    const num = Math.abs(parseFloat(customAdjustAmount) || 0);
                    if (num > 0) handleQuickAdjustBalance(-num);
                  }}
                  className="py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : '- Ghatao'}
                </button>
              </div>

              {savedBalanceMsg && (
                <div className="px-3 py-1.5 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{savedBalanceMsg}</span>
                </div>
              )}
            </div>

            {/* Box 2: 10,000 Views Par Kitna Paisa Dena Hai (₹) */}
            <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3">
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-cyan-400">10,000 Views Par Kitna Paisa Dena Hai (₹)</h4>
                <p className="text-xs text-slate-400">
                  Abhi set hai: Har 10,000 views par user ko{' '}
                  <strong className="text-cyan-300 font-mono">₹{((Number(data?.rpm ?? 1)) * 10).toFixed(2)}</strong> milenge.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₹</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={rate10kInput}
                    onFocus={() => { isRateEditingRef.current = true; }}
                    onChange={(e) => {
                      isRateEditingRef.current = true;
                      setRate10kInput(e.target.value);
                    }}
                    className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-sm focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave10kRate()}
                  className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Rate'}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {[10, 50, 100, 200, 500, 1000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      isRateEditingRef.current = false;
                      setRate10kInput(preset.toFixed(2));
                      handleSave10kRate(preset);
                    }}
                    className={`px-3 py-1 rounded-xl border text-xs font-bold font-mono cursor-pointer transition-colors disabled:opacity-40 ${
                      Math.round((Number(data?.rpm ?? 1)) * 10) === preset
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                  >
                    ₹{preset}
                  </button>
                ))}
              </div>

              {savedRateMsg && (
                <div className="px-3 py-1.5 rounded-lg bg-cyan-950/70 border border-cyan-500/40 text-cyan-300 text-xs font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{savedRateMsg}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {/* Toggle Enable / Disable */}
              <button
                type="button"
                disabled={saving}
                onClick={() => handleToggleMonetization(!isMonetizationActive)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-md active:scale-98 cursor-pointer ${
                  isMonetizationActive
                    ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-950/50'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-950/50'
                }`}
              >
                {saving ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : isMonetizationActive ? (
                  <XCircle className="w-4 h-4" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{saving ? 'Updating...' : isMonetizationActive ? 'Disable Monetization' : 'Enable Monetization'}</span>
              </button>

              {/* Withdraw Money from Masti Bash */}
              <button
                type="button"
                onClick={() => {
                  setShowWithdrawDrawer(!showWithdrawDrawer);
                  if (!withdrawAmount && currentWalletBalance > 0) {
                    setWithdrawAmount(String(currentWalletBalance));
                  }
                }}
                className="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-emerald-600 hover:from-amber-500 hover:to-emerald-500 text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-md shadow-emerald-950/30 active:scale-98 cursor-pointer"
              >
                <ArrowDownToLine className="w-4 h-4" />
                <span>{showWithdrawDrawer ? 'Hide Withdrawal' : 'Withdraw Funds (₹)'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ---------------- WITHDRAW FUNDS DRAWER / FORM ---------------- */}
      {showWithdrawDrawer && (
        <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 border border-emerald-500/40 shadow-xl space-y-4 animate-in fade-in duration-200">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <ArrowDownToLine className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-white">
                  Withdraw Funds from Masti Bash
                </h4>
                <p className="text-[10px] text-slate-400">
                  Transfers directly to creator UPI or bank account
                </p>
              </div>
            </div>

            <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-800/40">
              Available: ₹{currentWalletBalance.toFixed(2)}
            </span>
          </div>

          {!isMonetizationActive && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800/50 text-rose-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                Monetization is currently disabled. Please click <strong>"Enable Monetization"</strong> above before withdrawing funds.
              </span>
            </div>
          )}

          {withdrawSuccessInfo && (
            <div className="p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-600/50 text-emerald-200 text-xs space-y-1.5 animate-in fade-in">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <Check className="w-4 h-4 text-emerald-400" />
                <span>Withdrawal Completed Successfully!</span>
              </div>
              <p className="text-[11px] text-emerald-200/90 font-mono">
                Amount: ₹{withdrawSuccessInfo.amount.toFixed(2)} | Ref: {withdrawSuccessInfo.transactionRef}
              </p>
              <p className="text-[10px] text-slate-300">
                Account: {withdrawSuccessInfo.accountInfo} ({withdrawSuccessInfo.method.toUpperCase()})
              </p>
            </div>
          )}

          <form onSubmit={handleProcessWithdrawal} className="space-y-3.5">
            {/* Amount Input with Quick Presets */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold text-slate-300 uppercase">
                  Withdrawal Amount (₹)
                </label>
                <span className="text-[10px] text-slate-400">Minimum: ₹1.00</span>
              </div>

              <div className="relative">
                <IndianRupee className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  max={currentWalletBalance}
                  disabled={!isMonetizationActive || withdrawing}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  placeholder={`Max: ${currentWalletBalance.toFixed(2)}`}
                  className="w-full pl-9 pr-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-sm focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                  required
                />
              </div>

              {/* Quick Preset Buttons */}
              <div className="flex items-center gap-1.5 flex-wrap mt-2">
                {[10, 50, 100, 200].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={!isMonetizationActive || currentWalletBalance < preset}
                    onClick={() => setWithdrawAmount(String(preset))}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700 text-slate-300 text-[11px] font-mono cursor-pointer"
                  >
                    ₹{preset}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={!isMonetizationActive || currentWalletBalance <= 0}
                  onClick={() => setWithdrawAmount(String(currentWalletBalance))}
                  className="px-2.5 py-1 rounded-lg bg-emerald-950/70 hover:bg-emerald-900 border border-emerald-700/60 text-emerald-300 text-[11px] font-bold font-mono cursor-pointer"
                >
                  Withdraw All (₹{currentWalletBalance.toFixed(2)})
                </button>
              </div>
            </div>

            {/* Payout Method Selector */}
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                  Payout Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setWithdrawMethod('upi')}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      withdrawMethod === 'upi'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/30'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    <QrCode className="w-4 h-4" />
                    <span>⚡ UPI / QR Pay</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWithdrawMethod('bank_transfer')}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      withdrawMethod === 'bank_transfer'
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/30'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    <Building2 className="w-4 h-4" />
                    <span>🏦 Bank Transfer (NEFT / IMPS)</span>
                  </button>
                </div>
              </div>

              {/* Account Holder / Beneficiary Name */}
              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                  Account Holder / Beneficiary Name (Naam)
                </label>
                <input
                  type="text"
                  disabled={!isMonetizationActive || withdrawing}
                  value={withdrawAccountHolderName}
                  onChange={(e) => setWithdrawAccountHolderName(e.target.value)}
                  placeholder="e.g. Raj Kali Kumar"
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                  required
                />
              </div>

              {/* Conditional Inputs based on Method */}
              {withdrawMethod === 'upi' ? (
                <div className="space-y-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                      UPI ID (GPay / PhonePe / Paytm / BHIM)
                    </label>
                    <input
                      type="text"
                      disabled={!isMonetizationActive || withdrawing}
                      value={withdrawUpiId}
                      onChange={(e) => setWithdrawUpiId(e.target.value)}
                      placeholder="e.g. rajkali@oksbi ya 9876543210@paytm"
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                      required
                    />
                  </div>
                  {/* Quick UPI Handle suggestions */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] text-slate-400">Quick suggestions:</span>
                    {['@oksbi', '@paytm', '@ybl', '@okhdfcbank', '@axl'].map((handle) => (
                      <button
                        key={handle}
                        type="button"
                        onClick={() => {
                          const base = withdrawUpiId.includes('@') ? withdrawUpiId.split('@')[0] : withdrawUpiId;
                          setWithdrawUpiId((base || 'rajkali') + handle);
                        }}
                        className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-[10px] text-emerald-400 border border-slate-800 font-mono"
                      >
                        {handle}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {/* Bank Name */}
                  <div>
                    <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                      Bank Name (Bank Ka Naam)
                    </label>
                    <input
                      type="text"
                      disabled={!isMonetizationActive || withdrawing}
                      value={withdrawBankName}
                      onChange={(e) => setWithdrawBankName(e.target.value)}
                      placeholder="e.g. State Bank of India, HDFC Bank, ICICI Bank"
                      className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                      required
                    />
                    <div className="flex items-center gap-1.5 flex-wrap mt-1">
                      {['SBI', 'HDFC Bank', 'ICICI Bank', 'Punjab National Bank', 'Bank of Baroda'].map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setWithdrawBankName(b)}
                          className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-[10px] text-indigo-300 border border-slate-800"
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Account Number & IFSC */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                        Bank Account Number
                      </label>
                      <input
                        type="text"
                        disabled={!isMonetizationActive || withdrawing}
                        value={withdrawAccountNumber}
                        onChange={(e) => setWithdrawAccountNumber(e.target.value.replace(/\s+/g, ''))}
                        placeholder="e.g. 39402560911"
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                        required
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                        IFSC Code (FCI / IFSC)
                      </label>
                      <input
                        type="text"
                        disabled={!isMonetizationActive || withdrawing}
                        value={withdrawIfsc}
                        onChange={(e) => setWithdrawIfsc(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                        placeholder="e.g. SBIN0007892"
                        maxLength={11}
                        className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-mono text-xs uppercase focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                        required
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* PAN Card KYC Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-800/60">
                <div>
                  <label className="text-[11px] font-bold text-amber-300 uppercase block mb-1">
                    PAN Card Number (Avashyak)
                  </label>
                  <input
                    type="text"
                    disabled={!isMonetizationActive || withdrawing}
                    value={withdrawPanNumber}
                    onChange={(e) => setWithdrawPanNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10))}
                    placeholder="e.g. ABCDE1234F"
                    maxLength={10}
                    className="w-full px-3 py-2 bg-slate-900 border border-amber-500/40 rounded-xl text-amber-200 font-mono text-xs uppercase focus:outline-none focus:border-amber-400 disabled:opacity-50"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-300 uppercase block mb-1">
                    PAN Card Holder Name
                  </label>
                  <input
                    type="text"
                    disabled={!isMonetizationActive || withdrawing}
                    value={withdrawPanHolderName}
                    onChange={(e) => setWithdrawPanHolderName(e.target.value)}
                    placeholder="Name as on PAN Card"
                    className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Review Summary Box */}
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                  Withdrawal Summary Preview
                </span>
                <div className="flex items-center justify-between text-slate-300">
                  <span>Amount:</span>
                  <span className="font-bold text-emerald-400 font-mono">
                    ₹{(parseFloat(withdrawAmount) || 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>Beneficiary Name:</span>
                  <span className="font-bold text-white">
                    {withdrawAccountHolderName.trim() || userName || 'Masti Creator'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-300">
                  <span>PAN Card:</span>
                  <span className="font-mono font-bold text-amber-300">
                    {withdrawPanNumber.trim().toUpperCase() || 'Required'}
                    {withdrawPanHolderName.trim() ? ` (${withdrawPanHolderName.trim()})` : ''}
                  </span>
                </div>
                {withdrawMethod === 'upi' ? (
                  <div className="flex items-center justify-between text-slate-300">
                    <span>UPI ID:</span>
                    <span className="font-mono text-violet-300">
                      {withdrawUpiId.trim() || 'Not set'}
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-slate-300">
                      <span>Bank:</span>
                      <span className="text-white">
                        {withdrawBankName.trim() || 'Bank Transfer'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-300">
                      <span>A/C & IFSC:</span>
                      <span className="font-mono text-cyan-300">
                        {withdrawAccountNumber.trim() || '---'} ({withdrawIfsc.trim().toUpperCase() || '---'})
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => setShowWithdrawDrawer(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Close
              </button>

              <button
                type="submit"
                disabled={!isMonetizationActive || withdrawing || currentWalletBalance < 1}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition-all flex items-center gap-2 shadow-lg shadow-emerald-950/50 cursor-pointer"
              >
                {withdrawing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Processing Payout...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>Confirm & Withdraw Funds</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}


      {/* ---------------- LIVE PAYOUT & WITHDRAWAL HISTORY ---------------- */}
      <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <History className="w-4 h-4 text-cyan-400" />
            <span>Withdrawal & Payout History</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono">
            {data?.payouts?.length || 0} Transactions
          </span>
        </div>

        {data?.payouts && data.payouts.length > 0 ? (
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {data.payouts.map((p) => (
              <div
                key={p.id}
                className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs hover:border-slate-700 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-emerald-400">
                      ₹{p.amount.toFixed(2)}
                    </span>
                    <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-emerald-500/20 text-emerald-300">
                      {p.status}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 truncate">
                      Ref: {p.transactionRef}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-400 truncate mt-0.5">
                    To: {p.accountInfo} {p.panNumber ? `• PAN: ${p.panNumber}` : ''} • {formatDate(p.createdAt)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono uppercase">
                    {p.method}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-3 px-2 rounded-lg bg-slate-900/50 border border-dashed border-slate-800 text-center">
            <p className="text-xs text-slate-400">
              No previous withdrawals yet.
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              Available wallet balance (₹{currentWalletBalance.toFixed(2)}) is ready for instant withdrawal.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
