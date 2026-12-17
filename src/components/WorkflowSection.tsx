import { useState } from 'react';
import { Check, AlertCircle, CheckCircle2 } from 'lucide-react';
import { RevealSection } from './RevealSection';

interface WorkflowSectionProps {
  onExploreConsole: () => void;
}

interface ChecklistIngredient {
  name: string;
  quantity: string;
  initialState: 'available' | 'missing';
  sourceNote: string;
}

const DEMO_CHECKLIST: ChecklistIngredient[] = [
  { name: 'Penne Pasta', quantity: '250 g', initialState: 'available', sourceNote: 'Present in prep container' },
  { name: 'Olive Oil', quantity: '20 ml', initialState: 'available', sourceNote: 'Present in carousel container 5' },
  { name: 'Garlic & Paprika', quantity: '15 g', initialState: 'available', sourceNote: 'Present in spice carousel' },
  { name: 'Heavy Cream', quantity: '180 ml', initialState: 'missing', sourceNote: 'Manual addition into pot required' },
  { name: 'Parmesan Cheese', quantity: '60 g', initialState: 'missing', sourceNote: 'Manual addition into pot required' },
];

const WORKFLOW_STEPS = [
  {
    number: '01',
    title: 'STEP 1 — CHOOSE YOUR RECIPE',
    summary: 'The AI recommends recipes based on available ingredients and user preferences.',
    image: '/assets/frames/frame_suggested_recipes.jpg',
    alt: 'FoodGen touchscreen displaying suggested recipes including Potato Bites, Creamy Pasta, and Vegetable Sandwich',
    caption: 'Touchscreen recommendation view',
  },
  {
    number: '02',
    title: 'STEP 2 — CHECK AVAILABLE INGREDIENTS',
    summary: 'FoodGen checks which ingredients are already available in the machine.',
    image: '/assets/frames/frame_ingredients_recognized.jpg',
    alt: 'FoodGen touchscreen scanning and recognizing available ingredient quantities',
    caption: 'Live ingredient availability scan',
  },
  {
    number: '03',
    title: 'STEP 3 — ADD THE MISSING INGREDIENTS',
    summary:
      'FoodGen identifies the ingredients that are missing and tells the user what needs to be manually added.',
    image: '/assets/frames/frame_add_ingredients.jpg',
    alt: 'User manually placing fresh ingredients into the stainless steel cooking pot on the FoodGen machine',
    caption: 'Manual ingredient addition by user',
  },
  {
    number: '04',
    title: 'STEP 4 — LET FOODGEN COOK',
    summary:
      'Once all required ingredients are ready, FoodGen’s AI controls the physical machine’s supported cooking operations.',
    image: '/assets/frames/frame_cooking_progress.jpg',
    alt: 'FoodGen touchscreen displaying active temperature controls and cooking cycle progress',
    caption: 'Automated induction and stirring control',
  },
];

export function WorkflowSection({ onExploreConsole }: WorkflowSectionProps) {
  const [activeStep, setActiveStep] = useState(0);
  const [manuallyAdded, setManuallyAdded] = useState<Record<string, boolean>>({});

  const toggleManualAddition = (name: string) => {
    setManuallyAdded((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const missingItems = DEMO_CHECKLIST.filter((i) => i.initialState === 'missing');
  const allReady = missingItems.every((i) => Boolean(manuallyAdded[i.name]));

  const currentStep = WORKFLOW_STEPS[activeStep];

  return (
    <section id="workflow" className="border-t border-[#DCD8CE] bg-[#F7F6F3] py-20 lg:py-24">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <RevealSection>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <span className="inline-block rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-3 py-1 fg-text-body font-medium text-[#161618]">
                How FoodGen Works
              </span>
              <h2 className="mt-4 fg-text-display text-[#161618]">
                From ingredient check to guided cooking.
              </h2>
            </div>
            <p className="max-w-md fg-text-body text-[#4E4E54]">
              FoodGen checks what is already inside the machine, shows what you need to add by hand, and runs supported cooking steps once everything is ready.
            </p>
          </div>
        </RevealSection>

        {/* 4-Step Selector Strip */}
        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((step, index) => {
            const selected = index === activeStep;
            return (
              <button
                key={step.number}
                type="button"
                onClick={() => setActiveStep(index)}
                className={`flex flex-col items-start rounded-lg border p-6 text-left transition-all duration-150 active:translate-y-px active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A5B0E] ${
                  selected
                    ? 'border-[#9A5B0E] bg-[#FFFFFF]'
                    : 'border-[#DCD8CE] bg-[#EFECE6] hover:border-[#161618]'
                }`}
              >
                <span className="fg-text-display text-[#161618]">{step.number}</span>
                <span className="mt-4 fg-text-heading text-[#161618]">{step.title}</span>
                <span className="mt-2 fg-text-body text-[#4E4E54]">{step.summary}</span>
              </button>
            );
          })}
        </div>

        {/* Active Step Visual + Interactive 3-State Ingredient Checklist */}
        <div className="mt-8 grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col overflow-hidden rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] lg:col-span-7">
            <div className="aspect-video w-full bg-[#161618]">
              <img
                src={currentStep.image}
                alt={currentStep.alt}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-1 flex-col justify-between p-6 sm:p-8">
              <div>
                <p className="fg-text-body font-medium text-[#4E4E54]">{currentStep.caption}</p>
                <h3 className="mt-2 fg-text-heading text-[#161618]">{currentStep.title}</h3>
                <p className="mt-2 fg-text-body text-[#4E4E54]">{currentStep.summary}</p>
              </div>
              {activeStep === 2 && (
                <div className="mt-4 rounded-lg border border-[#DCD8CE] bg-[#EFECE6] p-4 fg-text-body text-[#161618]">
                  Manual preparation: You place missing ingredients into the stainless-steel pot yourself. FoodGen does not purchase, fetch, or physically add missing ingredients automatically.
                </div>
              )}
            </div>
          </div>

          {/* Interactive 3-State Checklist Card (Available / Missing / Ready) */}
          <div className="flex flex-col justify-between rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-4 border-b border-[#DCD8CE] pb-4">
                <h3 className="fg-text-heading text-[#161618]">Ingredient Readiness</h3>
                <span
                  className={`inline-flex items-center gap-2 fg-text-body font-semibold ${
                    allReady ? 'text-[#15803D]' : 'text-[#9A5B0E]'
                  }`}
                >
                  {allReady ? (
                    <>
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      <span>Ready</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-5 w-5" aria-hidden="true" />
                      <span>Missing Items</span>
                    </>
                  )}
                </span>
              </div>

              <p className="mt-4 fg-text-body text-[#4E4E54]">
                Click a missing ingredient below once you have manually placed it into the cooking pot.
              </p>

              <ul className="mt-6 space-y-3">
                {DEMO_CHECKLIST.map((item) => {
                  const isAvailable = item.initialState === 'available';
                  const isConfirmed = isAvailable || Boolean(manuallyAdded[item.name]);
                  const stateLabel = isAvailable
                    ? 'Available'
                    : isConfirmed
                      ? 'Ready'
                      : 'Missing';

                  return (
                    <li key={item.name}>
                      {isAvailable ? (
                        <div className="flex items-center justify-between gap-4 rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-4 py-3">
                          <div>
                            <p className="fg-text-body font-semibold text-[#161618]">
                              {item.name} · <span className="font-mono-tabular font-normal text-[#4E4E54]">{item.quantity}</span>
                            </p>
                            <p className="fg-text-body text-[#4E4E54]">{item.sourceNote}</p>
                          </div>
                          <span className="inline-flex items-center gap-1 fg-text-body font-semibold text-[#15803D] whitespace-nowrap shrink-0">
                            <Check className="h-4 w-4" aria-hidden="true" />
                            <span>{stateLabel}</span>
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleManualAddition(item.name)}
                          className={`flex w-full items-center justify-between gap-4 rounded-lg border px-4 py-3 text-left transition-all duration-150 active:translate-y-px active:scale-[0.985] ${
                            isConfirmed
                              ? 'border-[#15803D] bg-[#F0FDF4]'
                              : 'border-[#9A5B0E] bg-[#FFFBEB] hover:bg-[#FEF3C7]'
                          }`}
                        >
                          <div>
                            <p className="fg-text-body font-semibold text-[#161618]">
                              {item.name} · <span className="font-mono-tabular font-normal text-[#4E4E54]">{item.quantity}</span>
                            </p>
                            <p className="fg-text-body text-[#4E4E54]">
                              {isConfirmed ? 'Manually added to pot' : 'Tap to confirm added manually'}
                            </p>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 fg-text-body font-semibold whitespace-nowrap shrink-0 ${
                              isConfirmed ? 'text-[#15803D]' : 'text-[#9A5B0E]'
                            }`}
                          >
                            {isConfirmed ? (
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="h-4 w-4" aria-hidden="true" />
                            )}
                            <span>{stateLabel}</span>
                          </span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="mt-8 border-t border-[#DCD8CE] pt-6">
              <button
                type="button"
                onClick={onExploreConsole}
                className="w-full min-h-[48px] rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A5B0E]"
              >
                Open Live FoodGen AI Console
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
