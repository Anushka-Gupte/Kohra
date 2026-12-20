import {
  ArrowRight,
  Bus,
  Clock,
  Loader2,
  Plane,
  Search,
  TrainFront,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { lookupTrainApi } from '../api/client';
import { useLanguage } from '../i18n/LanguageContext';
import type { AnalyzeRequest, ConnectionMode, Station, TrainSchedule } from '../types';
import {
  addDaysIso,
  formatFriendlyDateTime,
  getTomorrowDateIso,
  stationFullLabel,
  stationName,
} from '../utils/format';
import ReflectiveCard from './ReflectiveCard';
import StarBorder from './StarBorder';
import TimeWheel from './TimeWheel';
import { WinterDatePicker } from './WinterDatePicker';

interface Props {
  stationsByCode: Record<string, Station>;
  onRegisterStations: (newStations: Station[]) => void;
  loading: boolean;
  onSubmit: (request: AnalyzeRequest) => void;
}

export function JourneyPlannerForm({
  stationsByCode,
  onRegisterStations,
  loading,
  onSubmit,
}: Props) {
  const { lang, t } = useLanguage();
  const [trainInput, setTrainInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [loadedTrain, setLoadedTrain] = useState<TrainSchedule | null>(null);

  const [boarding, setBoarding] = useState('');
  const [alighting, setAlighting] = useState('');
  const [travelDate, setTravelDate] = useState(getTomorrowDateIso);

  const [connMode, setConnMode] = useState<ConnectionMode>('TRAIN');
  const [connLabel, setConnLabel] = useState('');
  const [connDestCode, setConnDestCode] = useState('');
  const [connDate, setConnDate] = useState(() => addDaysIso(getTomorrowDateIso(), 1));
  const [connTime, setConnTime] = useState('09:15');

  const alightingOptions = useMemo(() => {
    if (!loadedTrain) return [];
    const idx = loadedTrain.stops.findIndex((s) => s.station === boarding);
    if (idx < 0) return loadedTrain.stops.slice(1);
    return loadedTrain.stops.slice(idx + 1);
  }, [loadedTrain, boarding]);

  const syncConnectionDateFromStops = (
    train: TrainSchedule,
    boardCode: string,
    alightCode: string,
    baseTravelDate: string
  ) => {
    const bStop = train.stops.find((s) => s.station === boardCode);
    const aStop = train.stops.find((s) => s.station === alightCode);
    const offset = Math.max(0, (aStop?.day ?? 1) - (bStop?.day ?? 1));
    setConnDate(addDaysIso(baseTravelDate, offset));
    if (aStop?.arr) {
      const [h, m] = aStop.arr.split(':').map(Number);
      if (!Number.isNaN(h) && !Number.isNaN(m)) {
        const totalMin = (h * 60 + m + 120) % (24 * 60);
        const nextH = String(Math.floor(totalMin / 60)).padStart(2, '0');
        const nextM = String(totalMin % 60).padStart(2, '0');
        setConnTime(`${nextH}:${nextM}`);
        if (h * 60 + m + 120 >= 24 * 60) {
          setConnDate(addDaysIso(baseTravelDate, offset + 1));
        }
      }
    }
  };

  const handleLookupTrain = async () => {
    const cleaned = trainInput.replace(/\D/g, '').slice(0, 5);
    setTrainInput(cleaned);
    setLookupError(null);

    if (cleaned.length !== 5) {
      setLookupError(
        t(
          'Please enter a valid 5-digit Indian Railways train number (for example, 12418 or 12302).',
          'कृपया 5 अंकों का सही भारतीय रेल ट्रेन नंबर दर्ज करें (जैसे 12418 या 12302)।'
        )
      );
      return;
    }

    setLookingUp(true);
    try {
      const res = await lookupTrainApi(cleaned);
      onRegisterStations(res.stations);
      setLoadedTrain(res.train);
      const firstStop = res.train.stops[0]?.station || '';
      const lastStop = res.train.stops[res.train.stops.length - 1]?.station || '';
      setBoarding(firstStop);
      setAlighting(lastStop);
      syncConnectionDateFromStops(res.train, firstStop, lastStop, travelDate);
    } catch (err) {
      setLoadedTrain(null);
      setLookupError(
        err instanceof Error
          ? err.message
          : t(
              'Could not find that train number. Please try another.',
              'यह ट्रेन नंबर नहीं मिला। कृपया कोई दूसरा नंबर जांचें।'
            )
      );
    } finally {
      setLookingUp(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!loadedTrain || !boarding || !alighting) {
      setLookupError(
        t(
          'Please enter your 5-digit train number and click "Find Train" first.',
          'कृपया पहले 5 अंकों का ट्रेन नंबर डालकर "ट्रेन खोजें" पर क्लिक करें।'
        )
      );
      return;
    }

    const arrivalCity = stationName(alighting, stationsByCode, lang);
    const defaultLabel =
      connMode === 'FLIGHT'
        ? t(`Flight from ${arrivalCity}`, `${arrivalCity} से फ़्लाइट`)
        : connMode === 'BUS'
          ? t(`Bus from ${arrivalCity}`, `${arrivalCity} से बस`)
          : t(`Onward Train from ${arrivalCity}`, `${arrivalCity} से अगली ट्रेन`);

    onSubmit({
      train_number: loadedTrain.number,
      boarding_station: boarding,
      alighting_station: alighting,
      travel_date: travelDate,
      connection: {
        mode: connMode,
        departure_iso: `${connDate}T${connTime}`,
        label: connLabel.trim() || defaultLabel,
        train_number: null,
        destination_station:
          connMode === 'TRAIN' && connDestCode.trim()
            ? connDestCode.trim().toUpperCase()
            : null,
      },
    });
  };

  const arrivalCityLabel = alighting
    ? stationName(alighting, stationsByCode, lang)
    : t('your arrival station', 'आपके उतरने के स्टेशन');

  const scheduledDepartureDisplay = useMemo(() => {
    if (!loadedTrain || !boarding) return null;
    const bStop = loadedTrain.stops.find((s) => s.station === boarding);
    const tStr = bStop?.dep || bStop?.arr;
    if (!tStr) return null;
    return formatFriendlyDateTime(`${travelDate}T${tStr}`, lang);
  }, [loadedTrain, boarding, travelDate, lang]);

  const scheduledArrivalDisplay = useMemo(() => {
    if (!loadedTrain || !boarding || !alighting) return null;
    const bStop = loadedTrain.stops.find((s) => s.station === boarding);
    const aStop = loadedTrain.stops.find((s) => s.station === alighting);
    const tStr = aStop?.arr || aStop?.dep;
    if (!bStop || !aStop || !tStr) return null;
    const dayDelta = Math.max(0, aStop.day - bStop.day);
    const arrivalDate = addDaysIso(travelDate, dayDelta);
    return formatFriendlyDateTime(`${arrivalDate}T${tStr}`, lang);
  }, [loadedTrain, boarding, alighting, travelDate, lang]);

  return (
    <ReflectiveCard
      theme="light"
      tint="#F8FBFF"
      metalness={0.72}
      roughness={0.24}
      blurStrength={5}
      shine={1.25}
      glare={0.8}
      bevel={2.5}
      enableTilt={false}
      width="100%"
      height="auto"
      radius={22}
      flush
    >
      <section className="p-5 sm:p-7">
        <form onSubmit={handleSubmit} className="space-y-6">
        {/* Step 1: Enter Any 5-Digit Indian Railways Train Number */}
        <div className="rounded-xl border border-sky-200/70 bg-white/45 p-4 backdrop-blur-[2px] sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
              1
            </span>
            <h2 className="text-sm font-bold text-slate-900">
              {t('Enter your Indian Railways train', 'अपनी भारतीय रेल ट्रेन का नंबर दर्ज करें')}
            </h2>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={5}
                value={trainInput}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 5);
                  setTrainInput(digits);
                  setLookupError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleLookupTrain();
                  }
                }}
                placeholder={t(
                  'Enter any 5-digit train number (e.g. 12418, 12302, 12919)',
                  'कोई भी 5 अंकों का ट्रेन नंबर लिखें (जैसे 12418, 12302, 12919)'
                )}
                className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <StarBorder
              type="button"
              theme="dark"
              color="#7DD3FC"
              trailColor="#38BDF8"
              backgroundColor="#0F172A"
              textColor="#FFFFFF"
              borderColor="rgba(148, 163, 184, 0.25)"
              radius={12}
              thickness={1.4}
              duration={4}
              glow={0.65}
              sparkle={true}
              hover="lap"
              clickPulse={true}
              disabled={lookingUp || trainInput.length !== 5}
              onClick={() => void handleLookupTrain()}
              className="px-5 py-3 text-sm font-semibold"
            >
              {lookingUp ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('Finding train...', 'ट्रेन खोज रहे हैं...')}
                </>
              ) : (
                <>
                  <TrainFront className="h-4 w-4" />
                  {t('Find Train', 'ट्रेन खोजें')}
                </>
              )}
            </StarBorder>
          </div>

          {lookupError && (
            <p className="mt-2.5 text-xs font-medium text-rose-600">{lookupError}</p>
          )}

          {/* Once Real Train Schedule Loads -> Show Real Stops */}
          {loadedTrain && (
            <div className="mt-4 rounded-xl border border-sky-200/80 bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div>
                  <span className="text-sm font-bold text-slate-900">
                    {loadedTrain.number} · {loadedTrain.name}
                  </span>
                  <span className="ml-2 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
                    {loadedTrain.stops.length} {t('stops', 'स्टॉप')}
                  </span>
                </div>
                <span className="text-xs text-slate-500">
                  {stationName(loadedTrain.origin, stationsByCode, lang)} →{' '}
                  {stationName(loadedTrain.destination, stationsByCode, lang)}
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    {t('Boarding at', 'कहाँ से चढ़ेंगे')}
                  </label>
                  <select
                    value={boarding}
                    onChange={(e) => {
                      const nextBoard = e.target.value;
                      setBoarding(nextBoard);
                      const codes = loadedTrain.stops.map((s) => s.station);
                      let nextAlight = alighting;
                      if (codes.indexOf(alighting) <= codes.indexOf(nextBoard)) {
                        nextAlight = loadedTrain.stops[loadedTrain.stops.length - 1].station;
                        setAlighting(nextAlight);
                      }
                      syncConnectionDateFromStops(loadedTrain, nextBoard, nextAlight, travelDate);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  >
                    {loadedTrain.stops.slice(0, -1).map((st) => (
                      <option key={st.station} value={st.station}>
                        {stationFullLabel(st.station, stationsByCode, lang)}
                      </option>
                    ))}
                  </select>
                  {scheduledDepartureDisplay && (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {t('Scheduled departure:', 'प्रस्थान समय:')}{' '}
                      <strong className="text-slate-700">{scheduledDepartureDisplay}</strong>
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    {t('Getting off at', 'कहाँ उतरेंगे')}
                  </label>
                  <select
                    value={alighting}
                    onChange={(e) => {
                      const nextAlight = e.target.value;
                      setAlighting(nextAlight);
                      syncConnectionDateFromStops(loadedTrain, boarding, nextAlight, travelDate);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  >
                    {alightingOptions.map((st) => (
                      <option key={st.station} value={st.station}>
                        {stationFullLabel(st.station, stationsByCode, lang)}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    {t('Scheduled arrival:', 'निर्धारित आगमन:')}{' '}
                    <strong className="text-slate-700">
                      {scheduledArrivalDisplay || '--:--'}
                    </strong>
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    {t('Boarding date', 'यात्रा की तारीख़')}
                  </label>
                  <WinterDatePicker
                    value={travelDate}
                    onChange={(d) => {
                      setTravelDate(d);
                      syncConnectionDateFromStops(loadedTrain, boarding, alighting, d);
                    }}
                    ariaLabel={t('Boarding date', 'यात्रा की तारीख़')}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Step 2: Your Onward Connection */}
        <div className="rounded-xl border border-sky-200/70 bg-white/45 p-4 backdrop-blur-[2px] sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                2
              </span>
              <h2 className="text-sm font-bold text-slate-900">
                {t(
                  `What are you catching at ${arrivalCityLabel}?`,
                  `${arrivalCityLabel} पर आगे क्या पकड़ना है?`
                )}
              </h2>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 p-1 text-xs font-semibold">
              {(
                [
                  { id: 'TRAIN', label: t('Train', 'ट्रेन'), icon: TrainFront },
                  { id: 'FLIGHT', label: t('Flight', 'फ़्लाइट'), icon: Plane },
                  { id: 'BUS', label: t('Bus / Other', 'बस / अन्य'), icon: Bus },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = connMode === id;
                return (
                  <StarBorder
                    key={id}
                    type="button"
                    theme={active ? 'dark' : 'light'}
                    color={active ? '#E0F2FE' : '#0284C7'}
                    trailColor={active ? '#38BDF8' : '#7DD3FC'}
                    backgroundColor={active ? '#2563EB' : '#FFFFFF'}
                    textColor={active ? '#FFFFFF' : '#475569'}
                    borderColor={active ? 'rgba(191, 219, 254, 0.35)' : 'rgba(203, 213, 225, 0.7)'}
                    radius={8}
                    thickness={1.2}
                    duration={4.5}
                    glow={active ? 0.55 : 0.35}
                    hover={active ? 'brighten' : 'reveal'}
                    clickPulse={true}
                    onClick={() => setConnMode(id)}
                    className="px-3 py-1.5 text-xs font-semibold"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </StarBorder>
                );
              })}
            </div>
          </div>

          <div className="grid items-center gap-5 lg:grid-cols-12">
            {/* Left inputs: Connection name, optional final station, and connection date */}
            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
              <div className={connMode === 'TRAIN' ? 'sm:col-span-1' : 'sm:col-span-2'}>
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  {t('Connection name', 'आगे की ट्रेन / फ़्लाइट का नाम')}
                </label>
                <input
                  type="text"
                  value={connLabel}
                  onChange={(e) => setConnLabel(e.target.value)}
                  placeholder={
                    connMode === 'FLIGHT'
                      ? t('e.g. IndiGo 6E-2041', 'जैसे IndiGo 6E-2041')
                      : connMode === 'BUS'
                        ? t('e.g. Volvo Express Bus', 'जैसे Volvo एक्सप्रेस बस')
                        : t('e.g. 15003 Chauri Chaura Exp', 'जैसे 15003 चौरी चौरा एक्सप्रेस')
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {connMode === 'TRAIN' && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    {t('Final station code (optional)', 'अंतिम स्टेशन कोड (वैकल्पिक)')}
                  </label>
                  <input
                    type="text"
                    maxLength={5}
                    value={connDestCode}
                    onChange={(e) => setConnDestCode(e.target.value.toUpperCase())}
                    placeholder={t('e.g. BSB, LKO, PNBE', 'जैसे BSB, LKO, PNBE')}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm uppercase text-slate-900 placeholder:normal-case placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                  {t('Connection date', 'कनेक्शन की तारीख़')}
                </label>
                <WinterDatePicker
                  value={connDate}
                  onChange={setConnDate}
                  ariaLabel={t('Connection date', 'कनेक्शन की तारीख़')}
                />
              </div>
            </div>

            {/* Right interactive 3D Frosted TimeWheel for Departure Time */}
            <div className="flex flex-col items-start lg:col-span-4 lg:items-end">
              <label className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 lg:w-[248px]">
                <Clock className="h-3.5 w-3.5 text-sky-600" />
                {t('Departure time', 'छूटने का समय')}
                <span className="ml-auto text-[11px] font-medium text-slate-400">
                  {t('Drag or scroll', 'स्क्रॉल करें')}
                </span>
              </label>
              <TimeWheel
                value={connTime}
                onChange={setConnTime}
                format="12h"
                minuteStep={1}
                visibleRows={3}
                rowHeight={34}
                fontSize={18}
                surfaceColor="#EAF3FC"
                selectionColor="#FFFFFF"
                inkColor="#0F172A"
                ariaLabel={t('Onward connection departure time', 'कनेक्शन छूटने का समय')}
                className="w-full sm:w-[248px]"
              />
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            {t(
              'Powered by live train status and real hourly fog forecasts along your exact route.',
              'आपकी ट्रेन की लाइव स्थिति और पूरे रूट के असली कोहरा पूर्वानुमान पर आधारित।'
            )}
          </p>
          <StarBorder
            type="submit"
            theme="dark"
            color="#E0F2FE"
            trailColor="#38BDF8"
            backgroundColor="#1D4ED8"
            textColor="#FFFFFF"
            borderColor="rgba(191, 219, 254, 0.35)"
            radius={12}
            thickness={1.5}
            duration={3.5}
            glow={0.7}
            sparkle={true}
            hover="lap"
            clickPulse={true}
            disabled={loading || !loadedTrain}
            className="w-full px-6 py-3 text-sm font-semibold shadow-sm sm:w-auto"
          >
            {loading
              ? t('Checking live train & fog forecast...', 'लाइव ट्रेन और कोहरे का अनुमान जांच रहे हैं...')
              : t('Check My Journey', 'मेरी यात्रा जांचें')}
            <ArrowRight className="h-4 w-4" />
          </StarBorder>
        </div>
      </form>
      </section>
    </ReflectiveCard>
  );
}
