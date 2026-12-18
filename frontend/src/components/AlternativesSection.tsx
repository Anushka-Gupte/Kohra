import { ArrowRight, CheckCircle2, Compass, Play, Sparkles, TrainFront } from 'lucide-react';
import type { AlternativeOption } from '../types';
import {
  formatClockTime,
  formatDuration,
  friendlyAlternativeBadge,
} from '../utils/format';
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
  if (alternatives.length === 0) {
    if (primaryRiskLevel === 'SAFE') {
      return (
        <section className="frost-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">No changes needed right now</h3>
              <p className="text-sm text-slate-500">
                Your current train and connection look comfortable. You can still set an email alert
                below in case fog thickens overnight.
              </p>
            </div>
          </div>
        </section>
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
            <h3 className="text-lg font-bold text-slate-900">What to take instead</h3>
          </div>
          <p className="mt-0.5 text-sm text-slate-500">
            Safer options ranked to protect your onward plan — click “Preview on Track” to compare
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {alternatives.map((alt, index) => {
          const badge = friendlyAlternativeBadge(alt, index);
          const isBest = index === 0 && alt.new_risk_level === 'SAFE';
          const isPreviewing = previewBackup?.title === alt.title;
          const Icon = alt.category === 'CORRIDOR_ESCAPE' ? Compass : TrainFront;

          return (
            <div
              key={`${alt.title}-${index}`}
              className={`flex flex-col justify-between rounded-2xl border p-4 transition sm:p-5 ${
                isPreviewing
                  ? 'border-sky-500 bg-sky-50/50 ring-2 ring-sky-200'
                  : isBest
                    ? 'border-emerald-300 bg-gradient-to-br from-emerald-50/70 via-white to-white ring-1 ring-emerald-100'
                    : 'border-slate-200/90 bg-white hover:border-sky-300'
              }`}
            >
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                      isBest
                        ? 'bg-emerald-600 text-white'
                        : 'bg-sky-50 text-sky-800 ring-1 ring-sky-200/80'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {badge}
                  </span>

                  {alt.new_miss_probability_pct !== null && (
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        alt.new_risk_level === 'SAFE'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {alt.new_risk_level === 'SAFE'
                        ? 'Safe choice'
                        : `${alt.new_miss_probability_pct}% miss risk`}
                    </span>
                  )}
                </div>

                <h4 className="text-base font-bold text-slate-900">{alt.title}</h4>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{alt.reason}</p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-3">
                  {alt.departure_iso && alt.arrival_iso ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                      {formatClockTime(alt.departure_iso)}
                      <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      {formatClockTime(alt.arrival_iso)}
                    </span>
                  ) : (
                    <span className="font-medium text-slate-600">Flexible daytime option</span>
                  )}

                  {alt.predicted_delay_p50_min !== null && (
                    <span>
                      Delay:{' '}
                      <strong className="text-slate-800">
                        ~{formatDuration(alt.predicted_delay_p50_min)}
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
                    backgroundColor={isPreviewing ? '#0369A1' : '#F8FAFC'}
                    textColor={isPreviewing ? '#FFFFFF' : '#334155'}
                    borderColor={
                      isPreviewing ? 'rgba(186, 230, 253, 0.4)' : 'rgba(148, 163, 184, 0.4)'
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
                    {isPreviewing ? 'Showing on Track' : 'Preview on Track'}
                  </StarBorder>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
