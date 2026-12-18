import { ArrowRight, Bus, Calendar, Clock, Plane, Search, Sparkles, TrainFront } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { AnalyzeRequest, ConnectionMode, Station, TrainSchedule } from '../types';
import {
  addDaysIso,
  getTomorrowDateIso,
  stationFullLabel,
  stationName,
} from '../utils/format';

interface PresetTrip {
  label: string;
  subtitle: string;
  trainNumber: string;
  boarding: string;
  alighting: string;
  connectionMode: ConnectionMode;
  connectionTrainNumber?: string;
  connectionDest?: string;
  connectionLabel: string;
  connectionTime: string;
  connectionDayOffset: number;
}

const SAMPLE_TRIPS: PresetTrip[] = [
  {
    label: 'Delhi → Prayagraj → Varanasi',
    subtitle: 'Overnight train + morning onward train',
    trainNumber: '12418',
    boarding: 'NDLS',
    alighting: 'PRYJ',
    connectionMode: 'TRAIN',
    connectionTrainNumber: '15003',
    connectionDest: 'BSB',
    connectionLabel: '15003 Chauri Chaura Express',
    connectionTime: '09:15',
    connectionDayOffset: 1,
  },
  {
    label: 'Prayagraj → Delhi → Flight',
    subtitle: 'Overnight train + 11:00 AM flight',
    trainNumber: '12417',
    boarding: 'PRYJ',
    alighting: 'NDLS',
    connectionMode: 'FLIGHT',
    connectionLabel: 'Morning Flight from Delhi (DEL)',
    connectionTime: '11:00',
    connectionDayOffset: 1,
  },
  {
    label: 'Delhi → Kanpur → Lucknow',
    subtitle: 'Howrah Rajdhani + early onward train',
    trainNumber: '12556',
    boarding: 'NDLS',
    alighting: 'CNB',
    connectionMode: 'TRAIN',
    connectionTrainNumber: '11110',
    connectionDest: 'LKO',
    connectionLabel: '11110 Intercity Express',
    connectionTime: '06:30',
    connectionDayOffset: 1,
  },
];

interface Props {
  trains: TrainSchedule[];
  stationsByCode: Record<string, Station>;
  loading: boolean;
  onSubmit: (request: AnalyzeRequest) => void;
  onPresetSelect?: (presetName: string) => void;
}

export function JourneyPlannerForm({
  trains,
  stationsByCode,
  loading,
  onSubmit,
  onPresetSelect,
}: Props) {
  const [trainQuery, setTrainQuery] = useState('');
  const [trainNumber, setTrainNumber] = useState('12418');
  const [boarding, setBoarding] = useState('NDLS');
  const [alighting, setAlighting] = useState('PRYJ');
  const [travelDate, setTravelDate] = useState(getTomorrowDateIso);

  const [connMode, setConnMode] = useState<ConnectionMode>('TRAIN');
  const [connTrainNum, setConnTrainNum] = useState('15003');
  const [connLabel, setConnLabel] = useState('15003 Chauri Chaura Express');
  const [connDest, setConnDest] = useState('BSB');
  const [connDate, setConnDate] = useState(() => addDaysIso(getTomorrowDateIso(), 1));
  const [connTime, setConnTime] = useState('09:15');

  const selectedTrain = useMemo(
    () => trains.find((t) => t.number === trainNumber) ?? trains[0],
    [trains, trainNumber]
  );

  const filteredTrains = useMemo(() => {
    const q = trainQuery.trim().toLowerCase();
    if (!q) return trains;
    return trains.filter(
      (t) =>
        t.number.includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.stops.some((s) => {
          const st = stationsByCode[s.station];
          return (
            s.station.toLowerCase().includes(q) ||
            (st && st.name.toLowerCase().includes(q))
          );
        })
    );
  }, [trains, trainQuery, stationsByCode]);

  const alightingOptions = useMemo(() => {
    if (!selectedTrain) return [];
    const idx = selectedTrain.stops.findIndex((s) => s.station === boarding);
    if (idx < 0) return selectedTrain.stops.slice(1);
    return selectedTrain.stops.slice(idx + 1);
  }, [selectedTrain, boarding]);

  const onwardTrainOptions = useMemo(() => {
    if (!alighting) return [];
    return trains.filter(
      (t) =>
        t.number !== trainNumber &&
        t.stops.some((s) => s.station === alighting && s.dep !== null)
    );
  }, [trains, alighting, trainNumber]);

  // Keep stops & default connection date aligned when train changes
  useEffect(() => {
    if (!selectedTrain) return;
    const stopCodes = selectedTrain.stops.map((s) => s.station);
    let nextBoard = boarding;
    if (!stopCodes.includes(boarding) || stopCodes.indexOf(boarding) === stopCodes.length - 1) {
      nextBoard = selectedTrain.stops[0].station;
      setBoarding(nextBoard);
    }
    const bIdx = stopCodes.indexOf(nextBoard);
    if (!stopCodes.includes(alighting) || stopCodes.indexOf(alighting) <= bIdx) {
      const fallbackAlight = selectedTrain.stops[selectedTrain.stops.length - 1].station;
      setAlighting(fallbackAlight);
    }
  }, [selectedTrain]);

  const applyPreset = (preset: PresetTrip) => {
    const baseDate = getTomorrowDateIso();
    setTrainQuery('');
    setTrainNumber(preset.trainNumber);
    setBoarding(preset.boarding);
    setAlighting(preset.alighting);
    setTravelDate(baseDate);
    setConnMode(preset.connectionMode);
    setConnTrainNum(preset.connectionTrainNumber || '');
    setConnDest(preset.connectionDest || '');
    setConnLabel(preset.connectionLabel);
    const nextConnDate = addDaysIso(baseDate, preset.connectionDayOffset);
    setConnDate(nextConnDate);
    setConnTime(preset.connectionTime);
    onPresetSelect?.(preset.label);

    onSubmit({
      train_number: preset.trainNumber,
      boarding_station: preset.boarding,
      alighting_station: preset.alighting,
      travel_date: baseDate,
      connection: {
        mode: preset.connectionMode,
        departure_iso: `${nextConnDate}T${preset.connectionTime}`,
        label: preset.connectionLabel,
        train_number: preset.connectionTrainNumber || null,
        destination_station: preset.connectionDest || null,
      },
    });
  };

  const handleSelectOnwardTrain = (num: string) => {
    setConnTrainNum(num);
    if (!num) return;
    const chosen = trains.find((t) => t.number === num);
    if (!chosen) return;
    const depStop = chosen.stops.find((s) => s.station === alighting);
    setConnLabel(`${chosen.number} ${chosen.name}`);
    setConnDest(chosen.destination);
    if (depStop?.dep) {
      setConnTime(depStop.dep);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrain) return;
    onSubmit({
      train_number: selectedTrain.number,
      boarding_station: boarding,
      alighting_station: alighting,
      travel_date: travelDate,
      connection: {
        mode: connMode,
        departure_iso: `${connDate}T${connTime}`,
        label:
          connLabel.trim() ||
          (connMode === 'FLIGHT'
            ? `Onward Flight from ${stationName(alighting, stationsByCode)}`
            : connMode === 'BUS'
              ? `Onward Bus from ${stationName(alighting, stationsByCode)}`
              : 'Onward Train'),
        train_number: connMode === 'TRAIN' && connTrainNum ? connTrainNum : null,
        destination_station: connMode === 'TRAIN' && connDest ? connDest : null,
      },
    });
  };

  return (
    <section className="frost-card p-5 sm:p-7">
      {/* Quick-try preset pills */}
      <div className="mb-6">
        <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          <Sparkles className="h-3.5 w-3.5 text-sky-600" />
          Try a popular winter journey in one click:
        </div>
        <div className="flex flex-wrap gap-2">
          {SAMPLE_TRIPS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyPreset(preset)}
              className="group rounded-xl border border-sky-200/80 bg-sky-50/60 px-3.5 py-2 text-left transition hover:border-sky-400 hover:bg-sky-50"
            >
              <div className="text-xs font-semibold text-sky-900 group-hover:text-sky-700">
                {preset.label}
              </div>
              <div className="text-[11px] text-slate-500">{preset.subtitle}</div>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Your Train */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
              1
            </span>
            <h2 className="text-sm font-bold text-slate-900">Tell us your first train</h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Train Selector */}
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Train number or name
              </label>
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={trainQuery}
                  onChange={(e) => setTrainQuery(e.target.value)}
                  placeholder="Filter by train number, name, or city..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <select
                value={trainNumber}
                onChange={(e) => setTrainNumber(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                {filteredTrains.map((t) => (
                  <option key={t.number} value={t.number}>
                    {t.number} · {t.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Boarding */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Boarding at
              </label>
              <select
                value={boarding}
                onChange={(e) => {
                  const newBoard = e.target.value;
                  setBoarding(newBoard);
                  if (selectedTrain) {
                    const codes = selectedTrain.stops.map((s) => s.station);
                    if (codes.indexOf(alighting) <= codes.indexOf(newBoard)) {
                      setAlighting(selectedTrain.stops[selectedTrain.stops.length - 1].station);
                    }
                  }
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                {selectedTrain?.stops.slice(0, -1).map((st) => (
                  <option key={st.station} value={st.station}>
                    {stationFullLabel(st.station, stationsByCode)}
                  </option>
                ))}
              </select>
              <div className="mt-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Travel date
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="date"
                    value={travelDate}
                    onChange={(e) => {
                      const d = e.target.value;
                      setTravelDate(d);
                      if (selectedTrain) {
                        const aStop = selectedTrain.stops.find((s) => s.station === alighting);
                        const bStop = selectedTrain.stops.find((s) => s.station === boarding);
                        const offset = Math.max(0, (aStop?.day ?? 1) - (bStop?.day ?? 1));
                        setConnDate(addDaysIso(d, offset));
                      }
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </div>
            </div>

            {/* Getting off */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Getting off at
              </label>
              <select
                value={alighting}
                onChange={(e) => {
                  const nextAlight = e.target.value;
                  setAlighting(nextAlight);
                  if (selectedTrain) {
                    const aStop = selectedTrain.stops.find((s) => s.station === nextAlight);
                    const bStop = selectedTrain.stops.find((s) => s.station === boarding);
                    const offset = Math.max(0, (aStop?.day ?? 1) - (bStop?.day ?? 1));
                    setConnDate(addDaysIso(travelDate, offset));
                  }
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                {alightingOptions.map((st) => (
                  <option key={st.station} value={st.station}>
                    {stationFullLabel(st.station, stationsByCode)}
                  </option>
                ))}
              </select>
              {selectedTrain && (
                <p className="mt-2.5 text-xs text-slate-500">
                  Scheduled arrival:{' '}
                  <span className="font-semibold text-slate-700">
                    {selectedTrain.stops.find((s) => s.station === alighting)?.arr || '--:--'}
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Step 2: Your Onward Connection */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                2
              </span>
              <h2 className="text-sm font-bold text-slate-900">
                What are you catching at {stationName(alighting, stationsByCode)}?
              </h2>
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-xs font-semibold">
              {(
                [
                  { id: 'TRAIN', label: 'Train', icon: TrainFront },
                  { id: 'FLIGHT', label: 'Flight', icon: Plane },
                  { id: 'BUS', label: 'Bus / Other', icon: Bus },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setConnMode(id);
                    if (id === 'FLIGHT') {
                      setConnLabel(`Flight from ${stationName(alighting, stationsByCode)}`);
                      setConnTrainNum('');
                      setConnDest('');
                    } else if (id === 'BUS') {
                      setConnLabel(`Bus from ${stationName(alighting, stationsByCode)}`);
                      setConnTrainNum('');
                      setConnDest('');
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                    connMode === id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {connMode === 'TRAIN' && onwardTrainOptions.length > 0 ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Connecting train (optional quick pick)
                </label>
                <select
                  value={connTrainNum}
                  onChange={(e) => handleSelectOnwardTrain(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  <option value="">Other connecting train (enter below)</option>
                  {onwardTrainOptions.map((t) => {
                    const dep = t.stops.find((s) => s.station === alighting)?.dep || '';
                    return (
                      <option key={t.number} value={t.number}>
                        {t.number} · {t.name} ({dep})
                      </option>
                    );
                  })}
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  Connection name
                </label>
                <input
                  type="text"
                  value={connLabel}
                  onChange={(e) => setConnLabel(e.target.value)}
                  placeholder="e.g., IndiGo 6E-2041 or Express Bus"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Connection date
              </label>
              <input
                type="date"
                value={connDate}
                onChange={(e) => setConnDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Departure time
              </label>
              <div className="relative">
                <Clock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="time"
                  value={connTime}
                  onChange={(e) => setConnTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            We check tomorrow's fog forecast and today's incoming train delays along your route.
          </p>
          <button
            type="submit"
            disabled={loading || !selectedTrain}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {loading ? 'Checking fog & train status...' : 'Check My Journey'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </form>
    </section>
  );
}
