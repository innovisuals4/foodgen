import { useEffect, useState } from 'react';
import { Check, CreditCard, Printer, ShieldCheck, X } from 'lucide-react';
import { api } from '../lib/api';
import { RevealSection } from './RevealSection';
import type { PaymentReceipt, PlanId, Subscription, SubscriptionPlan, User } from '../types';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
    };
  }
}

interface SubscriptionAndCheckoutSectionProps {
  user: User | null;
  subscription: Subscription | null;
  onSubscriptionChange: (sub: Subscription | null) => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

type CheckoutStatus = 'idle' | 'creating_order' | 'checkout_open' | 'verifying' | 'paid' | 'pending' | 'failed' | 'cancelled';

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function SubscriptionAndCheckoutSection({
  user,
  subscription,
  onSubscriptionChange,
  onOpenAuth,
}: SubscriptionAndCheckoutSectionProps) {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>('monthly');
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [plansLoading, setPlansLoading] = useState(true);
  const [checkoutStatus, setCheckoutStatus] = useState<CheckoutStatus>('idle');
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<PaymentReceipt[]>([]);
  const [subBusy, setSubBusy] = useState(false);
  const [sandboxOrder, setSandboxOrder] = useState<{
    orderId: string;
    amountPaise: number;
    receiptNumber: string;
    planName: string;
  } | null>(null);
  const [sandboxMethod, setSandboxMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');

  useEffect(() => {
    let cancelled = false;
    api
      .getPlans()
      .then((res) => {
        if (!cancelled) {
          setPlans(res.plans);
          setRazorpayConfigured(res.razorpayConfigured);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPlansLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setReceipts([]);
      return;
    }
    api
      .getReceipts()
      .then((res) => setReceipts(res.receipts))
      .catch(() => {});
  }, [user, subscription]);

  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0] ?? null;

  const handleRazorpayCheckout = async () => {
    if (!user) {
      onOpenAuth('register');
      return;
    }
    if (!activePlan) return;

    setCheckoutStatus('creating_order');
    setCheckoutMessage(null);

    try {
      const order = await api.createRazorpayOrder(activePlan.id);

      if (order.sandboxMode || !order.keyId) {
        setCheckoutStatus('checkout_open');
        setSandboxOrder({
          orderId: order.orderId,
          amountPaise: order.amountPaise,
          receiptNumber: order.receiptNumber,
          planName: order.plan.name,
        });
        return;
      }

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        setCheckoutStatus('failed');
        setCheckoutMessage('Unable to load Razorpay Checkout script. Check your network connection and retry.');
        return;
      }

      setCheckoutStatus('checkout_open');
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'FOODGEN',
        description: `${order.plan.name} (${order.plan.durationDays} days)`,
        order_id: order.orderId,
        prefill: {
          name: user.name,
          email: user.email,
        },
        theme: {
          color: '#D48B28',
        },
        modal: {
          ondismiss: () => {
            api
              .recordPaymentOutcome({
                razorpay_order_id: order.orderId,
                status: 'cancelled',
                reason: 'Checkout closed before completing payment.',
              })
              .then(() => api.getReceipts().then((r) => setReceipts(r.receipts)))
              .catch(() => {});
            setCheckoutStatus('cancelled');
            setCheckoutMessage('Checkout was cancelled. Your subscription remains unchanged.');
          },
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setCheckoutStatus('verifying');
          setCheckoutMessage('Verifying payment signature with server...');
          try {
            const verification = await api.verifyRazorpayPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (verification.status === 'pending') {
              setCheckoutStatus('pending');
              setCheckoutMessage(
                verification.message ||
                  'Payment pending bank confirmation. Subscription will activate once captured.'
              );
            } else if (verification.verified && verification.subscription) {
              onSubscriptionChange(verification.subscription);
              setCheckoutStatus('paid');
              setCheckoutMessage('Payment verified and FoodGen AI subscription activated.');
            }
            const refreshed = await api.getReceipts();
            setReceipts(refreshed.receipts);
          } catch (err) {
            setCheckoutStatus('failed');
            setCheckoutMessage(err instanceof Error ? err.message : 'Server payment verification failed.');
          }
        },
      });

      rzp.on('payment.failed', (failure) => {
        const reason = failure.error?.description || 'Payment failed at gateway.';
        api
          .recordPaymentOutcome({
            razorpay_order_id: order.orderId,
            status: 'failed',
            reason,
          })
          .then(() => api.getReceipts().then((r) => setReceipts(r.receipts)))
          .catch(() => {});
        setCheckoutStatus('failed');
        setCheckoutMessage(reason);
      });

      rzp.open();
    } catch (err) {
      setCheckoutStatus('failed');
      setCheckoutMessage(err instanceof Error ? err.message : 'Unable to start Razorpay checkout.');
    }
  };

  const handleSandboxOutcome = async (outcome: 'paid' | 'failed' | 'cancelled') => {
    if (!sandboxOrder) return;
    const currentOrder = sandboxOrder;
    setSandboxOrder(null);

    if (outcome === 'cancelled') {
      await api
        .recordPaymentOutcome({
          razorpay_order_id: currentOrder.orderId,
          status: 'cancelled',
          reason: 'Sandbox checkout closed before completing payment.',
        })
        .catch(() => {});
      const refreshed = await api.getReceipts().catch(() => ({ receipts }));
      setReceipts(refreshed.receipts);
      setCheckoutStatus('cancelled');
      setCheckoutMessage('Checkout was cancelled. Your subscription remains unchanged.');
      return;
    }

    setCheckoutStatus('verifying');
    setCheckoutMessage('Confirming sandbox payment on server...');
    try {
      const verification = await api.verifyRazorpayPayment({
        razorpay_order_id: currentOrder.orderId,
        method: sandboxMethod,
        outcome,
      });
      if (verification.verified && verification.subscription) {
        onSubscriptionChange(verification.subscription);
        setCheckoutStatus('paid');
        setCheckoutMessage('Sandbox payment verified and FoodGen AI subscription activated.');
      }
      const refreshed = await api.getReceipts();
      setReceipts(refreshed.receipts);
    } catch (err) {
      setCheckoutStatus('failed');
      setCheckoutMessage(err instanceof Error ? err.message : 'Sandbox payment declined.');
      const refreshed = await api.getReceipts().catch(() => ({ receipts }));
      setReceipts(refreshed.receipts);
    }
  };

  const handleCancelRenewal = async () => {
    setSubBusy(true);
    try {
      const res = await api.cancelSubscription();
      onSubscriptionChange(res.subscription);
    } catch (err) {
      setCheckoutMessage(err instanceof Error ? err.message : 'Unable to cancel renewal.');
    } finally {
      setSubBusy(false);
    }
  };

  const handleResumeRenewal = async () => {
    setSubBusy(true);
    try {
      const res = await api.resumeSubscription();
      onSubscriptionChange(res.subscription);
    } catch (err) {
      setCheckoutMessage(err instanceof Error ? err.message : 'Unable to resume renewal.');
    } finally {
      setSubBusy(false);
    }
  };

  const formatInr = (amountPaise: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amountPaise / 100);

  return (
    <>
      {/* SCREEN 5 — SUBSCRIPTION PLANS */}
      <section id="pricing" className="border-t border-[#DCD8CE] bg-[#EFECE6] py-20 lg:py-24">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <RevealSection>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <span className="inline-block rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-3 py-1 fg-text-body font-medium text-[#161618]">
                  FoodGen AI Subscription
                </span>
                <h2 className="mt-4 fg-text-display text-[#161618]">
                  Your personal AI chef, ready to turn available ingredients into guided cooking experiences.
                </h2>
              </div>

              <div className="max-w-md rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-4 fg-text-body text-[#161618]">
                Subscription provides access to FoodGen AI software, ingredient checking, and machine cooking control. The physical FoodGen machine hardware is not included.
              </div>
            </div>
          </RevealSection>

          {/* Billing Cycle Selector */}
          <div className="mt-10 flex items-center justify-start">
            <div className="inline-flex gap-2 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-1">
              <button
                type="button"
                onClick={() => setSelectedPlanId('monthly')}
                className={`min-h-[44px] rounded-lg px-5 py-2 fg-text-body font-semibold transition-all duration-150 active:translate-y-px active:scale-[0.985] whitespace-nowrap ${
                  selectedPlanId === 'monthly'
                    ? 'bg-[#161618] text-[#F7F6F3]'
                    : 'text-[#4E4E54] hover:text-[#161618]'
                }`}
              >
                Monthly Plan
              </button>
              <button
                type="button"
                onClick={() => setSelectedPlanId('annual')}
                className={`min-h-[44px] rounded-lg px-5 py-2 fg-text-body font-semibold transition-all duration-150 active:translate-y-px active:scale-[0.985] whitespace-nowrap ${
                  selectedPlanId === 'annual'
                    ? 'bg-[#161618] text-[#F7F6F3]'
                    : 'text-[#4E4E54] hover:text-[#161618]'
                }`}
              >
                Annual Plan
              </button>
            </div>
          </div>

          {plansLoading ? (
            <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
              <div className="h-96 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF]" />
              <div className="h-96 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF]" />
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
              {plans.map((plan) => {
                const isSelected = plan.id === selectedPlanId;
                return (
                  <article
                    key={plan.id}
                    className={`flex flex-col justify-between rounded-lg border p-6 sm:p-8 ${
                      isSelected ? 'border-[#9A5B0E] bg-[#FFFFFF]' : 'border-[#DCD8CE] bg-[#F7F6F3]'
                    }`}
                  >
                    <div>
                      <h3 className="fg-text-heading text-[#161618]">{plan.name}</h3>
                      <p className="mt-2 fg-text-body text-[#4E4E54]">{plan.audience}</p>

                      <div className="mt-6 flex items-baseline gap-3 border-y border-[#DCD8CE] py-6">
                        <span className="fg-text-display text-[#161618]">
                          {formatInr(plan.amountPaise)}
                        </span>
                        <span className="fg-text-body text-[#4E4E54]">
                          {plan.billingCycle} · {plan.durationDays} days
                        </span>
                      </div>

                      <ul className="mt-6 space-y-3">
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-3 fg-text-body text-[#161618]">
                            <Check className="mt-1 h-5 w-5 text-[#15803D] shrink-0" aria-hidden="true" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>

                      <p className="mt-6 rounded-lg border border-[#DCD8CE] bg-[#EFECE6] p-4 fg-text-body text-[#4E4E54]">
                        {plan.cancellationTerms}
                      </p>
                    </div>

                    <div className="mt-8">
                      <a
                        href="#checkout"
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`inline-flex min-h-[48px] w-full items-center justify-center rounded-lg px-6 py-3 fg-text-body font-semibold transition-all duration-150 active:translate-y-px active:scale-[0.985] ${
                          isSelected
                            ? 'bg-[#D48B28] text-[#161618] hover:bg-[#BF791B]'
                            : 'border border-[#161618] bg-[#FFFFFF] text-[#161618] hover:bg-[#EFECE6]'
                        }`}
                      >
                        {isSelected ? 'Continue to Checkout' : `Select ${plan.name}`}
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* SCREEN 6 — SECURE PAYMENT AND CHECKOUT */}
      <section id="checkout" className="border-t border-[#DCD8CE] bg-[#F7F6F3] py-20 lg:py-24">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
          <RevealSection>
            <div className="max-w-2xl">
              <span className="inline-block rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-3 py-1 fg-text-body font-medium text-[#161618]">
                Secure Razorpay Checkout
              </span>
              <h2 className="mt-4 fg-text-display text-[#161618]">
                Activate your FoodGen AI subscription.
              </h2>
              <p className="mt-4 fg-text-body text-[#4E4E54]">
                Payments are processed in INR via Razorpay supporting UPI, credit and debit cards, and netbanking. Subscriptions activate only after server-side signature and capture verification.
              </p>
            </div>
          </RevealSection>

          <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Checkout Card */}
            <div className="rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8 lg:col-span-7">
              <div className="flex items-center justify-between gap-4 border-b border-[#DCD8CE] pb-4">
                <h3 className="fg-text-heading text-[#161618]">Order Summary</h3>
                <ShieldCheck className="h-6 w-6 text-[#15803D]" aria-hidden="true" />
              </div>

              {activePlan && (
                <div className="mt-6 space-y-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <div>
                      <p className="fg-text-heading text-[#161618]">{activePlan.name}</p>
                      <p className="fg-text-body text-[#4E4E54]">
                        AI software access for {activePlan.durationDays} days · Hardware excluded
                      </p>
                    </div>
                    <p className="fg-text-display text-[#161618]">
                      {formatInr(activePlan.amountPaise)}
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4 fg-text-body text-[#4E4E54]">
                    Supported Indian payment methods: UPI (GPay, PhonePe, Paytm, BHIM), Visa, Mastercard, RuPay, and Netbanking via Razorpay.
                  </div>

                  {!razorpayConfigured && (
                    <div className="rounded-lg border border-[#DCD8CE] bg-[#EFECE6] p-4 fg-text-body text-[#161618]">
                      Project Sandbox Checkout is active (no Razorpay credentials needed). Test UPI, Card, or Netbanking checkout below to activate your subscription immediately—or add Razorpay keys in Settings &gt; Secrets anytime for live payments.
                    </div>
                  )}

                  {checkoutMessage && (
                    <div
                      role="status"
                      className={`rounded-lg border p-4 fg-text-body ${
                        checkoutStatus === 'paid'
                          ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                          : checkoutStatus === 'failed'
                            ? 'border-[#991B1B] bg-[#FEF2F2] text-[#991B1B]'
                            : 'border-[#9A5B0E] bg-[#FFFBEB] text-[#161618]'
                      }`}
                    >
                      {checkoutMessage}
                    </div>
                  )}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleRazorpayCheckout}
                      disabled={checkoutStatus === 'creating_order' || checkoutStatus === 'verifying'}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-3 rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] disabled:opacity-60"
                    >
                      <CreditCard className="h-5 w-5" aria-hidden="true" />
                      <span>
                        {!user
                          ? 'Sign In to Subscribe'
                          : checkoutStatus === 'creating_order'
                            ? 'Creating Order...'
                            : checkoutStatus === 'verifying'
                              ? 'Verifying Payment...'
                              : razorpayConfigured
                                ? `Pay ${formatInr(activePlan.amountPaise)} with Razorpay`
                                : `Pay ${formatInr(activePlan.amountPaise)} (Sandbox Checkout)`}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Subscription Status & Receipts Management */}
            <div className="flex flex-col justify-between rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8 lg:col-span-5">
              <div>
                <h3 className="fg-text-heading text-[#161618]">Subscription &amp; Billing</h3>

                {!user ? (
                  <p className="mt-4 fg-text-body text-[#4E4E54]">
                    Sign in to view your active subscription status, renewal schedule, and Razorpay payment receipts.
                  </p>
                ) : subscription && subscription.status === 'active' ? (
                  <div className="mt-4 space-y-4">
                    <div className="rounded-lg border border-[#15803D] bg-[#F0FDF4] p-4">
                      <p className="fg-text-body font-semibold text-[#15803D]">
                        Active · {subscription.plan_id === 'annual' ? 'FoodGen AI Annual' : 'FoodGen AI Monthly'}
                      </p>
                      <p className="mt-1 fg-text-body text-[#161618]">
                        Valid until{' '}
                        <span className="font-mono-tabular">
                          {subscription.current_period_end
                            ? new Date(subscription.current_period_end).toLocaleDateString('en-IN')
                            : 'Active'}
                        </span>
                      </p>
                      <p className="mt-1 fg-text-body text-[#4E4E54]">
                        {subscription.cancel_at_period_end
                          ? 'Auto-renewal cancelled. Access continues until period end.'
                          : 'Auto-renewal active.'}
                      </p>
                    </div>

                    {subscription.cancel_at_period_end ? (
                      <button
                        type="button"
                        disabled={subBusy}
                        onClick={handleResumeRenewal}
                        className="min-h-[44px] w-full rounded-lg border border-[#161618] bg-[#FFFFFF] px-4 py-2 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#EFECE6] active:translate-y-px active:scale-[0.985]"
                      >
                        Resume Auto-Renewal
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={subBusy}
                        onClick={handleCancelRenewal}
                        className="min-h-[44px] w-full rounded-lg border border-[#991B1B] bg-[#FFFFFF] px-4 py-2 fg-text-body font-semibold text-[#991B1B] transition-all duration-150 hover:bg-[#FEF2F2] active:translate-y-px active:scale-[0.985]"
                      >
                        Cancel Subscription Renewal
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="mt-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4 fg-text-body text-[#4E4E54]">
                    No active subscription on this account yet. Complete verified checkout to activate FoodGen AI.
                  </p>
                )}

                {user && receipts.length > 0 && (
                  <div className="mt-6 border-t border-[#DCD8CE] pt-6">
                    <div className="flex items-center justify-between gap-2">
                      <p className="fg-text-body font-semibold text-[#161618]">Payment Receipts</p>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-2 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-3 py-1 fg-text-body text-[#161618] transition-all duration-150 hover:border-[#161618] active:translate-y-px active:scale-[0.985]"
                      >
                        <Printer className="h-4 w-4" aria-hidden="true" />
                        <span>Print</span>
                      </button>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {receipts.slice(0, 5).map((r) => (
                        <li
                          key={r.id}
                          className="rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-3 fg-text-body"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular font-semibold text-[#161618]">
                              {r.receipt_number}
                            </span>
                            <span className="font-mono-tabular text-[#161618]">
                              {formatInr(r.amount_paise)}
                            </span>
                          </div>
                          <p className="mt-1 fg-text-body text-[#4E4E54]">
                            Status: {r.status} {r.method ? `· ${r.method}` : ''}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {sandboxOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#161618]/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sandbox-checkout-title"
        >
          <div className="w-full max-w-md rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 border-b border-[#DCD8CE] pb-4">
              <h3 id="sandbox-checkout-title" className="fg-text-heading text-[#161618]">
                Project Sandbox Checkout
              </h3>
              <button
                type="button"
                onClick={() => handleSandboxOutcome('cancelled')}
                aria-label="Cancel sandbox checkout"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] text-[#161618] transition-all duration-150 hover:border-[#161618] active:translate-y-px active:scale-[0.985]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4">
              <p className="fg-text-body text-[#4E4E54]">{sandboxOrder.planName}</p>
              <p className="mt-1 fg-text-display text-[#161618]">
                {formatInr(sandboxOrder.amountPaise)}
              </p>
              <p className="mt-1 font-mono-tabular fg-text-body text-[#4E4E54]">
                Receipt {sandboxOrder.receiptNumber}
              </p>
            </div>

            <div className="mt-6">
              <p className="fg-text-body font-semibold text-[#161618]">Select Payment Method</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['upi', 'card', 'netbanking'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setSandboxMethod(method)}
                    className={`min-h-[44px] rounded-lg border px-3 py-2 fg-text-body font-medium transition-all duration-150 active:translate-y-px active:scale-[0.985] ${
                      sandboxMethod === method
                        ? 'border-[#9A5B0E] bg-[#EFECE6] text-[#161618]'
                        : 'border-[#DCD8CE] bg-[#FFFFFF] text-[#4E4E54]'
                    }`}
                  >
                    {method === 'upi' ? 'UPI' : method === 'card' ? 'Card' : 'Netbanking'}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-6 space-y-3">
              <button
                type="button"
                onClick={() => handleSandboxOutcome('paid')}
                className="min-h-[48px] w-full rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985]"
              >
                Complete Sandbox Payment
              </button>
              <button
                type="button"
                onClick={() => handleSandboxOutcome('failed')}
                className="min-h-[44px] w-full rounded-lg border border-[#991B1B] bg-[#FFFFFF] px-4 py-2 fg-text-body font-semibold text-[#991B1B] transition-all duration-150 hover:bg-[#FEF2F2] active:translate-y-px active:scale-[0.985]"
              >
                Test Declined Payment
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
