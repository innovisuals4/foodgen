import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { RevealSection } from './RevealSection';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is FoodGen?',
    answer:
      'FoodGen is an AI-powered personal chef ecosystem pairing a countertop cooking machine with an intelligent software subscription that recommends recipes, checks available ingredients, identifies what is missing, and controls supported cooking operations.',
  },
  {
    question: 'How does FoodGen AI work?',
    answer:
      'FoodGen AI evaluates the ingredients recorded in your machine containers and pantry, recommends dishes suited to your preferences, flags any missing items for manual preparation, and sends structured cooking parameters to your paired machine once all ingredients are ready.',
  },
  {
    question: 'How does the machine identify missing ingredients?',
    answer:
      'FoodGen compares the ingredients required by your selected recipe against the ingredients available in your machine containers and saved kitchen inventory, clearly separating what is Available from what is Missing.',
  },
  {
    question: 'Do I need to add missing ingredients manually?',
    answer:
      'Yes. You manually add any missing ingredients into the stainless-steel cooking pot yourself and confirm them in the checklist. FoodGen does not purchase, fetch, or physically load missing ingredients automatically.',
  },
  {
    question: 'Does FoodGen control the physical machine?',
    answer:
      'Yes. Once you confirm all required ingredients are ready and your physical FoodGen unit is connected via its hardware bridge, FoodGen AI controls supported machine operations including induction heating temperatures, automated stirring speed, and spice dispensing.',
  },
  {
    question: 'What does the subscription include?',
    answer:
      'Your FoodGen AI subscription includes AI recipe recommendations, ingredient availability matching, missing-ingredient preparation checklists, guided cooking workflows, and software control of supported FoodGen machine operations.',
  },
  {
    question: 'Is the machine included in the subscription?',
    answer:
      'No. The physical FoodGen cooking machine is separate hardware. The subscription sells access to the FoodGen AI software platform and connected cooking intelligence.',
  },
  {
    question: 'How does billing work?',
    answer:
      'Subscriptions are billed in INR on either a 30-day monthly cycle (₹1,499) or a 365-day annual cycle (₹14,990) through Razorpay supporting UPI, cards, and netbanking. Access activates only after server-verified payment capture.',
  },
  {
    question: 'Can I cancel my subscription?',
    answer:
      'Yes. You can cancel auto-renewal anytime directly from the Subscription & Billing panel. Your FoodGen AI access remains active until the end of your current paid billing period.',
  },
];

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" className="border-t border-[#DCD8CE] bg-[#EFECE6] py-20 lg:py-24">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <RevealSection>
          <div className="max-w-2xl">
            <span className="inline-block rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] px-3 py-1 fg-text-body font-medium text-[#161618]">
              Frequently Asked Questions
            </span>
            <h2 className="mt-4 fg-text-display text-[#161618]">
              Clear answers about FoodGen hardware, AI, and billing.
            </h2>
          </div>
        </RevealSection>

        <div className="mt-10 divide-y divide-[#DCD8CE] rounded-lg border border-[#DCD8CE] bg-[#FFFFFF]">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div key={item.question}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-all duration-150 hover:bg-[#F7F6F3] active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#9A5B0E]"
                >
                  <span className="fg-text-heading text-[#161618]">{item.question}</span>
                  <ChevronDown
                    className={`h-5 w-5 text-[#161618] shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-6 fg-text-body text-[#4E4E54]">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
