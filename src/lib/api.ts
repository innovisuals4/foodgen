import type {
  CookingSession,
  MachineStatus,
  PantryItem,
  PaymentReceipt,
  RecipeRecommendation,
  StoreOrder,
  StoreProduct,
  Subscription,
  SubscriptionPlan,
  User,
} from '../types';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'FoodGen');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };

  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = response.status;
    err.code = data.code;
    throw err;
  }

  return data;
}

export const api = {
  getPlans() {
    return apiFetch<{
      plans: SubscriptionPlan[];
      razorpayConfigured: boolean;
      sandboxMode?: boolean;
      razorpayKeyId: string | null;
      webhookConfigured: boolean;
    }>('/api/plans');
  },

  register(payload: { name: string; email: string; password: string }) {
    return apiFetch<{ user: User; token: string; subscription: Subscription | null }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { email: string; password: string }) {
    return apiFetch<{ user: User; token: string; subscription: Subscription | null }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout() {
    return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },

  me() {
    return apiFetch<{
      user: User;
      token: string;
      subscription: Subscription | null;
      machinePairing: { device_serial: string; endpoint_url: string | null; paired_at: string } | null;
    }>('/api/auth/me');
  },

  getPantry() {
    return apiFetch<{ items: PantryItem[] }>('/api/pantry');
  },

  addPantryItem(payload: {
    name: string;
    category: PantryItem['category'];
    quantity: string;
    location: PantryItem['location'];
    available: boolean;
  }) {
    return apiFetch<{ item: PantryItem }>('/api/pantry', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  togglePantryItem(id: number, available: boolean) {
    return apiFetch<{ item: PantryItem }>(`/api/pantry/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ available }),
    });
  },

  deletePantryItem(id: number) {
    return apiFetch<{ ok: boolean }>(`/api/pantry/${id}`, { method: 'DELETE' });
  },

  recommendRecipes(payload: { dietaryPreference: string; cravingNote: string }) {
    return apiFetch<{ recipes: RecipeRecommendation[] }>('/api/ai/recommend-recipes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createCookingSession(recipe: RecipeRecommendation) {
    return apiFetch<{ session: CookingSession }>('/api/ai/cooking-session', {
      method: 'POST',
      body: JSON.stringify({ recipe }),
    });
  },

  getCookingSessions() {
    return apiFetch<{ sessions: CookingSession[] }>('/api/ai/cooking-sessions');
  },

  confirmMissingIngredient(sessionId: number, ingredientName: string, added: boolean) {
    return apiFetch<{ session: CookingSession }>(`/api/ai/cooking-session/${sessionId}/confirm-ingredient`, {
      method: 'PATCH',
      body: JSON.stringify({ ingredientName, added }),
    });
  },

  getMachineStatus() {
    return apiFetch<MachineStatus>('/api/machine/status');
  },

  pairMachine(payload: { deviceSerial: string; endpointUrl?: string }) {
    return apiFetch<{ paired: boolean; machineStatus: MachineStatus }>('/api/machine/pair', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cookOnMachine(sessionId: number) {
    return apiFetch<{ dispatched: boolean; jobId?: string; message: string }>('/api/machine/cook', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    });
  },

  stopMachine() {
    return apiFetch<{ stopped: boolean; message: string }>('/api/machine/stop', {
      method: 'POST',
    });
  },

  createRazorpayOrder(planId: 'monthly' | 'annual') {
    return apiFetch<{
      orderId: string;
      amountPaise: number;
      currency: string;
      keyId: string | null;
      sandboxMode?: boolean;
      receiptNumber: string;
      plan: SubscriptionPlan;
    }>('/api/payments/create-order', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
  },

  verifyRazorpayPayment(payload: {
    razorpay_order_id: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    method?: 'upi' | 'card' | 'netbanking';
    outcome?: 'paid' | 'pending' | 'failed';
  }) {
    return apiFetch<{
      verified?: boolean;
      sandboxMode?: boolean;
      status?: string;
      message?: string;
      subscription?: Subscription;
      receipt?: PaymentReceipt;
    }>(
      '/api/payments/verify',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  recordPaymentOutcome(payload: {
    razorpay_order_id: string;
    status: 'cancelled' | 'failed' | 'pending';
    reason?: string;
  }) {
    return apiFetch<{ ok: boolean }>('/api/payments/record-outcome', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getReceipts() {
    return apiFetch<{ receipts: PaymentReceipt[] }>('/api/payments/receipts');
  },

  cancelSubscription() {
    return apiFetch<{ subscription: Subscription }>('/api/subscription/cancel', { method: 'POST' });
  },

  resumeSubscription() {
    return apiFetch<{ subscription: Subscription }>('/api/subscription/resume', { method: 'POST' });
  },

  getStoreProducts() {
    return apiFetch<{ products: StoreProduct[] }>('/api/store/products');
  },

  getStoreOrders() {
    return apiFetch<{ orders: StoreOrder[] }>('/api/store/orders');
  },

  createStoreOrder(payload: {
    items: Array<{ productId: number; quantity: number }>;
    shippingName: string;
    shippingPhone: string;
    shippingAddress: string;
    shippingPostalCode: string;
  }) {
    return apiFetch<{
      orderId: string;
      totalPaise: number;
      currency: string;
      keyId: string | null;
      sandboxMode: boolean;
      receiptNumber: string;
    }>('/api/store/create-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyStoreOrder(payload: {
    razorpay_order_id: string;
    razorpay_payment_id?: string;
    razorpay_signature?: string;
    method?: 'upi' | 'card' | 'netbanking';
    outcome?: 'paid' | 'failed' | 'cancelled';
  }) {
    return apiFetch<{ verified: boolean; order: StoreOrder }>('/api/store/verify-order', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
