import { CloudFog, Clock, TrainFront } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../i18n/LanguageContext';
import type { DelayPrediction, Station } from '../types';
import {
  formatClockTime,
  friendlyFactorTitle,
  friendlyFogLabel,
  stationName,
} from '../utils/format';

interface Props {
  prediction: DelayPrediction;
  stationsByCode: Record<string, Station>;
}

export function DelayStoryAndChart({ prediction, stationsByCode }: Props) {
  const { lang, t } = useLanguage();
  const chartData = prediction.stop_fog_trace.map((pt) => ({
    city: stationName(pt.station, stationsByCode, lang),
    time: formatClockTime(pt.scheduled_time, lang),
    visibility: Math.min(2000, Math.round(pt.visibility_m)),
    rawVisibility: Math.round(pt.visibility_m),
    fogTag: friendlyFogLabel(pt.visibility_m, lang).label,
  }));

  return (
    <section className="grid gap-5 lg:grid-cols-2">
      {/* Left: Plain-English / Plain-Hindi 3 Reasons */}
      <div className="frost-card p-5 sm:p-6">
        <h3 className="text-base font-bold text-slate-900">
          {t('Why your train may be delayed', 'आपकी ट्रेन क्यों लेट हो सकती है')}
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {t(
            'Three winter conditions we checked for your journey',
            'आपकी यात्रा के लिए जाँचे गए तीन मुख्य सर्दी के कारण'
          )}
        </p>

        <div className="mt-4 space-y-3">
          {prediction.factors.map((factor, idx) => {
            const Icon = idx === 0 ? TrainFront : idx === 1 ? CloudFog : Clock;
            const tone =
              factor.severity === 'HIGH'
                ? {
                    pill: 'bg-rose-50 text-rose-700',
                    iconBg: 'bg-rose-50 text-rose-600',
                    label: t('Major impact', 'बड़ा असर'),
                  }
                : factor.severity === 'MEDIUM'
                  ? {
                      pill: 'bg-amber-50 text-amber-800',
                      iconBg: 'bg-amber-50 text-amber-600',
                      label: t('Moderate impact', 'मध्यम असर'),
                    }
                  : {
                      pill: 'bg-emerald-50 text-emerald-700',
                      iconBg: 'bg-emerald-50 text-emerald-600',
                      label: t('Low impact', 'कम असर'),
                    };

            return (
              <div
                key={factor.name}
                className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
              >
                <div className={`mt-0.5 rounded-lg p-2 ${tone.iconBg}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      {friendlyFactorTitle(factor.name, lang)}
                    </h4>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tone.pill}`}>
                      {tone.label}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{factor.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Gentle Route Fog Visibility Chart */}
      <div className="frost-card flex flex-col justify-between p-5 sm:p-6">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            {t('Visibility along your route', 'आपके रूट पर दृश्यता (Visibility)')}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {t(
              'Trains slow down significantly whenever fog visibility drops below 200 meters',
              'जब कोहरे में दृश्यता 200 मीटर से कम होती है, तो ट्रेनों की रफ़्तार काफ़ी धीमी हो जाती है'
            )}
          </p>
        </div>

        <div className="mt-4 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="fogVisGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0284C7" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#0284C7" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="city"
                tick={{ fontSize: 11, fill: '#475569' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 2000]}
                tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}km` : `${v}m`)}
                tick={{ fontSize: 11, fill: '#64748B' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const pt = payload[0].payload;
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                      <div className="font-bold text-slate-900">
                        {pt.city} · {pt.time}
                      </div>
                      <div className="mt-0.5 text-slate-600">
                        {t('Visibility:', 'दृश्यता:')}{' '}
                        <strong>
                          {pt.rawVisibility}
                          {t('m', ' मी')}
                        </strong>{' '}
                        ({pt.fogTag})
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine
                y={200}
                stroke="#EF4444"
                strokeDasharray="4 4"
                label={{
                  value: t('Dense Fog (200m)', 'घना कोहरा (200m)'),
                  position: 'insideTopRight',
                  fill: '#DC2626',
                  fontSize: 11,
                }}
              />
              <Area
                type="monotone"
                dataKey="visibility"
                stroke="#0284C7"
                strokeWidth={2.5}
                fill="url(#fogVisGrad)"
                dot={{ r: 4, fill: '#0284C7', strokeWidth: 2, stroke: '#fff' }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-xl bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900">
          <span>
            {t('Lowest expected visibility:', 'सबसे कम संभावित दृश्यता:')}{' '}
            <strong>
              {Math.round(prediction.min_route_visibility_m)} {t('meters', 'मीटर')}
            </strong>
          </span>
          <span className="font-semibold">
            {friendlyFogLabel(prediction.min_route_visibility_m, lang).label}
          </span>
        </div>
      </div>
    </section>
  );
}
