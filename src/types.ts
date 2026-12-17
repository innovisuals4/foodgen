export type PlanId = 'monthly' | 'annual';

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface Subscription {
  id: number;
  user_id: number;
  plan_id: PlanId;
  status: 'inactive' | 'active' | 'cancelled' | 'past_due';
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: number;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  updated_at: string;
}

export interface SubscriptionPlan {
  id: PlanId;
  name: string;
  audience: string;
  priceInr: number;
  amountPaise: number;
  billingCycle: string;
  durationDays: number;
  features: string[];
  cancellationTerms: string;
}

export interface PaymentReceipt {
  id: number;
  plan_id: PlanId;
  amount_paise: number;
  currency: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  status: 'created' | 'pending' | 'paid' | 'failed' | 'cancelled';
  method: string | null;
  failure_reason: string | null;
  receipt_number: string;
  created_at: string;
  updated_at: string;
}

export interface PantryItem {
  id: number;
  user_id: number;
  name: string;
  category: 'produce' | 'spice' | 'dairy' | 'grain' | 'liquid';
  quantity: string;
  location: 'spice_carousel' | 'prep_container' | 'pantry';
  available: number;
  updated_at: string;
}

export interface RecipeRecommendation {
  id: string;
  title: string;
  cuisine: string;
  estimatedMinutes: number;
  targetTempC: number;
  summary: string;
  availableIngredients: Array<{
    name: string;
    quantity: string;
    location: string;
  }>;
  missingIngredients: Array<{
    name: string;
    quantity: string;
    manualInstruction: string;
  }>;
  machineOperations: Array<{
    operation: 'preheat_induction' | 'dispense_spice' | 'stir_arm' | 'simmer_hold';
    label: string;
    targetTempC: number;
    durationSeconds: number;
    stirSpeedRpm: number;
  }>;
}

export interface CookingSession {
  id: number;
  recipe_title: string;
  recipe_json: string;
  missing_ingredients_json: string;
  confirmed_additions_json: string;
  status: 'awaiting_ingredients' | 'ready' | 'dispatched' | 'completed' | 'stopped';
  created_at: string;
  updated_at: string;
}

export interface MachineStatus {
  configured: boolean;
  connected: boolean;
  state: 'unconfigured' | 'unreachable' | 'ready' | 'cooking' | 'error';
  deviceSerial: string | null;
  endpointConfigured: boolean;
  supportedOperations: string[];
  message: string;
  telemetry: {
    inductionTempC: number;
    stirArmRpm: number;
    activeStep: string;
    containerSlotsDetected: number;
  } | null;
}

export interface StoreProduct {
  id: number;
  slug: string;
  name: string;
  category: string;
  price_paise: number;
  stock_count: number;
  image_url: string;
  specs: string;
  description: string;
  created_at: string;
}

export interface StoreOrder {
  id: number;
  user_id: number;
  items_json: string;
  total_paise: number;
  currency: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  shipping_postal_code: string;
  payment_order_id: string;
  payment_id: string | null;
  payment_method: string | null;
  status: 'created' | 'pending' | 'paid' | 'failed' | 'cancelled';
  failure_reason: string | null;
  receipt_number: string;
  created_at: string;
  updated_at: string;
}
