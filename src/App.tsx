import { useEffect, useRef, useState } from 'react';
import { api, setAuthToken } from './lib/api';
import { HeroVideoPlayer } from './components/HeroVideoPlayer';
import { WorkflowSection } from './components/WorkflowSection';
import { MachineSection } from './components/MachineSection';
import { StoreSection } from './components/StoreSection';
import { AiExperienceSection } from './components/AiExperienceSection';
import { SubscriptionAndCheckoutSection } from './components/SubscriptionAndCheckoutSection';
import { FaqSection } from './components/FaqSection';
import { AuthModal } from './components/AuthModal';
import type { Subscription, User } from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const aiConsoleRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .me()
      .then((res) => {
        if (!cancelled) {
          setAuthToken(res.token);
          setUser(res.user);
          setSubscription(res.subscription);
        }
      })
      .catch(() => {
        // Visitor is not signed in yet
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const openAuth = (mode: 'login' | 'register' = 'login') => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  };

  const handleSignOut = async () => {
    try {
      await api.logout();
    } finally {
      setAuthToken(null);
      setUser(null);
      setSubscription(null);
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F3] text-[#161618]">
      {/* Top Navigation Bar — Blur effect ONLY on this navigation bar */}
      <header className="sticky top-0 z-40 border-b border-[#DCD8CE] bg-[#F7F6F3]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Brand mark and wordmark */}
          <a
            href="#hero"
            className="inline-flex items-center gap-3 font-display fg-text-heading text-[#161618] whitespace-nowrap shrink-0"
          >
            <span className="h-10 w-10 overflow-hidden rounded-lg shrink-0">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_d2db4cb6044f465a_e38970e6.png"
                alt="FOODGEN logo"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-[50%_38%] scale-[2.3] mix-blend-multiply"
              />
            </span>
            <span>FOODGEN</span>
          </a>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 fg-text-body text-[#4E4E54]">
            <a
              href="#workflow"
              className="hover:text-[#161618] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#store"
              className="hover:text-[#161618] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Store
            </a>
            <a
              href="#ai-experience"
              className="hover:text-[#161618] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              AI Experience
            </a>
            <a
              href="#pricing"
              className="hover:text-[#161618] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <a
              href="#faq"
              className="hover:text-[#161618] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              FAQ
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[40px] rounded-lg border border-[#161618] bg-[#FFFFFF] px-4 py-2 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#EFECE6] active:translate-y-px active:scale-[0.985] whitespace-nowrap shrink-0"
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuth('login')}
                className="min-h-[40px] rounded-lg bg-[#D48B28] px-5 py-2 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* SCREEN 1 — HERO */}
        <section id="hero" className="bg-[#F7F6F3] py-16 lg:py-24">
          <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <span className="inline-block rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-3 py-1 fg-text-body font-medium text-[#161618]">
                  The Personal AI Chef
                </span>
                <h1 className="mt-4 fg-text-display text-[#161618]">
                  Meet Your Personal AI Chef.
                </h1>
                <p className="mt-6 fg-text-body text-[#4E4E54]">
                  Your ingredients. Your recipes. Your intelligent cooking assistant. FoodGen brings AI-powered cooking directly into your kitchen.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => scrollToSection('workflow')}
                    className="min-h-[48px] rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A5B0E] whitespace-nowrap shrink-0"
                  >
                    Explore FoodGen AI
                  </button>
                  <a
                    href="#pricing"
                    className="inline-flex min-h-[48px] items-center px-4 py-3 fg-text-body font-semibold text-[#9A5B0E] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
                  >
                    View Subscription Plans
                  </a>
                </div>
              </div>

              <div className="lg:col-span-7">
                <HeroVideoPlayer />
              </div>
            </div>
          </div>
        </section>

        {/* SCREEN 2 — HOW FOODGEN WORKS */}
        <WorkflowSection onExploreConsole={() => scrollToSection('ai-console')} />

        {/* SCREEN 3 — THE FOODGEN MACHINE */}
        <MachineSection
          onPairMachineClick={() => {
            if (!user) {
              openAuth('register');
            } else {
              scrollToSection('ai-console');
            }
          }}
        />

        {/* HARDWARE STORE — FOODGEN MARK I & MODULES */}
        <StoreSection user={user} onOpenAuth={openAuth} />

        {/* SCREEN 4 — FOODGEN AI EXPERIENCE & SUBSCRIBER CONSOLE */}
        <AiExperienceSection
          user={user}
          subscription={subscription}
          onOpenAuth={openAuth}
          onGoToPricing={() => scrollToSection('pricing')}
          machineAnchorRef={aiConsoleRef}
        />

        {/* SCREEN 5 & SCREEN 6 — SUBSCRIPTION PLANS & SECURE RAZORPAY CHECKOUT */}
        <SubscriptionAndCheckoutSection
          user={user}
          subscription={subscription}
          onSubscriptionChange={setSubscription}
          onOpenAuth={openAuth}
        />

        {/* SCREEN 7 — FAQ */}
        <FaqSection />
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#DCD8CE] bg-[#F7F6F3] py-12">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="flex items-center gap-4">
            <img
              src="/assets/aistudio/Gemini_Generated_Image_d2db4cb6044f465a_e38970e6.png"
              alt="FOODGEN — The Personal AI Chef logo"
              referrerPolicy="no-referrer"
              className="h-20 w-20 rounded-lg object-contain mix-blend-multiply shrink-0"
            />
            <div>
              <p className="font-display fg-text-heading text-[#161618]">FOODGEN</p>
              <p className="mt-1 fg-text-body text-[#4E4E54]">
                The Personal AI Chef · Software subscription for supported FoodGen cooking hardware.
              </p>
            </div>
          </div>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-6 fg-text-body text-[#4E4E54]">
            <a href="#workflow" className="hover:text-[#161618]">Workflow</a>
            <a href="#machine" className="hover:text-[#161618]">Mark I</a>
            <a href="#store" className="hover:text-[#161618]">Store</a>
            <a href="#ai-experience" className="hover:text-[#161618]">AI Experience</a>
            <a href="#pricing" className="hover:text-[#161618]">Pricing</a>
            <a href="#checkout" className="hover:text-[#161618]">Checkout</a>
            <a href="#faq" className="hover:text-[#161618]">FAQ</a>
          </nav>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        initialMode={authMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={({ user: authedUser, subscription: authedSub }) => {
          setUser(authedUser);
          setSubscription(authedSub);
        }}
      />
    </div>
  );
}
