import { useEffect, useState, type FormEvent } from 'react';
import { Check, AlertCircle, CheckCircle2, Plus, Trash2, Lock, Server, Play, Square } from 'lucide-react';
import { api } from '../lib/api';
import { RevealSection } from './RevealSection';
import type {
  CookingSession,
  MachineStatus,
  PantryItem,
  RecipeRecommendation,
  Subscription,
  User,
} from '../types';

interface AiExperienceSectionProps {
  user: User | null;
  subscription: Subscription | null;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onGoToPricing: () => void;
  machineAnchorRef?: React.RefObject<HTMLDivElement | null>;
}

const SCREEN_STAGES = [
  {
    index: '01',
    title: 'Recipe Recommendations',
    description: 'FoodGen AI ranks cookable meals around what is currently inside your containers and kitchen.',
    image: '/assets/frames/frame_suggested_recipes.jpg',
    alt: 'FoodGen touchscreen displaying recipe recommendation cards',
  },
  {
    index: '02',
    title: 'Available & Missing Ingredients',
    description: 'Identifies exact ingredient availability percentages and flags items missing from the machine.',
    image: '/assets/frames/frame_ingredients_recognized.jpg',
    alt: 'FoodGen touchscreen showing recognized ingredients and availability percentages',
  },
  {
    index: '03',
    title: 'Cooking Preparation Checklist',
    description: 'Guides you step by step as you manually place missing ingredients into the stainless-steel pot.',
    image: '/assets/frames/frame_add_ingredients.jpg',
    alt: 'User manually adding fresh ingredients into the FoodGen cooking pot',
  },
  {
    index: '04',
    title: 'Active Cooking Progress',
    description: 'Controls induction temperature, automated stirring speed, and timed spice dispensing.',
    image: '/assets/frames/frame_cooking_progress.jpg',
    alt: 'FoodGen touchscreen showing live cooking temperatures and progress bars',
  },
  {
    index: '05',
    title: 'Completed Recipe',
    description: 'Finishes the cooking cycle and alerts you when your meal is ready to plate.',
    image: '/assets/frames/frame_completed_dish.jpg',
    alt: 'Completed creamy pasta dish plated in front of the FoodGen machine',
  },
];

export function AiExperienceSection({
  user,
  subscription,
  onOpenAuth,
  onGoToPricing,
  machineAnchorRef,
}: AiExperienceSectionProps) {
  const [selectedStage, setSelectedStage] = useState(0);
  const [consoleTab, setConsoleTab] = useState<'pantry' | 'ai' | 'hardware'>('pantry');

  // Pantry state
  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [pantryLoading, setPantryLoading] = useState(false);
  const [pantryError, setPantryError] = useState<string | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('');
  const [newItemLocation, setNewItemLocation] = useState<PantryItem['location']>('prep_container');
  const [newItemCategory, setNewItemCategory] = useState<PantryItem['category']>('produce');

  // AI Recipe state
  const [dietaryPreference, setDietaryPreference] = useState('Balanced');
  const [cravingNote, setCravingNote] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [recipes, setRecipes] = useState<RecipeRecommendation[]>([]);
  const [activeSession, setActiveSession] = useState<CookingSession | null>(null);

  // Machine hardware state
  const [machineStatus, setMachineStatus] = useState<MachineStatus | null>(null);
  const [deviceSerial, setDeviceSerial] = useState('');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [machineFeedback, setMachineFeedback] = useState<string | null>(null);
  const [machineError, setMachineError] = useState<string | null>(null);
  const [machineBusy, setMachineBusy] = useState(false);

  const isSubscribed = Boolean(subscription && subscription.status === 'active');

  useEffect(() => {
    if (!user) {
      setPantry([]);
      setMachineStatus(null);
      setActiveSession(null);
      setRecipes([]);
      return;
    }

    let cancelled = false;
    setPantryLoading(true);
    api
      .getPantry()
      .then((res) => {
        if (!cancelled) {
          setPantry(res.items);
          setPantryError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) setPantryError(err instanceof Error ? err.message : 'Unable to load pantry.');
      })
      .finally(() => {
        if (!cancelled) setPantryLoading(false);
      });

    api
      .getMachineStatus()
      .then((status) => {
        if (!cancelled) {
          setMachineStatus(status);
          if (status.deviceSerial) setDeviceSerial(status.deviceSerial);
        }
      })
      .catch(() => {});

    if (isSubscribed) {
      api
        .getCookingSessions()
        .then((res) => {
          if (!cancelled && res.sessions.length > 0) {
            setActiveSession(res.sessions[0]);
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [user, isSubscribed]);

  const handleAddPantry = async (e: FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim() || !newItemQty.trim()) return;
    setPantryError(null);
    try {
      const res = await api.addPantryItem({
        name: newItemName.trim(),
        quantity: newItemQty.trim(),
        category: newItemCategory,
        location: newItemLocation,
        available: true,
      });
      setPantry((prev) => [res.item, ...prev]);
      setNewItemName('');
      setNewItemQty('');
    } catch (err) {
      setPantryError(err instanceof Error ? err.message : 'Unable to add ingredient.');
    }
  };

  const handleTogglePantry = async (item: PantryItem) => {
    setPantryError(null);
    try {
      const res = await api.togglePantryItem(item.id, item.available !== 1);
      setPantry((prev) => prev.map((p) => (p.id === item.id ? res.item : p)));
    } catch (err) {
      setPantryError(err instanceof Error ? err.message : 'Unable to update ingredient.');
    }
  };

  const handleDeletePantry = async (id: number) => {
    setPantryError(null);
    try {
      await api.deletePantryItem(id);
      setPantry((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setPantryError(err instanceof Error ? err.message : 'Unable to remove ingredient.');
    }
  };

  const handleGenerateRecipes = async (e: FormEvent) => {
    e.preventDefault();
    setAiError(null);
    setAiLoading(true);
    try {
      const res = await api.recommendRecipes({ dietaryPreference, cravingNote });
      setRecipes(res.recipes);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate recipes.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSelectRecipe = async (recipe: RecipeRecommendation) => {
    setAiError(null);
    setMachineError(null);
    setMachineFeedback(null);
    try {
      const res = await api.createCookingSession(recipe);
      setActiveSession(res.session);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to create cooking session.');
    }
  };

  const handleConfirmManualAddition = async (ingredientName: string, added: boolean) => {
    if (!activeSession) return;
    setAiError(null);
    try {
      const res = await api.confirmMissingIngredient(activeSession.id, ingredientName, added);
      setActiveSession(res.session);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to update ingredient checklist.');
    }
  };

  const handlePairMachine = async (e: FormEvent) => {
    e.preventDefault();
    setMachineError(null);
    setMachineFeedback(null);
    setMachineBusy(true);
    try {
      const res = await api.pairMachine({
        deviceSerial,
        endpointUrl: endpointUrl.trim() || undefined,
      });
      setMachineStatus(res.machineStatus);
      setMachineFeedback(res.machineStatus.message);
    } catch (err) {
      setMachineError(err instanceof Error ? err.message : 'Unable to pair machine.');
    } finally {
      setMachineBusy(false);
    }
  };

  const handleDispatchCook = async () => {
    if (!activeSession) return;
    setMachineError(null);
    setMachineFeedback(null);
    setMachineBusy(true);
    try {
      const res = await api.cookOnMachine(activeSession.id);
      setMachineFeedback(res.message);
      setActiveSession((prev) => (prev ? { ...prev, status: 'dispatched' } : prev));
    } catch (err) {
      setMachineError(err instanceof Error ? err.message : 'Unable to dispatch cooking program.');
    } finally {
      setMachineBusy(false);
    }
  };

  const handleStopMachine = async () => {
    setMachineError(null);
    setMachineFeedback(null);
    setMachineBusy(true);
    try {
      const res = await api.stopMachine();
      setMachineFeedback(res.message);
    } catch (err) {
      setMachineError(err instanceof Error ? err.message : 'Unable to stop machine.');
    } finally {
      setMachineBusy(false);
    }
  };

  const currentStage = SCREEN_STAGES[selectedStage];

  const parsedSessionRecipe = activeSession
    ? (JSON.parse(activeSession.recipe_json) as RecipeRecommendation)
    : null;
  const parsedMissing = activeSession
    ? (JSON.parse(activeSession.missing_ingredients_json) as RecipeRecommendation['missingIngredients'])
    : [];
  const confirmedAdditions = activeSession
    ? new Set<string>(JSON.parse(activeSession.confirmed_additions_json) as string[])
    : new Set<string>();

  return (
    <section id="ai-experience" className="border-t border-[#DCD8CE] bg-[#F7F6F3] py-20 lg:py-24">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <RevealSection>
          <div className="max-w-2xl">
            <span className="inline-block rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-3 py-1 fg-text-body font-medium text-[#161618]">
              FoodGen AI Experience
            </span>
            <h2 className="mt-4 fg-text-display text-[#161618]">
              Real software built around your kitchen.
            </h2>
            <p className="mt-4 fg-text-body text-[#4E4E54]">
              Inspect each stage of the FoodGen touchscreen experience, then manage your own ingredients and run live AI cooking workflows below.
            </p>
          </div>
        </RevealSection>

        {/* 5-Stage Product Interface Screenshot Viewer */}
        <div className="mt-12 grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col gap-3 lg:col-span-5">
            {SCREEN_STAGES.map((stage, idx) => {
              const active = idx === selectedStage;
              return (
                <button
                  key={stage.index}
                  type="button"
                  onClick={() => setSelectedStage(idx)}
                  className={`flex items-start gap-4 rounded-lg border p-4 text-left transition-all duration-150 active:translate-y-px active:scale-[0.985] ${
                    active
                      ? 'border-[#9A5B0E] bg-[#FFFFFF]'
                      : 'border-[#DCD8CE] bg-[#EFECE6] hover:border-[#161618]'
                  }`}
                >
                  <span className="font-mono-tabular fg-text-heading text-[#161618] shrink-0">
                    {stage.index}
                  </span>
                  <div>
                    <p className="fg-text-body font-semibold text-[#161618]">{stage.title}</p>
                    <p className="mt-1 fg-text-body text-[#4E4E54]">{stage.description}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col overflow-hidden rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] lg:col-span-7">
            <div className="aspect-video w-full bg-[#161618]">
              <img
                src={currentStage.image}
                alt={currentStage.alt}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-1 flex-col justify-between p-6 sm:p-8">
              <div>
                <p className="font-mono-tabular fg-text-body text-[#4E4E54]">
                  Screen {currentStage.index} of 05
                </p>
                <h3 className="mt-2 fg-text-heading text-[#161618]">{currentStage.title}</h3>
                <p className="mt-2 fg-text-body text-[#4E4E54]">{currentStage.description}</p>
              </div>
              <div className="mt-6 border-t border-[#DCD8CE] pt-4 fg-text-body text-[#4E4E54]">
                Captured directly from the FoodGen machine interface and workflow.
              </div>
            </div>
          </div>
        </div>

        {/* Live Subscriber SaaS Console */}
        <div
          id="ai-console"
          ref={machineAnchorRef}
          className="mt-16 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8"
        >
          <div className="flex flex-col gap-4 border-b border-[#DCD8CE] pb-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="fg-text-heading text-[#161618]">FoodGen AI Kitchen Console</h3>
              <p className="mt-1 fg-text-body text-[#4E4E54]">
                {user
                  ? `Signed in as ${user.name} · Subscription: ${isSubscribed ? 'Active' : 'Inactive'}`
                  : 'Sign in or create an account to save ingredients, pair your machine, and run subscriber AI workflows.'}
              </p>
            </div>

            {!user ? (
              <button
                type="button"
                onClick={() => onOpenAuth('register')}
                className="min-h-[48px] rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] whitespace-nowrap shrink-0"
              >
                Sign In to Continue
              </button>
            ) : (
              <div className="flex flex-wrap gap-2 rounded-lg border border-[#DCD8CE] bg-[#EFECE6] p-1">
                <button
                  type="button"
                  onClick={() => setConsoleTab('pantry')}
                  className={`min-h-[40px] rounded-lg px-4 py-2 fg-text-body font-medium transition-all duration-150 active:translate-y-px active:scale-[0.985] whitespace-nowrap ${
                    consoleTab === 'pantry' ? 'border border-[#DCD8CE] bg-[#FFFFFF] text-[#161618]' : 'text-[#4E4E54]'
                  }`}
                >
                  1. Ingredients
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleTab('ai')}
                  className={`min-h-[40px] rounded-lg px-4 py-2 fg-text-body font-medium transition-all duration-150 active:translate-y-px active:scale-[0.985] whitespace-nowrap ${
                    consoleTab === 'ai' ? 'border border-[#DCD8CE] bg-[#FFFFFF] text-[#161618]' : 'text-[#4E4E54]'
                  }`}
                >
                  2. AI Chef &amp; Cook
                </button>
                <button
                  type="button"
                  onClick={() => setConsoleTab('hardware')}
                  className={`min-h-[40px] rounded-lg px-4 py-2 fg-text-body font-medium transition-all duration-150 active:translate-y-px active:scale-[0.985] whitespace-nowrap ${
                    consoleTab === 'hardware' ? 'border border-[#DCD8CE] bg-[#FFFFFF] text-[#161618]' : 'text-[#4E4E54]'
                  }`}
                >
                  3. Machine Link
                </button>
              </div>
            )}
          </div>

          {user && consoleTab === 'pantry' && (
            <div className="mt-6">
              <form onSubmit={handleAddPantry} className="grid grid-cols-1 gap-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label htmlFor="pantry-name" className="block fg-text-body font-medium text-[#161618]">
                    Ingredient Name
                  </label>
                  <input
                    id="pantry-name"
                    type="text"
                    required
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    placeholder="e.g. Basmati Rice"
                    className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-3 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="pantry-qty" className="block fg-text-body font-medium text-[#161618]">
                    Quantity
                  </label>
                  <input
                    id="pantry-qty"
                    type="text"
                    required
                    value={newItemQty}
                    onChange={(e) => setNewItemQty(e.target.value)}
                    placeholder="200 g"
                    className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-3 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="pantry-cat" className="block fg-text-body font-medium text-[#161618]">
                    Category
                  </label>
                  <select
                    id="pantry-cat"
                    value={newItemCategory}
                    onChange={(e) => setNewItemCategory(e.target.value as PantryItem['category'])}
                    className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-3 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                  >
                    <option value="produce">Produce</option>
                    <option value="spice">Spice</option>
                    <option value="dairy">Dairy</option>
                    <option value="grain">Grain</option>
                    <option value="liquid">Oil / Liquid</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="pantry-loc" className="block fg-text-body font-medium text-[#161618]">
                    Container
                  </label>
                  <select
                    id="pantry-loc"
                    value={newItemLocation}
                    onChange={(e) => setNewItemLocation(e.target.value as PantryItem['location'])}
                    className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-3 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                  >
                    <option value="spice_carousel">Spice Carousel</option>
                    <option value="prep_container">Prep Container</option>
                    <option value="pantry">Kitchen Pantry</option>
                  </select>
                </div>
                <div className="flex items-end sm:col-span-2">
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#D48B28] px-4 py-2 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </div>
              </form>

              {pantryError && (
                <div role="alert" className="mt-4 rounded-lg border border-[#991B1B] bg-[#FEF2F2] px-4 py-3 fg-text-body text-[#991B1B]">
                  {pantryError}
                </div>
              )}

              {pantryLoading ? (
                <div className="mt-6 space-y-3">
                  <div className="h-14 w-full rounded-lg bg-[#EFECE6]" />
                  <div className="h-14 w-full rounded-lg bg-[#EFECE6]" />
                  <div className="h-14 w-full rounded-lg bg-[#EFECE6]" />
                </div>
              ) : pantry.length === 0 ? (
                <div className="mt-6 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-6 fg-text-body text-[#4E4E54]">
                  No ingredients recorded yet. Add your available spices, grains, and produce above so FoodGen AI can evaluate recipes.
                </div>
              ) : (
                <div className="mt-6 overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#DCD8CE] fg-text-body text-[#4E4E54]">
                        <th className="py-3 pr-4 font-medium">Ingredient</th>
                        <th className="py-3 pr-4 font-medium">Quantity</th>
                        <th className="py-3 pr-4 font-medium">Storage</th>
                        <th className="py-3 pr-4 font-medium">Status</th>
                        <th className="py-3 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pantry.map((item) => (
                        <tr key={item.id} className="border-b border-[#EFECE6] fg-text-body text-[#161618]">
                          <td className="py-3 pr-4 font-medium">{item.name}</td>
                          <td className="py-3 pr-4 font-mono-tabular text-[#4E4E54]">{item.quantity}</td>
                          <td className="py-3 pr-4 text-[#4E4E54]">
                            {item.location === 'spice_carousel'
                              ? 'Spice Carousel'
                              : item.location === 'prep_container'
                                ? 'Prep Container'
                                : 'Kitchen Pantry'}
                          </td>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              onClick={() => handleTogglePantry(item)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1 fg-text-body font-medium transition-all duration-150 active:translate-y-px active:scale-[0.985] ${
                                item.available === 1
                                  ? 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]'
                                  : 'border-[#9A5B0E] bg-[#FFFBEB] text-[#9A5B0E]'
                              }`}
                            >
                              {item.available === 1 ? (
                                <>
                                  <Check className="h-4 w-4" aria-hidden="true" />
                                  <span>Available</span>
                                </>
                              ) : (
                                <>
                                  <AlertCircle className="h-4 w-4" aria-hidden="true" />
                                  <span>Missing</span>
                                </>
                              )}
                            </button>
                          </td>
                          <td className="py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeletePantry(item.id)}
                              aria-label={`Remove ${item.name}`}
                              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] text-[#4E4E54] transition-all duration-150 hover:border-[#991B1B] hover:text-[#991B1B] active:translate-y-px active:scale-[0.985]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {user && consoleTab === 'ai' && (
            <div className="mt-6">
              {!isSubscribed ? (
                <div className="rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-6 sm:p-8">
                  <div className="flex items-start gap-4">
                    <Lock className="mt-1 h-6 w-6 text-[#9A5B0E] shrink-0" aria-hidden="true" />
                    <div>
                      <h4 className="fg-text-heading text-[#161618]">Active FoodGen AI Subscription Required</h4>
                      <p className="mt-2 fg-text-body text-[#4E4E54]">
                        Subscriber-only AI recipe generation, automated ingredient gap checking, and machine cooking control activate immediately once your subscription payment is verified.
                      </p>
                      <button
                        type="button"
                        onClick={onGoToPricing}
                        className="mt-4 min-h-[48px] rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985]"
                      >
                        View Subscription Plans
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-8">
                  <form onSubmit={handleGenerateRecipes} className="grid grid-cols-1 gap-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-4 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                      <label htmlFor="ai-diet" className="block fg-text-body font-medium text-[#161618]">
                        Dietary Preference
                      </label>
                      <select
                        id="ai-diet"
                        value={dietaryPreference}
                        onChange={(e) => setDietaryPreference(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-3 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                      >
                        <option value="Balanced">Balanced</option>
                        <option value="Vegetarian">Vegetarian</option>
                        <option value="High Protein">High Protein</option>
                        <option value="Quick 20-Min">Quick 20-Min</option>
                      </select>
                    </div>
                    <div className="sm:col-span-6">
                      <label htmlFor="ai-craving" className="block fg-text-body font-medium text-[#161618]">
                        Cooking Goal or Note
                      </label>
                      <input
                        id="ai-craving"
                        type="text"
                        value={cravingNote}
                        onChange={(e) => setCravingNote(e.target.value)}
                        placeholder="e.g. Comforting garlic pasta or spiced vegetable sauté"
                        className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-3 py-2 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-end sm:col-span-3">
                      <button
                        type="submit"
                        disabled={aiLoading}
                        className="min-h-[44px] w-full rounded-lg bg-[#D48B28] px-4 py-2 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] disabled:opacity-60"
                      >
                        {aiLoading ? 'Analyzing Ingredients...' : 'Recommend Recipes'}
                      </button>
                    </div>
                  </form>

                  {aiError && (
                    <div role="alert" className="rounded-lg border border-[#991B1B] bg-[#FEF2F2] px-4 py-3 fg-text-body text-[#991B1B]">
                      {aiError}
                    </div>
                  )}

                  {recipes.length > 0 && (
                    <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                      {recipes.map((recipe) => (
                        <div key={recipe.id} className="flex flex-col justify-between rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-6">
                          <div>
                            <p className="fg-text-body text-[#4E4E54]">
                              {recipe.cuisine} · <span className="font-mono-tabular">{recipe.estimatedMinutes} min</span> · <span className="font-mono-tabular">{recipe.targetTempC}°C</span>
                            </p>
                            <h4 className="mt-2 fg-text-heading text-[#161618]">{recipe.title}</h4>
                            <p className="mt-2 fg-text-body text-[#4E4E54]">{recipe.summary}</p>
                            <p className="mt-4 fg-text-body text-[#161618]">
                              Available: {recipe.availableIngredients.length} · Missing: {recipe.missingIngredients.length}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSelectRecipe(recipe)}
                            className="mt-6 min-h-[44px] w-full rounded-lg border border-[#161618] bg-[#FFFFFF] px-4 py-2 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#EFECE6] active:translate-y-px active:scale-[0.985]"
                          >
                            Prepare This Recipe
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeSession && parsedSessionRecipe && (
                    <div className="rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-6">
                      <div className="flex flex-col gap-4 border-b border-[#DCD8CE] pb-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h4 className="fg-text-heading text-[#161618]">{activeSession.recipe_title}</h4>
                          <p className="fg-text-body text-[#4E4E54]">
                            Session status: {activeSession.status === 'ready' ? 'Ready for Machine Execution' : activeSession.status === 'dispatched' ? 'Dispatched to Machine' : 'Awaiting Manual Ingredient Additions'}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-2 fg-text-body font-semibold ${
                            activeSession.status === 'ready' || activeSession.status === 'dispatched'
                              ? 'text-[#15803D]'
                              : 'text-[#9A5B0E]'
                          }`}
                        >
                          {activeSession.status === 'ready' || activeSession.status === 'dispatched' ? (
                            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="h-5 w-5" aria-hidden="true" />
                          )}
                          <span>{activeSession.status === 'ready' ? 'Ready' : activeSession.status === 'dispatched' ? 'Dispatched' : 'Missing Items'}</span>
                        </span>
                      </div>

                      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                        <div>
                          <p className="fg-text-body font-semibold text-[#161618]">
                            Step 3 — Manual Ingredient Checklist
                          </p>
                          {parsedMissing.length === 0 ? (
                            <p className="mt-2 fg-text-body text-[#15803D]">
                              All required ingredients are already available in your FoodGen machine.
                            </p>
                          ) : (
                            <ul className="mt-3 space-y-2">
                              {parsedMissing.map((item) => {
                                const confirmed = confirmedAdditions.has(item.name);
                                return (
                                  <li key={item.name}>
                                    <button
                                      type="button"
                                      onClick={() => handleConfirmManualAddition(item.name, !confirmed)}
                                      className={`flex w-full items-center justify-between gap-4 rounded-lg border px-4 py-3 text-left transition-all duration-150 active:translate-y-px active:scale-[0.985] ${
                                        confirmed
                                          ? 'border-[#15803D] bg-[#F0FDF4]'
                                          : 'border-[#9A5B0E] bg-[#FFFFFF]'
                                      }`}
                                    >
                                      <div>
                                        <p className="fg-text-body font-semibold text-[#161618]">
                                          {item.name} · <span className="font-mono-tabular font-normal">{item.quantity}</span>
                                        </p>
                                        <p className="fg-text-body text-[#4E4E54]">{item.manualInstruction}</p>
                                      </div>
                                      <span className={`fg-text-body font-semibold whitespace-nowrap ${confirmed ? 'text-[#15803D]' : 'text-[#9A5B0E]'}`}>
                                        {confirmed ? 'Ready' : 'Missing'}
                                      </span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>

                        <div>
                          <p className="fg-text-body font-semibold text-[#161618]">
                            Step 4 — Supported Machine Operations
                          </p>
                          <ul className="mt-3 space-y-2">
                            {parsedSessionRecipe.machineOperations.map((op, idx) => (
                              <li
                                key={`${op.operation}-${idx}`}
                                className="flex items-center justify-between gap-4 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-4 py-3 fg-text-body"
                              >
                                <span className="text-[#161618]">{op.label}</span>
                                <span className="font-mono-tabular text-[#4E4E54] whitespace-nowrap">
                                  {op.targetTempC}°C · {Math.round(op.durationSeconds / 60)}m · {op.stirSpeedRpm} RPM
                                </span>
                              </li>
                            ))}
                          </ul>

                          <div className="mt-4 flex flex-wrap gap-3">
                            <button
                              type="button"
                              disabled={activeSession.status !== 'ready' || machineBusy}
                              onClick={handleDispatchCook}
                              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#D48B28] px-5 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] disabled:opacity-50"
                            >
                              <Play className="h-4 w-4" aria-hidden="true" />
                              <span>Start Machine Cooking</span>
                            </button>
                            <button
                              type="button"
                              disabled={machineBusy}
                              onClick={handleStopMachine}
                              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg border border-[#161618] bg-[#FFFFFF] px-5 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#EFECE6] active:translate-y-px active:scale-[0.985] disabled:opacity-50"
                            >
                              <Square className="h-4 w-4" aria-hidden="true" />
                              <span>Stop</span>
                            </button>
                          </div>

                          {machineError && (
                            <div role="alert" className="mt-4 rounded-lg border border-[#991B1B] bg-[#FEF2F2] px-4 py-3 fg-text-body text-[#991B1B]">
                              {machineError}
                            </div>
                          )}
                          {machineFeedback && (
                            <div className="mt-4 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-4 py-3 fg-text-body text-[#161618]">
                              {machineFeedback}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {user && consoleTab === 'hardware' && (
            <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-6 lg:col-span-6">
                <div className="flex items-center gap-3">
                  <Server className="h-5 w-5 text-[#161618]" aria-hidden="true" />
                  <h4 className="fg-text-heading text-[#161618]">Physical Hardware Connection</h4>
                </div>
                <p className="mt-2 fg-text-body text-[#4E4E54]">
                  {machineStatus?.message ||
                    'Register your FoodGen machine serial and optional local or cloud bridge URL to verify live hardware readiness.'}
                </p>

                <div className="mt-4 rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-4">
                  <p className="fg-text-body font-semibold text-[#161618]">
                    Connection State:{' '}
                    <span className={machineStatus?.connected ? 'text-[#15803D]' : 'text-[#9A5B0E]'}>
                      {machineStatus?.connected ? 'Connected' : machineStatus?.state === 'unreachable' ? 'Bridge Unreachable' : 'Not Connected'}
                    </span>
                  </p>
                  <p className="mt-1 fg-text-body text-[#4E4E54]">
                    Supported commands: preheat_induction, dispense_spice, stir_arm, simmer_hold.
                  </p>
                </div>
              </div>

              <form onSubmit={handlePairMachine} className="space-y-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] p-6 lg:col-span-6">
                <div>
                  <label htmlFor="machine-serial" className="block fg-text-body font-medium text-[#161618]">
                    FoodGen Hardware Serial
                  </label>
                  <input
                    id="machine-serial"
                    type="text"
                    required
                    value={deviceSerial}
                    onChange={(e) => setDeviceSerial(e.target.value)}
                    placeholder="FG-2026-8841"
                    className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-4 py-3 font-mono-tabular fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="machine-url" className="block fg-text-body font-medium text-[#161618]">
                    Hardware Bridge Endpoint URL (Optional)
                  </label>
                  <input
                    id="machine-url"
                    type="url"
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    placeholder="https://bridge.yourkitchen.example"
                    className="mt-1 w-full rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-4 py-3 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
                  />
                </div>
                {machineError && (
                  <div role="alert" className="rounded-lg border border-[#991B1B] bg-[#FEF2F2] px-4 py-3 fg-text-body text-[#991B1B]">
                    {machineError}
                  </div>
                )}
                {machineFeedback && (
                  <div className="rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-4 py-3 fg-text-body text-[#161618]">
                    {machineFeedback}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={machineBusy}
                  className="min-h-[48px] w-full rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] disabled:opacity-60"
                >
                  {machineBusy ? 'Checking Hardware...' : 'Save & Ping Machine Bridge'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
