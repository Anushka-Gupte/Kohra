import { useLanguage } from '../i18n/LanguageContext';
import MaskedHeading from './MaskedHeading';

interface Props {
  heavyFogActive?: boolean;
}

export function FullScreenHero({ heavyFogActive = false }: Props) {
  const { isHi } = useLanguage();
  return (
    <section className="relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden">
      {/* Full-Screen Winter Train-in-Fog Image — smoothly alpha-masked into WinterBackdrop below */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          maskImage:
            'linear-gradient(to bottom, #000 0%, #000 62%, rgba(0, 0, 0, 0.72) 78%, rgba(0, 0, 0, 0.22) 91%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, #000 0%, #000 62%, rgba(0, 0, 0, 0.72) 78%, rgba(0, 0, 0, 0.22) 91%, transparent 100%)',
        }}
      >
        <img
          src="/hero-winter-train.jpg"
          alt="Indian express train emerging from North India winter fog and snow"
          fetchPriority="high"
          decoding="async"
          className="h-full w-full object-cover object-[70%_center] sm:object-center"
        />

        {/* Soft Left-to-Right Mist Veil for Effortless Readability */}
        <div
          className={`absolute inset-0 transition-all duration-700 ${
            heavyFogActive
              ? 'bg-gradient-to-r from-[#E8F1FA]/95 via-[#EFF5FB]/68 to-sky-100/20'
              : 'bg-gradient-to-r from-[#EDF4FB]/88 via-white/40 to-transparent'
          }`}
        />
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

          {isHi ? (
            <p className="font-hindi mt-4 max-w-lg text-base font-medium leading-relaxed text-slate-700 sm:text-lg">
              दिसंबर के घने कोहरे में उत्तर भारत की ट्रेनें कई घंटे लेट चलती हैं।{' '}
              <strong className="font-bold text-slate-900">घर से निकलने से पहले</strong> जानें कि
              आपकी कौन-सी कनेक्टिंग ट्रेन या फ़्लाइट छूट सकती है — और उसकी जगह क्या लेना बेहतर है।
            </p>
          ) : (
            <p className="mt-4 max-w-lg text-base font-medium leading-relaxed text-slate-700 sm:text-lg">
              It’s December and North India’s trains are running hours late. Know{' '}
              <strong className="font-bold text-slate-900">before you leave home</strong> which
              connection you’re about to miss — and what to take instead.
            </p>
          )}
        </div>
      </div>

      {/* Bottom breathing space */}
      <div className="h-6" />
    </section>
  );
}
