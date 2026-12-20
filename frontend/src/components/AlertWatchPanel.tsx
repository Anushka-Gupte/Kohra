import { Bell, CheckCircle2, Mail, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import type { Station, WatchedJourney } from '../types';
import { formatFriendlyDateTime, stationName } from '../utils/format';
import FoldSend from './FoldSend';
import ReflectiveCard from './ReflectiveCard';
import StarBorder from './StarBorder';

interface Props {
  hasActiveJourney: boolean;
  watchedJourneys: WatchedJourney[];
  stationsByCode: Record<string, Station>;
  onSubscribe: (email: string) => Promise<string>;
  onSendPreviewAlert: (journeyId: string) => Promise<string>;
  onRemoveJourney: (journeyId: string) => Promise<void>;
}

export function AlertWatchPanel({
  hasActiveJourney,
  watchedJourneys,
  stationsByCode,
  onSubscribe,
  onSendPreviewAlert,
  onRemoveJourney,
}: Props) {
  const { lang, t } = useLanguage();
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!email.trim() || !email.includes('@')) {
      setError(t('Please enter a valid email address.', 'कृपया सही ईमेल पता दर्ज करें।'));
      return;
    }
    setSaving(true);
    try {
      const note = await onSubscribe(email.trim());
      setFeedback(note);
      setEmail('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Could not save your alert right now.', 'अभी आपका अलर्ट सेव नहीं हो सका।')
      );
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async (journeyId: string) => {
    setError(null);
    setFeedback(null);
    try {
      const msg = await onSendPreviewAlert(journeyId);
      setFeedback(msg);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Could not send preview alert.', 'प्रीव्यू अलर्ट नहीं भेजा जा सका।')
      );
      throw err;
    }
  };

  return (
    <ReflectiveCard
      theme="light"
      tint="#F8FBFF"
      metalness={0.72}
      roughness={0.24}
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
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/85 text-blue-600 shadow-sm ring-1 ring-sky-200/70">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {t(
                  'Get a free warning before you leave home',
                  'घर से निकलने से पहले मुफ़्त चेतावनी ईमेल पाएँ'
                )}
              </h3>
              <p className="mt-0.5 max-w-xl text-sm text-slate-600">
                {t(
                  'We automatically re-check your train 12 hours, 6 hours, and 3 hours before departure and email you if winter fog puts your connection at risk.',
                  'हम ट्रेन छूटने से 12 घंटे, 6 घंटे और 3 घंटे पहले अपने-आप जाँच करेंगे और कोहरे से कनेक्शन पर ख़तरा होने पर आपको तुरंत ईमेल भेजेंगे।'
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Email Form */}
        {hasActiveJourney ? (
          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('Enter your email address', 'अपना ईमेल पता लिखें')}
                className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <StarBorder
              type="submit"
              theme="dark"
              color="#7DD3FC"
              trailColor="#38BDF8"
              backgroundColor="#0F172A"
              textColor="#FFFFFF"
              borderColor="rgba(148, 163, 184, 0.25)"
              radius={12}
              thickness={1.4}
              duration={3.8}
              glow={0.65}
              sparkle={true}
              hover="lap"
              clickPulse={true}
              disabled={saving}
              className="px-6 py-3 text-sm font-semibold"
            >
              <Bell className="h-4 w-4" />
              {saving
                ? t('Setting up alerts...', 'अलर्ट चालू कर रहे हैं...')
                : t('Watch This Trip', 'इस यात्रा पर नज़र रखें')}
            </StarBorder>
          </form>
        ) : (
          <p className="mt-4 rounded-xl bg-white/75 px-4 py-3 text-xs text-slate-600 ring-1 ring-slate-200/70 backdrop-blur-sm">
            {t(
              'Check a journey above first, then enter your email here to activate pre-departure alerts.',
              'पहले ऊपर अपनी यात्रा जांचें, फिर मुफ़्त अलर्ट चालू करने के लिए यहाँ अपना ईमेल दर्ज करें।'
            )}
          </p>
        )}

        {feedback && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/95 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/95 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {/* Saved Watched Trips */}
        {watchedJourneys.length > 0 && (
          <div className="mt-6 border-t border-slate-300/60 pt-5">
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
              {t(`Your watched trips (${watchedJourneys.length})`, `आपकी सेव की गई यात्राएँ (${watchedJourneys.length})`)}
            </h4>
            <div className="space-y-3">
              {watchedJourneys.map((trip) => {
                const pillClass =
                  trip.last_risk_level === 'CRITICAL'
                    ? 'bg-rose-50 text-rose-700 ring-rose-200'
                    : trip.last_risk_level === 'AT_RISK'
                      ? 'bg-amber-50 text-amber-800 ring-amber-200'
                      : 'bg-emerald-50 text-emerald-700 ring-emerald-200';
                const riskLabel =
                  trip.last_risk_level === 'CRITICAL'
                    ? t('High Risk', 'ज़्यादा ख़तरा')
                    : trip.last_risk_level === 'AT_RISK'
                      ? t('Tight Connection', 'समय कम है')
                      : t('Looks Safe', 'सुरक्षित');

                return (
                  <div
                    key={trip.journey_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white/80 px-4 py-3.5 backdrop-blur-sm"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {trip.train_number} {trip.train_name}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${pillClass}`}
                        >
                          {riskLabel}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {stationName(trip.boarding_station, stationsByCode, lang)} →{' '}
                        {stationName(trip.alighting_station, stationsByCode, lang)} ·{' '}
                        {t('Onward:', 'आगे:')}{' '}
                        <strong className="text-slate-700">{trip.connection.label}</strong> (
                        {formatFriendlyDateTime(trip.connection.departure_iso, lang)})
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        {t(`Alerts sent to ${trip.email}`, `अलर्ट ईमेल: ${trip.email}`)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <FoldSend
                        onSend={() => handlePreview(trip.journey_id)}
                        label={t('Send Preview Email', 'प्रीव्यू ईमेल भेजें')}
                        pendingLabel={t('Sending', 'भेज रहे हैं')}
                        successLabel={t('Sent', 'भेजा गया')}
                        retryLabel={t('Try again', 'फिर कोशिश करें')}
                        background="#0369A1"
                        color="#F8FAFC"
                        successColor="#6EE7B7"
                        errorColor="#FDA4AF"
                        width={178}
                        height={38}
                        radius={10}
                        foldDuration={460}
                        flightDuration={560}
                        resetDelay={2000}
                      />
                      <StarBorder
                        type="button"
                        theme="light"
                        color="#E11D48"
                        trailColor="#FDA4AF"
                        backgroundColor="#FFFFFF"
                        textColor="#64748B"
                        borderColor="rgba(203, 213, 225, 0.8)"
                        radius={10}
                        thickness={1.2}
                        duration={4.5}
                        glow={0.35}
                        hover="reveal"
                        clickPulse={true}
                        onClick={() => onRemoveJourney(trip.journey_id)}
                        aria-label={t('Stop watching trip', 'यात्रा हटाएँ')}
                        className="p-2"
                      >
                        <Trash2 className="h-4 w-4" />
                      </StarBorder>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </ReflectiveCard>
  );
}
