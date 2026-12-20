import { ArrowRight, CheckCircle2, Compass, Play, Sparkles, TrainFront } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import type { AlternativeOption } from '../types';
import {
  formatClockTime,
  formatDuration,
  friendlyAlternativeBadge,
} from '../utils/format';
import ReflectiveCard from './ReflectiveCard';
import StarBorder from './StarBorder';

interface Props {
  alternatives: AlternativeOption[];
  primaryRiskLevel: 'SAFE' | 'AT_RISK' | 'CRITICAL';
  previewBackup: AlternativeOption | null;
  onPreviewBackup: (alt: AlternativeOption | null) => void;
}

export function AlternativesSection({
  alternatives,
  primaryRiskLevel,
  previewBackup,
  onPreviewBackup,
}: Props) {
  const { lang, t } = useLanguage();

  if (alternatives.length === 0) {
    if (primaryRiskLevel === 'SAFE') {
      return (
        <ReflectiveCard
          theme="light"
          tint="#F4FDF9"
          metalness={0.55}
          roughness={0.28}
          shine={0.9}
          glare={0.4}
          bevel={2}
          enableTilt={false}
          width="100%"
          height="auto"
          radius={20}
          flush
        >
          <section className="p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100/90 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {t('No changes needed right now', 'अभी ट्रेन बदलने की ज़रूरत नहीं है')}
                </h3>
                <p className="text-sm text-slate-600">
                  {t(
                    'Your current train and connection look comfortable. You can still set an email alert below in case fog thickens overnight.',
                    'आपकी मौजूदा ट्रेन और आगे का कनेक्शन सुरक्षित लग रहा है। रात में कोहरा बढ़ने की स्थिति के लिए नीचे मुफ़्त ईमेल अलर्ट ज़रूर लगा लें।'
                  )}
                </p>
              </div>
            </div>
          </section>
        </ReflectiveCard>
      );
    }
    return null;
  }

  return (
    <section className="frost-card p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600" />
            <h3 className="text-lg font-bold text-slate-900">
              {t('What to take instead', 'इसकी जगह कौन-सी ट्रेन लें')}
            </h3>
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            {t(
              'Safer options ranked to protect your onward plan — click “Preview on Track” to compare',
              'आपके आगे के कनेक्शन को बचाने के लिए सुरक्षित विकल्प — तुलना करने के लिए “ट्रैक पर देखें” पर क्लिक करें'
            )}
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {alternatives.map((alt, index) => {
          const badge = friendlyAlternativeBadge(alt, index, lang);
          const isBest = index === 0 && alt.new_risk_level === 'SAFE';
          const isPreviewing = previewBackup?.title === alt.title;
          const Icon = alt.category === 'CORRIDOR_ESCAPE' ? Compass : TrainFront;

          return (
            <ReflectiveCard
              key={`${alt.title}-${index}`}
              theme="light"
              tint={isPreviewing ? '#F0F9FF' : isBest ? '#F4FDF9' : '#F8FBFF'}
              metalness={0.78}
              roughness={0.22}
              shine={1.35}
              glare={0.85}
              bevel={2.5}
              enableTilt={true}
              tiltStrength={6}
              width="100%"
              height="100%"
              radius={20}
              flush
              className={
                isPreviewing
                  ? 'rounded-[20px] ring-2 ring-sky-400/90'
                  : isBest
                    ? 'rounded-[20px] ring-1 ring-emerald-300/90'
                    : ''
              }
            >
              <div className="flex h-full flex-col justify-between p-4 sm:p-5">
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                        isBest
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white/85 text-sky-900 ring-1 ring-sky-200/90'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {badge}
                    </span>

                    {alt.new_miss_probability_pct !== null && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          alt.new_risk_level === 'SAFE'
                            ? 'bg-emerald-50/90 text-emerald-800 ring-1 ring-emerald-200/80'
                            : 'bg-amber-50/90 text-amber-800 ring-1 ring-amber-200/80'
                        }`}
                      >
                        {alt.new_risk_level === 'SAFE'
                          ? t('Safe choice', 'सुरक्षित विकल्प')
                          : t(
                              `${alt.new_miss_probability_pct}% miss risk`,
                              `${alt.new_miss_probability_pct}% छूटने का जोखिम`
                            )}
                      </span>
                    )}
                  </div>

                  <h4 className="text-base font-bold text-slate-900">{alt.title}</h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{alt.reason}</p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-300/60 pt-3 text-xs text-slate-600">
                  <div className="flex flex-wrap items-center gap-3">
                    {alt.departure_iso && alt.arrival_iso ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        {formatClockTime(alt.departure_iso, lang)}
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                        {formatClockTime(alt.arrival_iso, lang)}
                      </span>
                    ) : (
                      <span className="font-medium text-slate-700">
                        {t('Flexible daytime option', 'दिन में यात्रा का विकल्प')}
                      </span>
                    )}

                    {alt.predicted_delay_p50_min !== null && (
                      <span>
                        {t('Delay:', 'अनुमानित देरी:')}{' '}
                        <strong className="text-slate-900">
                          ~{formatDuration(alt.predicted_delay_p50_min, lang)}
                        </strong>
                      </span>
                    )}
                  </div>

                  {alt.category !== 'CORRIDOR_ESCAPE' && (
                    <StarBorder
                      type="button"
                      theme={isPreviewing ? 'dark' : 'light'}
                      color={isPreviewing ? '#E0F2FE' : '#0284C7'}
                      trailColor={isPreviewing ? '#38BDF8' : '#7DD3FC'}
                      backgroundColor={isPreviewing ? '#0369A1' : '#FFFFFF'}
                      textColor={isPreviewing ? '#FFFFFF' : '#1E293B'}
                      borderColor={
                        isPreviewing ? 'rgba(186, 230, 253, 0.4)' : 'rgba(148, 163, 184, 0.5)'
                      }
                      radius={999}
                      thickness={1.2}
                      duration={3.8}
                      glow={isPreviewing ? 0.65 : 0.45}
                      hover="lap"
                      clickPulse={true}
                      onClick={() => onPreviewBackup(isPreviewing ? null : alt)}
                      className="px-3 py-1 text-[11px] font-bold"
                    >
                      <Play className="h-3 w-3" />
                      {isPreviewing
                        ? t('Showing on Track', 'ट्रैक पर दिख रही है')
                        : t('Preview on Track', 'ट्रैक पर देखें')}
                    </StarBorder>
                  )}
                </div>
              </div>
            </ReflectiveCard>
          );
        })}
      </div>
    </section>
  );
}
