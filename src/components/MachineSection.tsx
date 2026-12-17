import { RevealSection } from './RevealSection';

interface MachineSectionProps {
  onPairMachineClick: () => void;
}

const HARDWARE_DETAILS = [
  {
    title: 'Integrated Vertical Touchscreen',
    description:
      'Displays recommended recipes, recognized ingredients, temperature readouts, and active cooking steps directly on the stainless-steel and matte black chassis.',
    image: '/assets/frames/closeup_touchscreen.jpg',
    alt: 'Close-up of the FoodGen vertical touchscreen displaying Creamy Garlic Pasta, ingredient icons, and 180°C cooking readout',
  },
  {
    title: 'Transparent Ingredient & Spice Containers',
    description:
      'Top-mounted transparent canisters store dry spices and cooking oils for metered dispensing during guided cooking cycles.',
    image: '/assets/frames/closeup_containers.jpg',
    alt: 'Close-up of FoodGen transparent spice and oil containers mounted above the brushed stainless-steel housing',
  },
  {
    title: 'Automated Cooking & Dispensing Mechanism',
    description:
      'Overhead dispensing head and motorized gold-accented stirring assembly work directly over the stainless-steel induction pot.',
    image: '/assets/frames/closeup_mechanism.jpg',
    alt: 'Close-up of the FoodGen overhead dispensing mechanism, gold handle stirring arm, stainless-steel pot, and illuminated induction ring',
  },
];

export function MachineSection({ onPairMachineClick }: MachineSectionProps) {
  return (
    <section id="machine" className="border-t border-[#DCD8CE] bg-[#EFECE6] py-20 lg:py-24">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-8">
        <RevealSection>
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
            {/* Primary Machine Photograph */}
            <div className="overflow-hidden rounded-lg border border-[#DCD8CE] bg-[#161618] lg:col-span-7">
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-12-17_at_8.03.02_PM_641f6dae.jpeg"
                alt="The FoodGen Personal AI Chef countertop cooking machine with vertical touchscreen, top spice containers, stainless-steel pot, and black and gold accents"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>

            {/* Hardware Description Split Column */}
            <div className="flex flex-col justify-between rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8 lg:col-span-5">
              <div>
                <span className="inline-block rounded-lg border border-[#DCD8CE] bg-[#EFECE6] px-3 py-1 fg-text-body font-medium text-[#161618]">
                  FOODGEN Mark I
                </span>
                <h2 className="mt-4 fg-text-display text-[#161618]">
                  FOODGEN Mark I. Built for guided precision.
                </h2>
                <p className="mt-4 fg-text-body text-[#4E4E54]">
                  The countertop FOODGEN Mark I hardware pairs a brushed stainless-steel and matte black body with signature gold accents, an integrated vertical touchscreen, top-mounted transparent spice containers, and an automated induction cooking assembly.
                </p>

                <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#DCD8CE] pt-6">
                  <div>
                    <p className="fg-text-display text-[#161618]">180°C</p>
                    <p className="mt-1 fg-text-body text-[#4E4E54]">Induction thermal control</p>
                  </div>
                  <div>
                    <p className="fg-text-display text-[#161618]">8 Slots</p>
                    <p className="mt-1 fg-text-body text-[#4E4E54]">Top spice &amp; oil canisters</p>
                  </div>
                </div>
              </div>

              <div className="mt-8 border-t border-[#DCD8CE] pt-6">
                <p className="fg-text-body text-[#4E4E54]">
                  Hardware unit is owned separately; your FoodGen AI subscription activates recipe intelligence and machine control.
                </p>
                <button
                  type="button"
                  onClick={onPairMachineClick}
                  className="mt-4 w-full min-h-[48px] rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A5B0E]"
                >
                  Connect Your Machine
                </button>
              </div>
            </div>
          </div>
        </RevealSection>

        {/* Three Real Machine Close-up Views */}
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {HARDWARE_DETAILS.map((detail) => (
            <article
              key={detail.title}
              className="flex flex-col overflow-hidden rounded-lg border border-[#DCD8CE] bg-[#FFFFFF]"
            >
              <div className="aspect-[4/3] w-full bg-[#161618]">
                <img
                  src={detail.image}
                  alt={detail.alt}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col p-6">
                <h3 className="fg-text-heading text-[#161618]">{detail.title}</h3>
                <p className="mt-2 fg-text-body text-[#4E4E54]">{detail.description}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
