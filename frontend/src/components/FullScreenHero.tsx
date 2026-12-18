import { ArrowDown } from 'lucide-react';
import MaskedHeading from './MaskedHeading';
import StarBorder from './StarBorder';

interface Props {
  heavyFogActive?: boolean;
  onScrollToPlanner: () => void;
}

export function FullScreenHero({ heavyFogActive = false, onScrollToPlanner }: Props) {
  return (
    <section className="relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden">
      {/* Full-Screen Winter Train-in-Fog Background Image */}
      <img
        src="/hero-winter-train.jpg"
        alt="Indian express train emerging from North India winter fog and snow"
        className="absolute inset-0 h-full w-full object-cover object-[70%_center] sm:object-center"
      />

      {/* Soft Left-to-Right & Bottom Frosted Mist Veil for Effortless Readability */}
      <div
        className={`absolute inset-0 transition-all duration-700 ${
          heavyFogActive
            ? 'bg-gradient-to-r from-[#EEF4FA]/95 via-[#F4F7FB]/70 to-sky-100/20'
            : 'bg-gradient-to-r from-[#F4F7FB]/90 via-white/50 to-transparent'
        }`}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#F4F7FB] via-[#F4F7FB]/60 to-transparent" />

      {/* Subtle Drifting Mist Ribbon Over the Tracks */}
      <div className="pointer-events-none absolute inset-x-0 bottom-10 overflow-hidden" aria-hidden="true">
        <svg
          className={`animate-kohra-slow h-28 w-[125%] transition-opacity duration-700 ${
            heavyFogActive ? 'opacity-80' : 'opacity-45'
          }`}
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
        >
          <path
            d="M0,65 C220,25 430,105 680,55 C910,15 1070,85 1200,45 L1200,120 L0,120 Z"
            fill="#FFFFFF"
            fillOpacity="0.65"
          />
        </svg>
      </div>

      {/* Top breathing space */}
      <div className="h-6" />

      {/* Clean Center-Left Editorial Hero Title */}
      <div className="relative z-20 mx-auto flex w-full max-w-6xl flex-1 items-center px-5 py-12 sm:px-8">
        <div className="w-full max-w-xl">
          <div className="w-full max-w-[460px]">
            <MaskedHeading
              text="Kohra"
              tag="h1"
              mediaType="image"
              src="/hero-winter-train.jpg"
              align="left"
              weight={800}
              tracking={-0.035}
              lineHeight={1.0}
              textScale={0.25}
              fillScale={1.38}
              parallax={26}
              drift={16}
              hoverZoom={0.08}
              brightness={0.48}
              saturation={1.35}
              tint="#0C4A6E"
              spotlight={true}
              spotlightRadius={165}
              outline={true}
              outlineColor="rgba(12, 74, 110, 0.32)"
              outlineWidth={1.2}
              reveal="blur"
              duration={1.35}
              trigger="mount"
            />
          </div>
          <div className="font-hindi mt-1 text-2xl font-bold tracking-wide text-sky-800/80 sm:text-3xl">
            कोहरा
          </div>

          <p className="mt-4 max-w-lg text-base font-medium leading-relaxed text-slate-700 sm:text-lg">
            It’s December and North India’s trains are running hours late. Know{' '}
            <strong className="font-bold text-slate-900">before you leave home</strong> which
            connection you’re about to miss — and what to take instead.
          </p>
        </div>
      </div>

      {/* Bottom Scroll Down Cue */}
      <div className="relative z-20 flex justify-center pb-7">
        <StarBorder
          theme="light"
          color="#0284C7"
          trailColor="#38BDF8"
          backgroundColor="rgba(255, 255, 255, 0.85)"
          textColor="#334155"
          borderColor="rgba(148, 163, 184, 0.4)"
          radius={999}
          thickness={1.4}
          duration={3.6}
          glow={0.55}
          hover="lap"
          clickPulse={true}
          onClick={onScrollToPlanner}
          aria-label="Scroll down to plan your trip"
          className="h-11 w-11 p-0 shadow-sm backdrop-blur-md"
        >
          <ArrowDown className="h-4 w-4 animate-bounce" />
        </StarBorder>
      </div>
    </section>
  );
}
