import { Bell, CheckCircle2, Mail, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Station, WatchedJourney } from '../types';
import { formatFriendlyDateTime, stationName } from '../utils/format';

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
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    setSaving(true);
    try {
      const note = await onSubscribe(email.trim());
      setFeedback(note);
      setEmail('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your alert right now.');
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async (journeyId: string) => {
    setSendingId(journeyId);
    setError(null);
    setFeedback(null);
    try {
      const msg = await onSendPreviewAlert(journeyId);
      setFeedback(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send preview alert.');
    } finally {
      setSendingId(null);
    }
  };

  return (
    <section className="frost-card p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Get a free warning before you leave home
            </h3>
            <p className="mt-0.5 max-w-xl text-sm text-slate-500">
              We automatically re-check your train 12 hours, 6 hours, and 3 hours before departure
              and email you if winter fog puts your connection at risk.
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
              placeholder="Enter your email address (e.g. anushka@gmail.com)"
              className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            <Bell className="h-4 w-4" />
            {saving ? 'Setting up alerts...' : 'Watch This Trip'}
          </button>
        </form>
      ) : (
        <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
          Check a journey above first, then enter your email here to activate pre-departure alerts.
        </p>
      )}

      {feedback && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Saved Watched Trips */}
      {watchedJourneys.length > 0 && (
        <div className="mt-6 border-t border-slate-100 pt-5">
          <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-400">
            Your watched trips ({watchedJourneys.length})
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
                  ? 'High Risk'
                  : trip.last_risk_level === 'AT_RISK'
                    ? 'Tight Connection'
                    : 'Looks Safe';

              return (
                <div
                  key={trip.journey_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-4 py-3.5"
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
                      {stationName(trip.boarding_station, stationsByCode)} →{' '}
                      {stationName(trip.alighting_station, stationsByCode)} · Onward:{' '}
                      <strong className="text-slate-700">{trip.connection.label}</strong> (
                      {formatFriendlyDateTime(trip.connection.departure_iso)})
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      Alerts sent to {trip.email}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sendingId === trip.journey_id}
                      onClick={() => handlePreview(trip.journey_id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-50 disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      {sendingId === trip.journey_id ? 'Sending...' : 'Send Preview Email'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveJourney(trip.journey_id)}
                      aria-label="Stop watching trip"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
