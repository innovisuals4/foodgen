import { useEffect, useState, type FormEvent } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X, CheckCircle2 } from 'lucide-react';
import { api } from '../lib/api';
import { RevealSection } from './RevealSection';
import type { StoreOrder, StoreProduct, User } from '../types';

interface StoreSectionProps {
  user: User | null;
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

interface CartEntry {
  product: StoreProduct;
  quantity: number;
}

export function StoreSection({ user, onOpenAuth }: StoreSectionProps) {
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartEntry[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Shipping form
  const [shippingName, setShippingName] = useState('');
  const [shippingPhone, setShippingPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [shippingPostalCode, setShippingPostalCode] = useState('');

  // Store checkout state
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<StoreOrder | null>(null);
  const [sandboxStoreOrder, setSandboxStoreOrder] = useState<{
    orderId: string;
    totalPaise: number;
    receiptNumber: string;
  } | null>(null);
  const [sandboxMethod, setSandboxMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');

  const fetchProducts = () => {
    api
      .getStoreProducts()
      .then((res) => {
        setProducts(res.products);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load store inventory.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  useEffect(() => {
    if (!user) {
      setOrders([]);
      return;
    }
    setShippingName((prev) => prev || user.name);
    api
      .getStoreOrders()
      .then((res) => setOrders(res.orders))
      .catch(() => {});
  }, [user]);

  const formatInr = (paise: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(paise / 100);

  const addToBag = (product: StoreProduct) => {
    if (product.stock_count <= 0) return;
    setConfirmedOrder(null);
    setCheckoutError(null);
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        const nextQty = Math.min(product.stock_count, existing.quantity + 1);
        return prev.map((c) => (c.product.id === product.id ? { ...c, quantity: nextQty } : c));
      }
      return [...prev, { product, quantity: 1 }];
    });
    setDrawerOpen(true);
  };

  const updateCartQty = (productId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          const next = c.quantity + delta;
          if (next <= 0) return null;
          return { ...c, quantity: Math.min(c.product.stock_count, next) };
        })
        .filter((x): x is CartEntry => x !== null)
    );
  };

  const removeFromBag = (productId: number) => {
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  };

  const bagCount = cart.reduce((acc, c) => acc + c.quantity, 0);
  const bagSubtotalPaise = cart.reduce((acc, c) => acc + c.product.price_paise * c.quantity, 0);

  const handleCheckoutSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onOpenAuth('register');
      return;
    }
    if (cart.length === 0) return;

    setCheckoutBusy(true);
    setCheckoutError(null);

    try {
      const order = await api.createStoreOrder({
        items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
        shippingName,
        shippingPhone,
        shippingAddress,
        shippingPostalCode,
      });

      if (order.sandboxMode || !order.keyId) {
        setSandboxStoreOrder({
          orderId: order.orderId,
          totalPaise: order.totalPaise,
          receiptNumber: order.receiptNumber,
        });
        setCheckoutBusy(false);
        return;
      }

      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://checkout.razorpay.com/v1/checkout.js';
          script.async = true;
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Unable to load Razorpay Checkout.'));
          document.body.appendChild(script);
        });
      }

      if (!window.Razorpay) {
        throw new Error('Razorpay Checkout is unavailable.');
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.totalPaise,
        currency: order.currency,
        name: 'FOODGEN Hardware Store',
        description: `Hardware Order ${order.receiptNumber}`,
        order_id: order.orderId,
        prefill: { name: shippingName, email: user.email, contact: shippingPhone },
        theme: { color: '#D48B28' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verified = await api.verifyStoreOrder({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            setConfirmedOrder(verified.order);
            setCart([]);
            fetchProducts();
            const refreshedOrders = await api.getStoreOrders();
            setOrders(refreshedOrders.orders);
          } catch (err) {
            setCheckoutError(err instanceof Error ? err.message : 'Order verification failed.');
          } finally {
            setCheckoutBusy(false);
          }
        },
      });
      rzp.on('payment.failed', (failure) => {
        setCheckoutError(failure.error?.description || 'Payment failed.');
        setCheckoutBusy(false);
      });
      rzp.open();
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to start hardware checkout.');
      setCheckoutBusy(false);
    }
  };

  const handleSandboxStoreOutcome = async (outcome: 'paid' | 'failed' | 'cancelled') => {
    if (!sandboxStoreOrder) return;
    const current = sandboxStoreOrder;
    setSandboxStoreOrder(null);
    setCheckoutBusy(true);
    setCheckoutError(null);

    try {
      const res = await api.verifyStoreOrder({
        razorpay_order_id: current.orderId,
        method: sandboxMethod,
        outcome,
      });
      if (res.verified) {
        setConfirmedOrder(res.order);
        setCart([]);
        fetchProducts();
        const refreshedOrders = await api.getStoreOrders();
        setOrders(refreshedOrders.orders);
      }
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Checkout was not completed.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const flagship = products.find((p) => p.slug === 'foodgen-mark-i') ?? products[0] ?? null;

  return (
    <section id="store" className="border-t border-[#DCD8CE] bg-[#F7F6F3] py-20 lg:py-24">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <RevealSection>
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <span className="inline-block rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-3 py-1 fg-text-body font-medium text-[#161618]">
                FoodGen Hardware Store
              </span>
              <h2 className="mt-4 fg-text-display text-[#161618]">
                FOODGEN Mark I &amp; Machine Modules.
              </h2>
              <p className="mt-4 fg-text-body text-[#4E4E54]">
                Reserve and order the flagship FOODGEN Mark I personal AI chef machine and genuine spare cooking modules directly from our hardware inventory.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-[48px] items-center gap-3 rounded-lg border border-[#161618] bg-[#FFFFFF] px-5 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#EFECE6] active:translate-y-px active:scale-[0.985] whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              <span>Machine Bag ({bagCount})</span>
            </button>
          </div>
        </RevealSection>

        {error && (
          <div role="alert" className="mt-8 rounded-lg border border-[#991B1B] bg-[#FEF2F2] p-4 fg-text-body text-[#991B1B]">
            {error}
          </div>
        )}

        {/* Flagship Highlight Banner for FOODGEN Mark I */}
        {flagship && (
          <div className="mt-10 grid grid-cols-1 items-stretch gap-8 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8 lg:grid-cols-12">
            <div className="overflow-hidden rounded-lg border border-[#DCD8CE] bg-[#161618] lg:col-span-7">
              <img
                src={flagship.image_url}
                alt="FOODGEN Mark I personal AI chef machine"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-col justify-between lg:col-span-5">
              <div>
                <p className="fg-text-body font-medium text-[#4E4E54]">
                  {flagship.category} · {flagship.stock_count} Units Stored
                </p>
                <h3 className="mt-2 fg-text-heading text-[#161618]">{flagship.name}</h3>
                <p className="mt-3 fg-text-body text-[#4E4E54]">{flagship.description}</p>
                <p className="mt-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4 fg-text-body text-[#161618]">
                  {flagship.specs}
                </p>
              </div>
              <div className="mt-6 border-t border-[#DCD8CE] pt-6">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="fg-text-display text-[#161618]">
                    {formatInr(flagship.price_paise)}
                  </span>
                  <span className="fg-text-body text-[#4E4E54]">AI subscription sold separately</span>
                </div>
                <button
                  type="button"
                  disabled={flagship.stock_count <= 0}
                  onClick={() => addToBag(flagship)}
                  className="mt-4 min-h-[48px] w-full rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] disabled:opacity-50"
                >
                  {flagship.stock_count > 0 ? 'Add FOODGEN Mark I to Bag' : 'Out of Stock'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3-Column Storefront Grid */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
            <div className="h-96 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF]" />
            <div className="h-96 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF]" />
            <div className="h-96 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF]" />
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-3">
            {products.map((product) => (
              <article
                key={product.id}
                className="flex flex-col justify-between overflow-hidden rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div>
                  <div className="aspect-[4/3] w-full bg-[#161618]">
                    <img
                      src={product.image_url}
                      alt={product.name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="p-6">
                    <p className="fg-text-body text-[#4E4E54]">
                      {product.category} · <span className="font-mono-tabular">{product.stock_count} in stock</span>
                    </p>
                    <h3 className="mt-2 fg-text-heading text-[#161618]">{product.name}</h3>
                    <p className="mt-2 fg-text-body text-[#4E4E54]">{product.description}</p>
                  </div>
                </div>

                <div className="border-t border-[#DCD8CE] p-6">
                  <div className="flex items-center justify-between gap-4">
                    <span className="fg-text-heading font-mono-tabular text-[#161618]">
                      {formatInr(product.price_paise)}
                    </span>
                    <button
                      type="button"
                      disabled={product.stock_count <= 0}
                      onClick={() => addToBag(product)}
                      className="min-h-[44px] rounded-lg border border-[#161618] bg-[#FFFFFF] px-4 py-2 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#EFECE6] active:translate-y-px active:scale-[0.985] disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {product.stock_count > 0 ? 'Add to Bag' : 'Sold Out'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Recent Hardware Orders for Signed-In Users */}
        {user && orders.length > 0 && (
          <div className="mt-10 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8">
            <h3 className="fg-text-heading text-[#161618]">Your Hardware Store Orders</h3>
            <div className="mt-4 space-y-3">
              {orders.slice(0, 5).map((ord) => {
                const parsedItems = JSON.parse(ord.items_json) as Array<{ name: string; quantity: number }>;
                return (
                  <div
                    key={ord.id}
                    className="flex flex-col gap-2 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-mono-tabular fg-text-body font-semibold text-[#161618]">
                        Order #{ord.receipt_number} · {ord.status === 'paid' ? 'Confirmed — Preparing Shipment' : ord.status}
                      </p>
                      <p className="fg-text-body text-[#4E4E54]">
                        {parsedItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')} · Deliver to {ord.shipping_name} ({ord.shipping_postal_code})
                      </p>
                    </div>
                    <span className="font-mono-tabular fg-text-heading text-[#161618] shrink-0">
                      {formatInr(ord.total_paise)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Slide-Over Hardware Bag & Checkout Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#161618]/65"
          role="dialog"
          aria-modal="true"
          aria-labelledby="store-drawer-title"
        >
          <div className="flex h-full w-full max-w-lg flex-col justify-between overflow-y-auto border-l border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8">
            <div>
              <div className="flex items-center justify-between gap-4 border-b border-[#DCD8CE] pb-4">
                <h3 id="store-drawer-title" className="fg-text-heading text-[#161618]">
                  Hardware Store Bag ({bagCount})
                </h3>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close hardware store bag"
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] text-[#161618] transition-all duration-150 hover:border-[#161618] active:translate-y-px active:scale-[0.985]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              {confirmedOrder && (
                <div className="mt-6 rounded-lg border border-[#15803D] bg-[#F0FDF4] p-4">
                  <div className="flex items-center gap-2 fg-text-body font-semibold text-[#15803D]">
                    <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    <span>Order #{confirmedOrder.receipt_number} Confirmed — Preparing Shipment</span>
                  </div>
                  <p className="mt-1 fg-text-body text-[#161618]">
                    Total paid: <span className="font-mono-tabular">{formatInr(confirmedOrder.total_paise)}</span> via {confirmedOrder.payment_method || 'gateway'}.
                  </p>
                </div>
              )}

              {cart.length === 0 ? (
                <div className="mt-6 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-6 fg-text-body text-[#4E4E54]">
                  Your machine bag is currently empty. Add the FOODGEN Mark I or spare modules from the catalog.
                </div>
              ) : (
                <>
                  <ul className="mt-6 space-y-4">
                    {cart.map(({ product, quantity }) => (
                      <li
                        key={product.id}
                        className="flex items-center justify-between gap-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4"
                      >
                        <div>
                          <p className="fg-text-body font-semibold text-[#161618]">{product.name}</p>
                          <p className="font-mono-tabular fg-text-body text-[#4E4E54]">
                            {formatInr(product.price_paise)} each
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartQty(product.id, -1)}
                            aria-label={`Decrease quantity of ${product.name}`}
                            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] text-[#161618] active:translate-y-px active:scale-[0.985]"
                          >
                            <Minus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <span className="w-8 text-center font-mono-tabular fg-text-body font-semibold text-[#161618]">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(product.id, 1)}
                            aria-label={`Increase quantity of ${product.name}`}
                            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] text-[#161618] active:translate-y-px active:scale-[0.985]"
                          >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromBag(product.id)}
                            aria-label={`Remove ${product.name} from bag`}
                            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] text-[#991B1B] active:translate-y-px active:scale-[0.985]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <form onSubmit={handleCheckoutSubmit} className="mt-6 space-y-4 border-t border-[#DCD8CE] pt-6">
                    <h4 className="fg-text-heading text-[#161618]">Delivery Details</h4>
                    <div>
                      <label htmlFor="ship-name" className="block fg-text-body font-medium text-[#161618]">
                        Recipient Name
                      </label>
                      <input
                        id="ship-name"
                        type="text"
                        required
                        value={shippingName}
                        onChange={(e) => setShippingName(e.target.value)}
                        placeholder="Full name"
                        className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-4 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="ship-phone" className="block fg-text-body font-medium text-[#161618]">
                          Phone Number
                        </label>
                        <input
                          id="ship-phone"
                          type="tel"
                          required
                          value={shippingPhone}
                          onChange={(e) => setShippingPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-4 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="ship-pin" className="block fg-text-body font-medium text-[#161618]">
                          PIN / Postal Code
                        </label>
                        <input
                          id="ship-pin"
                          type="text"
                          required
                          value={shippingPostalCode}
                          onChange={(e) => setShippingPostalCode(e.target.value)}
                          placeholder="560001"
                          className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-4 py-2 font-mono-tabular fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="ship-addr" className="block fg-text-body font-medium text-[#161618]">
                        Street Address
                      </label>
                      <input
                        id="ship-addr"
                        type="text"
                        required
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Apartment, street, city, state"
                        className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-4 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                      />
                    </div>

                    {checkoutError && (
                      <div role="alert" className="rounded-lg border border-[#991B1B] bg-[#FEF2F2] p-3 fg-text-body text-[#991B1B]">
                        {checkoutError}
                      </div>
                    )}

                    <div className="flex items-baseline justify-between border-t border-[#DCD8CE] pt-4">
                      <span className="fg-text-body font-semibold text-[#161618]">Subtotal</span>
                      <span className="fg-text-display text-[#161618]">
                        {formatInr(bagSubtotalPaise)}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={checkoutBusy}
                      className="min-h-[48px] w-full rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] disabled:opacity-60"
                    >
                      {!user
                        ? 'Sign In to Place Order'
                        : checkoutBusy
                          ? 'Processing Order...'
                          : `Place Hardware Order (${formatInr(bagSubtotalPaise)})`}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sandbox Checkout Modal for Hardware Store */}
      {sandboxStoreOrder && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#161618]/65 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sandbox-store-title"
        >
          <div className="w-full max-w-md rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 border-b border-[#DCD8CE] pb-4">
              <h3 id="sandbox-store-title" className="fg-text-heading text-[#161618]">
                Hardware Store Sandbox Checkout
              </h3>
              <button
                type="button"
                onClick={() => handleSandboxStoreOutcome('cancelled')}
                aria-label="Cancel hardware checkout"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] text-[#161618] active:translate-y-px active:scale-[0.985]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4">
              <p className="fg-text-body text-[#4E4E54]">FOODGEN Hardware Order</p>
              <p className="mt-1 fg-text-display text-[#161618]">
                {formatInr(sandboxStoreOrder.totalPaise)}
              </p>
              <p className="mt-1 font-mono-tabular fg-text-body text-[#4E4E54]">
                Order {sandboxStoreOrder.receiptNumber}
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
                onClick={() => handleSandboxStoreOutcome('paid')}
                className="min-h-[48px] w-full rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985]"
              >
                Complete Sandbox Payment
              </button>
              <button
                type="button"
                onClick={() => handleSandboxStoreOutcome('failed')}
                className="min-h-[44px] w-full rounded-lg border border-[#991B1B] bg-[#FFFFFF] px-4 py-2 fg-text-body font-semibold text-[#991B1B] transition-all duration-150 hover:bg-[#FEF2F2] active:translate-y-px active:scale-[0.985]"
              >
                Test Declined Payment
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
