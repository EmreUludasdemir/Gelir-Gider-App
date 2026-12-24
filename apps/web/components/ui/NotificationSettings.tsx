import { useEffect, useState, type FormEvent } from 'react';
import {
  getSmartNotificationPreferences,
  updateSmartNotificationPreferences,
  type SmartNotificationPreferences,
} from '@/lib/api';
import type { Language } from '@/lib/types';

const options = [
  { key: 'budgetAlerts', tr: 'Bütçe uyarıları', en: 'Budget alerts' },
  { key: 'billReminders', tr: 'Fatura hatırlatmaları', en: 'Bill reminders' },
  { key: 'unusualSpendingAlerts', tr: 'Olağan dışı harcama uyarıları', en: 'Unusual spending alerts' },
  { key: 'weeklyDigest', tr: 'Haftalık özet', en: 'Weekly summary' },
  { key: 'monthlyDigest', tr: 'Aylık özet', en: 'Monthly summary' },
] as const;

export function NotificationSettings({
  language,
  saving,
  setSaving,
}: {
  language: Language;
  saving: boolean;
  setSaving: (saving: boolean) => void;
}) {
  const tr = language === 'tr';
  const [saved, setSaved] = useState<SmartNotificationPreferences>();
  const [changes, setChanges] = useState<Partial<SmartNotificationPreferences>>({});
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveResult, setSaveResult] = useState<'saved' | 'failed'>();
  const dirty = saved && options.some(({ key }) =>
    changes[key] !== undefined && changes[key] !== saved[key]
  );

  useEffect(() => {
    const controller = new AbortController();
    getSmartNotificationPreferences(controller.signal)
      .then((preferences) => {
        if (!controller.signal.aborted) setSaved(preferences);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [loadAttempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || saving) return;

    const updates: Partial<SmartNotificationPreferences> = {};
    for (const { key } of options) {
      const value = changes[key];
      if (value !== undefined && value !== saved[key]) updates[key] = value;
    }

    setSaving(true);
    setSaveResult(undefined);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const result = await updateSmartNotificationPreferences(updates, controller.signal);
      if (!result.success) throw new Error('Preferences were not saved');
      setSaved({ ...saved, ...updates });
      setChanges({});
      setSaveResult('saved');
    } catch {
      setSaveResult('failed');
    } finally {
      window.clearTimeout(timeout);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="border-t border-border pt-4">
      <fieldset disabled={saving} className="min-w-0">
        <legend className="font-medium text-foreground">{tr ? 'Bildirimler' : 'Notifications'}</legend>
        {saved ? (
          <div className="mt-2 divide-y divide-border rounded-xl border border-border">
            {options.map(({ key, ...labels }) => (
              <label key={key} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm text-foreground hover:bg-muted/50">
                {labels[language]}
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  checked={changes[key] ?? saved[key]}
                  onChange={(event) => {
                    setChanges({ ...changes, [key]: event.target.checked });
                    setSaveResult(undefined);
                  }}
                />
              </label>
            ))}
          </div>
        ) : loadFailed ? (
          <div className="mt-2 space-y-2 text-sm">
            <p role="alert" className="text-destructive">
              {tr ? 'Bildirim tercihleri yüklenemedi.' : 'Could not load notification preferences.'}
            </p>
            <button type="button" className="min-h-11 rounded-lg border border-border px-3 font-medium"
              onClick={() => {
                setLoadFailed(false);
                setLoadAttempt((attempt) => attempt + 1);
              }}
            >
              {tr ? 'Tekrar dene' : 'Try again'}
            </button>
          </div>
        ) : (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {tr ? 'Bildirim tercihleri yükleniyor…' : 'Loading notification preferences…'}
          </p>
        )}
      </fieldset>
      {saved && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={!dirty || saving}
            className="min-h-11 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {tr ? 'Bildirimleri kaydet' : 'Save notifications'}
          </button>
          <p role="status" className="text-sm text-muted-foreground">
            {saving && (tr ? 'Kaydediliyor…' : 'Saving…')}
            {saveResult === 'saved' && (tr ? 'Bildirim tercihleri kaydedildi.' : 'Notification preferences saved.')}
          </p>
          {saveResult === 'failed' && (
            <p role="alert" className="text-sm text-destructive">
              {tr ? 'Tercihler kaydedilemedi. Tekrar kaydetmeyi deneyin.' : 'Could not save preferences. Try saving again.'}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
