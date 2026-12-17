export type PlanId = 'monthly' | 'annual';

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

export const SUBSCRIPTION_PLANS: Record<PlanId, SubscriptionPlan> = {
  monthly: {
    id: 'monthly',
    name: 'FoodGen AI Monthly',
    audience: 'Flexible monthly access for your FoodGen machine',
    priceInr: 1499,
    amountPaise: 149900,
    billingCycle: 'per month',
    durationDays: 30,
    features: [
      'AI recipe recommendations tailored to your available ingredients',
      'Real-time ingredient availability checks across machine containers',
      'Missing ingredient guidance for manual kitchen preparation',
      'Direct AI-controlled cooking profiles for supported machine operations',
      'Unlimited recipe sessions and cooking progress tracking',
    ],
    cancellationTerms: 'Renews every 30 days. Cancel anytime before renewal with zero exit penalty; access continues through the paid period.',
  },
  annual: {
    id: 'annual',
    name: 'FoodGen AI Annual',
    audience: 'Year-round AI chef access with uninterrupted renewal',
    priceInr: 14990,
    amountPaise: 1499000,
    billingCycle: 'per year',
    durationDays: 365,
    features: [
      'Full 12-month access to FoodGen AI recipe recommendations',
      'Automated ingredient availability & container level matching',
      'Guided missing-ingredient checklist before every cooking cycle',
      'Full AI machine control over heating, stirring, and spice dispensing',
      'Priority firmware recipe profiles and full payment receipt history',
    ],
    cancellationTerms: 'Renews every 365 days. Cancel renewal anytime from your account panel; active subscription remains valid until period end.',
  },
};

export function getPlan(planId: string): SubscriptionPlan | null {
  if (planId === 'monthly' || planId === 'annual') {
    return SUBSCRIPTION_PLANS[planId];
  }
  return null;
}
