import { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearCalendarToken,
  initCalendarAuth,
  signInWithGoogleCalendar,
  signOutGoogleCalendar,
} from './calendarAuth';
import {
  AspectRatio,
  SOCIAL_AD_LIBRARY,
  SOCIAL_PLATFORMS,
  SocialAdTemplate,
} from './adLibrary';

interface CalendarEventItem {
  id: string;
  summary?: string;
  description?: string;
  htmlLink?: string;
  recurrence?: string[];
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

type LibraryFilter = 'all' | 'ecosystem' | 'flagship' | 'holiday';

interface PendingAction {
  kind: 'daily-reminder' | 'schedule-post' | 'delete-event';
  title: string;
  summary: string;
  description?: string;
  date?: string;
  time?: string;
  platforms?: string[];
  ratio?: AspectRatio;
  leadMinutes?: number;
  eventId?: string;
  eventLabel?: string;
}

const DEFAULT_TZ =
  typeof Intl !== 'undefined'
    ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'
    : 'Asia/Kolkata';

function formatEventTime(ev: CalendarEventItem): string {
  const raw = ev.start?.dateTime || ev.start?.date;
  if (!raw) return 'Unscheduled';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return ev.start?.dateTime
    ? d.toLocaleString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : d.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
}

function buildIsoStartEnd(dateStr: string, timeStr: string, durationMin = 30) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const start = new Date(y, (m || 1) - 1, d || 1, hh || 10, mm || 0, 0);
  const end = new Date(start.getTime() + durationMin * 60_000);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

function todayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildEventDescription(
  brand: string,
  title: string,
  ratio: AspectRatio,
  prompt: string,
  caption: string,
  hashtags: string,
  platforms: string[]
) {
  return [
    `BRAND: ${brand}`,
    `POST: ${title}`,
    `PLATFORMS: ${platforms.join(', ') || 'Instagram, LinkedIn'}`,
    `ASPECT RATIO: ${ratio}`,
    '',
    '--- IMAGE PROMPT (COPY & PASTE) ---',
    prompt.trim(),
    '',
    '--- CAPTION ---',
    caption.trim(),
    '',
    '--- HASHTAGS ---',
    hashtags.trim(),
    '',
    'Created with Brillianex Social Calendar Studio',
  ].join('\n');
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export default function SocialCalendarStudio() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Live Google Calendar state
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [showAllEvents, setShowAllEvents] = useState(false);

  // Daily Reminder controls
  const [dailyTime, setDailyTime] = useState('10:00');
  const [dailyLeadMin, setDailyLeadMin] = useState(10);
  const [dailyPlatforms, setDailyPlatforms] = useState<string[]>([
    'Instagram',
    'LinkedIn',
    'WhatsApp',
  ]);

  // Ad Library controls
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [search, setSearch] = useState('');
  const [ratio, setRatio] = useState<AspectRatio>('1:1');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Custom Ad Composer
  const [customBrand, setCustomBrand] = useState('PrahariX');
  const [customTitle, setCustomTitle] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [customCaption, setCustomCaption] = useState('');
  const [customHashtags, setCustomHashtags] = useState('#BrillianexSolutions #GovTechIndia');
  const [customDate, setCustomDate] = useState(todayDateInput());
  const [customTime, setCustomTime] = useState('10:00');
  const [customPlatforms, setCustomPlatforms] = useState<string[]>(['Instagram', 'LinkedIn']);

  // Confirmation modal & status feedback
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [mutating, setMutating] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const fetchCalendarEvents = useCallback(async (accessToken: string) => {
    setLoadingEvents(true);
    setCalendarError(null);
    try {
      const timeMin = new Date(Date.now() - 60 * 60_000).toISOString();
      const url =
        'https://www.googleapis.com/calendar/v3/calendars/primary/events?' +
        new URLSearchParams({
          timeMin,
          maxResults: '40',
          singleEvents: 'false',
        }).toString();

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.status === 401) {
        clearCalendarToken();
        setToken(null);
        setNeedsAuth(true);
        setAuthNotice('Your Google Calendar session expired. Please sign in again.');
        return;
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error?.message || `Calendar request failed (${res.status}).`);
      }
      const data = await res.json();
      const items: CalendarEventItem[] = Array.isArray(data.items) ? data.items : [];
      items.sort((a, b) => {
        const ta = new Date(a.start?.dateTime || a.start?.date || 0).getTime();
        const tb = new Date(b.start?.dateTime || b.start?.date || 0).getTime();
        return ta - tb;
      });
      setEvents(items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Google Calendar events.';
      setCalendarError(msg);
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    const unsub = initCalendarAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
        void fetchCalendarEvents(accessToken);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsub;
  }, [fetchCalendarEvents]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const { user: signedInUser, accessToken } = await signInWithGoogleCalendar();
      setUser(signedInUser);
      setToken(accessToken);
      setNeedsAuth(false);
      await fetchCalendarEvents(accessToken);
    } catch {
      setAuthNotice('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogleCalendar();
    setUser(null);
    setToken(null);
    setEvents([]);
    setNeedsAuth(true);
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1800);
    } catch {
      showToast('err', 'Clipboard access was blocked by the browser.');
    }
  };

  const togglePlatform = (list: string[], setter: (v: string[]) => void, p: string) => {
    setter(list.includes(p) ? list.filter((x) => x !== p) : [...list, p]);
  };

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SOCIAL_AD_LIBRARY.filter((item) => {
      if (filter !== 'all' && item.category !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        (item.dateLabel || '').toLowerCase().includes(q) ||
        item.caption.toLowerCase().includes(q)
      );
    });
  }, [filter, search]);

  const displayedEvents = useMemo(() => {
    if (showAllEvents) return events;
    return events.filter((ev) => {
      const s = (ev.summary || '').toLowerCase();
      return (
        s.includes('[social]') ||
        s.includes('[ad]') ||
        s.includes('post') ||
        s.includes('brillianex') ||
        (ev.description || '').includes('Brillianex Social Calendar Studio')
      );
    });
  }, [events, showAllEvents]);

  const openScheduleModal = (tpl: SocialAdTemplate) => {
    const promptText = tpl.prompts[ratio];
    const defaultDate = tpl.suggestedDate || todayDateInput();
    setPendingAction({
      kind: 'schedule-post',
      title: tpl.title,
      summary: `[AD] ${tpl.brand} — ${tpl.title}`,
      description: buildEventDescription(
        tpl.brand,
        tpl.title,
        ratio,
        promptText,
        tpl.caption,
        tpl.hashtags,
        tpl.defaultPlatforms
      ),
      date: defaultDate,
      time: dailyTime,
      platforms: [...tpl.defaultPlatforms],
      ratio,
      leadMinutes: dailyLeadMin,
    });
  };

  const openDailyReminderModal = () => {
    const starter = SOCIAL_AD_LIBRARY[0];
    setPendingAction({
      kind: 'daily-reminder',
      title: 'Daily Social Media Ad Reminder',
      summary: '[SOCIAL] Post 1 Brillianex Ad Today',
      description: [
        'DAILY REMINDER: Post at least 1 social media ad today.',
        `TARGET PLATFORMS: ${dailyPlatforms.join(', ') || 'Instagram, LinkedIn'}`,
        '',
        'Quick workflow:',
        '1. Open the Brillianex Social Calendar Studio (/?scene=social).',
        '2. Pick today’s Ecosystem Brand, Flagship, or 2027 Holiday ad.',
        '3. Copy the image prompt (16:9 / 1:1 / 9:16), generate your image, and copy-paste caption + hashtags.',
        '',
        `Sample starter prompt (${starter.brand}):`,
        starter.prompts['1:1'],
        '',
        'Created with Brillianex Social Calendar Studio',
      ].join('\n'),
      date: todayDateInput(),
      time: dailyTime,
      platforms: [...dailyPlatforms],
      leadMinutes: dailyLeadMin,
    });
  };

  const openCustomScheduleModal = () => {
    if (!customTitle.trim() || !customPrompt.trim()) {
      showToast('err', 'Please add a post title and image prompt first.');
      return;
    }
    setPendingAction({
      kind: 'schedule-post',
      title: customTitle.trim(),
      summary: `[AD] ${customBrand.trim() || 'Brillianex'} — ${customTitle.trim()}`,
      description: buildEventDescription(
        customBrand.trim() || 'Brillianex Solutions',
        customTitle.trim(),
        ratio,
        customPrompt,
        customCaption,
        customHashtags,
        customPlatforms
      ),
      date: customDate,
      time: customTime,
      platforms: [...customPlatforms],
      ratio,
      leadMinutes: dailyLeadMin,
    });
  };

  const executePendingAction = async () => {
    if (!pendingAction || !token) return;
    setMutating(true);
    try {
      if (pendingAction.kind === 'delete-event' && pendingAction.eventId) {
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
            pendingAction.eventId
          )}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.status === 401) {
          clearCalendarToken();
          setNeedsAuth(true);
          setPendingAction(null);
          return;
        }
        if (!res.ok && res.status !== 204) {
          throw new Error(`Could not delete event (${res.status}).`);
        }
        setEvents((prev) => prev.filter((e) => e.id !== pendingAction.eventId));
        showToast('ok', 'Event removed from Google Calendar.');
        setPendingAction(null);
        return;
      }

      const dateStr = pendingAction.date || todayDateInput();
      const timeStr = pendingAction.time || '10:00';
      const { startIso, endIso } = buildIsoStartEnd(dateStr, timeStr, 30);

      const body: Record<string, unknown> = {
        summary: pendingAction.summary,
        description: pendingAction.description || '',
        start: { dateTime: startIso, timeZone: DEFAULT_TZ },
        end: { dateTime: endIso, timeZone: DEFAULT_TZ },
        reminders: {
          useDefault: false,
          overrides: [
            { method: 'popup', minutes: pendingAction.leadMinutes ?? 10 },
            { method: 'email', minutes: Math.max(30, pendingAction.leadMinutes ?? 10) },
          ],
        },
      };
      if (pendingAction.kind === 'daily-reminder') {
        body.recurrence = ['RRULE:FREQ=DAILY'];
      }

      const res = await fetch(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        }
      );

      if (res.status === 401) {
        clearCalendarToken();
        setNeedsAuth(true);
        setPendingAction(null);
        return;
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error?.message || `Calendar save failed (${res.status}).`);
      }

      showToast(
        'ok',
        pendingAction.kind === 'daily-reminder'
          ? `Daily reminder scheduled for ${timeStr} (${DEFAULT_TZ}).`
          : `Scheduled "${pendingAction.title}" on Google Calendar.`
      );
      setPendingAction(null);
      await fetchCalendarEvents(token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Calendar update failed.';
      showToast('err', msg);
    } finally {
      setMutating(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A101D] text-slate-200">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-amber-300" />
          <p className="text-sm text-slate-400">Checking Google Calendar session…</p>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0A101D] px-4 py-12 text-slate-100">
        <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#101828] p-8 shadow-2xl">
          <div className="inline-flex items-center gap-2 rounded-md border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 font-mono text-[11px] font-semibold tracking-wider text-amber-300 uppercase">
            <Calendar className="h-3.5 w-3.5" />
            Google Calendar · Social Studio
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-white">
            Brillianex Social Ad &amp; Reminder Studio
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
            Connect your <strong>Google Calendar</strong> to set a daily recurring reminder to post
            at least one ad every day, view your upcoming scheduled posts, and save ready-to-copy{' '}
            <strong>16:9, 1:1, and 9:16 image prompts, captions, and hashtags</strong> for every
            Brillianex brand and 2027 Indian holiday.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            External social platforms (Instagram, LinkedIn, X, and personal WhatsApp) do not allow
            direct auto-posting from here—so every scheduled post is placed neatly in Google
            Calendar for quick copy-paste publishing.
          </p>

          {authNotice && (
            <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {authNotice}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={isSigningIn}
              className="inline-flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <GoogleMark />
              <span>{isSigningIn ? 'Connecting…' : 'Sign in with Google'}</span>
            </button>

            <a
              href="/"
              className="rounded-lg border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
            >
              ← Back to Brillianex Site
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A101D] text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0A101D]/95 px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-400/30 bg-amber-400/10 text-amber-300">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">Brillianex Social Calendar Studio</h1>
              <p className="text-[11px] text-slate-400">
                Daily ad reminders · 2027 India &amp; religious holidays · Copy-ready prompts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {user?.email && (
              <span className="hidden rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 md:inline">
                {user.email}
              </span>
            )}
            <a
              href="/"
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
            >
              Main Site
            </a>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-rose-400/60 hover:text-rose-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {toast && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm ${
              toast.kind === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Top Row: Daily Reminder + Upcoming Live Calendar Queue */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Daily Recurring Reminder */}
          <div className="rounded-2xl border border-slate-800 bg-[#101828] p-5 lg:col-span-5">
            <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-amber-300 uppercase">
              <Clock className="h-3.5 w-3.5" />
              Daily Posting Reminder
            </div>
            <h2 className="mt-1.5 text-lg font-bold text-white">Post at least 1 ad every day</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Adds a recurring daily event with pop-up and email alerts to your primary Google
              Calendar ({DEFAULT_TZ}).
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-300">Daily Time</span>
                <input
                  type="time"
                  value={dailyTime}
                  onChange={(e) => setDailyTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-slate-300">Alert Lead Time</span>
                <select
                  value={dailyLeadMin}
                  onChange={(e) => setDailyLeadMin(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value={0}>At posting time</option>
                  <option value={10}>10 min before</option>
                  <option value={30}>30 min before</option>
                  <option value={60}>1 hour before</option>
                </select>
              </label>
            </div>

            <div className="mt-3">
              <span className="text-[11px] font-medium text-slate-300">Target Platforms</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {SOCIAL_PLATFORMS.map((p) => {
                  const active = dailyPlatforms.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => togglePlatform(dailyPlatforms, setDailyPlatforms, p)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={openDailyReminderModal}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-300"
            >
              <Calendar className="h-4 w-4" />
              Set Daily Reminder in Google Calendar
            </button>
          </div>

          {/* Live Google Calendar Queue */}
          <div className="rounded-2xl border border-slate-800 bg-[#101828] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">Upcoming Google Calendar Queue</h2>
                <p className="text-xs text-slate-400">
                  Live events from your connected Google Calendar
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAllEvents((v) => !v)}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-slate-500 hover:text-white"
                >
                  {showAllEvents ? 'Social Only' : 'Show All Events'}
                </button>
                <button
                  type="button"
                  onClick={() => token && void fetchCalendarEvents(token)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-cyan-400/60"
                >
                  <RefreshCw className="h-3 w-3" />
                  Refresh
                </button>
              </div>
            </div>

            {calendarError && (
              <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {calendarError}
              </div>
            )}

            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
              {loadingEvents ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((k) => (
                    <div
                      key={k}
                      className="h-14 animate-pulse rounded-lg border border-slate-800 bg-slate-900/80"
                    />
                  ))}
                </div>
              ) : displayedEvents.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 px-4 py-8 text-center">
                  <p className="text-sm font-medium text-slate-300">
                    {showAllEvents
                      ? 'No upcoming events found on your calendar.'
                      : 'No Brillianex social reminders or ads scheduled yet.'}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Use &ldquo;Set Daily Reminder&rdquo; or schedule any ad card below to populate
                    your Google Calendar queue.
                  </p>
                </div>
              ) : (
                displayedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-white">
                          {ev.summary || '(Untitled event)'}
                        </span>
                        {ev.recurrence && ev.recurrence.length > 0 && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-300">
                            Recurring
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">{formatEventTime(ev)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {ev.htmlLink && (
                        <a
                          href={ev.htmlLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md border border-slate-700 p-1.5 text-slate-300 hover:border-cyan-400/60 hover:text-cyan-200"
                          title="Open in Google Calendar"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setPendingAction({
                            kind: 'delete-event',
                            title: 'Delete Calendar Event',
                            summary: ev.summary || '(Untitled event)',
                            eventId: ev.id,
                            eventLabel: `${ev.summary || '(Untitled)'} · ${formatEventTime(ev)}`,
                          })
                        }
                        className="rounded-md border border-slate-700 p-1.5 text-slate-300 hover:border-rose-400/60 hover:text-rose-300"
                        title="Delete from Google Calendar"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Custom Ad Post Composer */}
        <section className="rounded-2xl border border-slate-800 bg-[#101828] p-5">
          <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            Custom Ad Card Composer
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Write a custom image prompt &amp; caption and schedule it straight to Google Calendar.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
            <input
              type="text"
              value={customBrand}
              onChange={(e) => setCustomBrand(e.target.value)}
              placeholder="Brand (e.g. PrahariX)"
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="Post title"
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none md:col-span-1"
            />
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
            <input
              type="time"
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <textarea
              rows={2}
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder={`Image generation prompt (${ratio})…`}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
            <textarea
              rows={2}
              value={customCaption}
              onChange={(e) => setCustomCaption(e.target.value)}
              placeholder="Caption to copy-paste when posting…"
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={customHashtags}
                onChange={(e) => setCustomHashtags(e.target.value)}
                placeholder="#Hashtags"
                className="w-64 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
              {SOCIAL_PLATFORMS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => togglePlatform(customPlatforms, setCustomPlatforms, p)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                    customPlatforms.includes(p)
                      ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={openCustomScheduleModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300"
            >
              <Plus className="h-3.5 w-3.5" />
              Schedule Custom Ad
            </button>
          </div>
        </section>

        {/* Ad Prompt & 2027 Holiday Library */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 p-1">
              {(
                [
                  ['all', `All (${SOCIAL_AD_LIBRARY.length})`],
                  ['ecosystem', 'Ecosystem (10)'],
                  ['flagship', 'Flagships (3)'],
                  ['holiday', '2027 Holidays'],
                ] as Array<[LibraryFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    filter === key
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 p-1">
                {(['16:9', '1:1', '9:16'] as AspectRatio[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRatio(r)}
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                      ratio === r
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search brand or holiday…"
                  className="w-52 rounded-lg border border-slate-700 bg-slate-900 py-1.5 pr-3 pl-8 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredTemplates.map((tpl) => {
              const activePrompt = tpl.prompts[ratio];
              const fullPack = `${tpl.brand} — ${tpl.title}\nRatio: ${ratio}\n\nIMAGE PROMPT:\n${activePrompt}\n\nCAPTION:\n${tpl.caption}\n\n${tpl.hashtags}`;
              const pKey = `${tpl.id}-prompt-${ratio}`;
              const cKey = `${tpl.id}-caption`;
              const fKey = `${tpl.id}-full-${ratio}`;

              return (
                <article
                  key={tpl.id}
                  className="flex flex-col rounded-2xl border border-slate-800 bg-[#101828] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[10px] font-semibold tracking-wider text-cyan-300 uppercase">
                        {tpl.brand}
                        {tpl.dateLabel ? ` · ${tpl.dateLabel}` : ''}
                      </div>
                      <h3 className="mt-0.5 text-base font-bold text-white">{tpl.title}</h3>
                    </div>
                    {tpl.badge && (
                      <span className="rounded-md border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                        {tpl.badge}
                      </span>
                    )}
                    {tpl.note && (
                      <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-300">
                        {tpl.note}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold text-amber-300 uppercase">
                        Image Prompt ({ratio})
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(pKey, activePrompt)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                      >
                        {copiedKey === pKey ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedKey === pKey ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">{activePrompt}</p>
                  </div>

                  <div className="mt-2.5 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold text-slate-400 uppercase">
                        Caption &amp; Hashtags
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyText(cKey, `${tpl.caption}\n\n${tpl.hashtags}`)}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                      >
                        {copiedKey === cKey ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedKey === cKey ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-200">{tpl.caption}</p>
                    <p className="mt-1.5 font-mono text-[11px] text-cyan-300">{tpl.hashtags}</p>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                    <button
                      type="button"
                      onClick={() => void copyText(fKey, fullPack)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
                    >
                      {copiedKey === fKey ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedKey === fKey ? 'Copied Pack' : 'Copy Full Pack'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openScheduleModal(tpl)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      Schedule to Calendar
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      {/* Explicit Confirmation Modal for ALL Calendar Mutations (Create / Recurring / Delete) */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 py-6"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#101828] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {pendingAction.kind === 'delete-event'
                    ? 'Confirm Event Deletion'
                    : pendingAction.kind === 'daily-reminder'
                      ? 'Confirm Daily Recurring Reminder'
                      : 'Confirm Schedule to Google Calendar'}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {pendingAction.kind === 'delete-event'
                    ? 'This will permanently remove the event from your Google Calendar.'
                    : 'Review the event details below before saving to your primary Google Calendar.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pendingAction.kind === 'delete-event' ? (
              <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-100">
                Delete <strong>{pendingAction.eventLabel}</strong>?
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div>
                  <span className="text-[11px] font-medium text-slate-300">Event Title</span>
                  <input
                    type="text"
                    value={pendingAction.summary}
                    onChange={(e) =>
                      setPendingAction({ ...pendingAction, summary: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-300">
                      {pendingAction.kind === 'daily-reminder' ? 'Start Date' : 'Publish Date'}
                    </span>
                    <input
                      type="date"
                      value={pendingAction.date || todayDateInput()}
                      onChange={(e) =>
                        setPendingAction({ ...pendingAction, date: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-300">Time ({DEFAULT_TZ})</span>
                    <input
                      type="time"
                      value={pendingAction.time || '10:00'}
                      onChange={(e) =>
                        setPendingAction({ ...pendingAction, time: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
                    />
                  </label>
                </div>
                {pendingAction.kind === 'daily-reminder' && (
                  <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                    Repeats <strong>every day</strong> with pop-up and email reminders so you never
                    miss a daily ad post.
                  </p>
                )}
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                disabled={mutating}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executePendingAction()}
                disabled={mutating}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition disabled:opacity-60 ${
                  pendingAction.kind === 'delete-event'
                    ? 'bg-rose-500 text-white hover:bg-rose-400'
                    : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                }`}
              >
                {mutating
                  ? 'Saving…'
                  : pendingAction.kind === 'delete-event'
                    ? 'Confirm Delete'
                    : 'Confirm & Save to Calendar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
