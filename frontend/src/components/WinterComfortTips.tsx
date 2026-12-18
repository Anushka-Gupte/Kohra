import { Coffee, Compass, ThermometerSnowflake, Train } from 'lucide-react';
import type { ConnectionRisk, DelayPrediction, Station } from '../types';
import { stationName } from '../utils/format';

interface Props {
  prediction: DelayPrediction;
  risk: ConnectionRisk;
  stationsByCode: Record<string, Station>;
}

interface TipItem {
  icon: typeof Coffee;
  title: string;
  body: string;
}

const LOUNGE_STATIONS = new Set(['NDLS', 'CNB', 'PRYJ', 'LKO', 'BSB', 'PNBE', 'AGC', 'HWH']);

export function WinterComfortTips({ prediction, risk, stationsByCode }: Props) {
  const tips: TipItem[] = [];
  const transferCity = stationName(prediction.alighting_station, stationsByCode);

  if (risk.connection_mode === 'FLIGHT' && prediction.alighting_station === 'NDLS') {
    tips.push({
      icon: Train,
      title: 'Skip foggy Delhi roads — take Airport Express Metro',
      body: 'Walk straight from New Delhi Station (Ajmeri Gate side) to the Airport Express Metro. It reaches Terminal 3 in ~22 minutes, completely unaffected by road fog.',
    });
  }

  if (prediction.origin_spillover_min >= 45) {
    tips.push({
      icon: Compass,
      title: 'Wait comfortably at home before booking your cab',
      body: 'Because the incoming coaches for your train are running late, departure may be rescheduled. Keep an eye on your email alert before leaving for the station.',
    });
  }

  if (LOUNGE_STATIONS.has(prediction.alighting_station) && prediction.total_p50_min >= 90) {
    tips.push({
      icon: Coffee,
      title: `Warm place to wait at ${transferCity}`,
      body: `${transferCity} has an IRCTC Executive Lounge / AC Waiting Room near Platform 1 — much warmer than open platforms if you wait for a later backup train.`,
    });
  }

  if (prediction.min_route_visibility_m <= 250 || prediction.total_p50_min >= 120) {
    tips.push({
      icon: ThermometerSnowflake,
      title: 'Pack for North India cold-wave delays',
      body: 'Early-morning platforms dip near 6–8°C during heavy fog. Keep a charged power bank, an extra shawl, and snacks handy in case of unscheduled fog halts.',
    });
  }

  if (tips.length === 0) {
    tips.push({
      icon: Coffee,
      title: 'Smooth winter travel ahead',
      body: `Visibility around ${transferCity} looks manageable right now. Still, keep notifications on overnight — radiation fog can thicken quickly after 2:00 AM.`,
    });
  }

  return (
    <section className="frost-card p-5 sm:p-6">
      <div className="mb-4">
        <h3 className="text-base font-bold text-slate-900">Helpful winter travel tips</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Practical North India station & fog tips tailored to your route
        </p>
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {tips.slice(0, 3).map((tip) => {
          const Icon = tip.icon;
          return (
            <div
              key={tip.title}
              className="rounded-xl border border-sky-100 bg-gradient-to-br from-sky-50/60 via-white to-slate-50/50 p-4"
            >
              <div className="mb-2 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-sky-700 shadow-sm ring-1 ring-sky-100">
                <Icon className="h-4 w-4" />
              </div>
              <h4 className="text-sm font-bold text-slate-900">{tip.title}</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{tip.body}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
