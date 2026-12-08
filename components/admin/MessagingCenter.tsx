'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  renderTemplate,
  buildSiteLink,
  buildWhatsAppLink,
  greetingForParty,
} from '@/src/admin/messageTemplates.js';
import {
  MESSAGE_LEVELS,
  levelProgress,
  stepLabel,
  templateVariants,
  variantForGroup,
  variantTemplateName,
} from '@/src/messaging/messageLevels.js';
import TemplateVariants from './TemplateVariants';
import TemplateEditor from './TemplateEditor';
import SendConfirm, { type SentConfirmation } from './SendConfirm';
import { openInNewTab, savePending } from '@/src/messaging/pendingSend.js';
import { useToast } from '@/components/Toast';

export type MessageTemplate = {
  id: string;
  name: string;
  label: string;
  body: string;
  channel: string;
  imageUrl?: string | null;
  /** Guest groups this wording is sent to (Main invitation only). */
  groups?: string[];
};

type Recipient = {
  id: string;
  code: string;
  name: string;
  relationship: string;
  rsvpStatus: string;
  whatsappNumber: string | null;
  /** Where the party sits, for [TableNumber]: table names, "" while unseated (Action 68). */
  tableName: string;
  messageEvents: { eventName: string; isCompleted: boolean }[];
  answeredInFull: boolean;
};

type LevelProgress = {
  key: string;
  number: number;
  label: string;
  done: number;
  total: number;
  percent: number;
};

/** Who each level is normally for, so picking a level also picks the right audience. */
const DEFAULT_AUDIENCE: Record<string, string> = {
  main_invitation: 'all',
  guest_code: 'all',
  rsvp_reminder: 'pending',
  table_update: 'accepted',
};

type Audience = {
  recipients: Recipient[];
  noNumberCount: number;
  noTableCount: number;
  notNeededCount: number;
  alreadySentCount: number;
};

type LogEntry = {
  id: string;
  guestName: string;
  guestCode: string;
  templateLabel: string;
  sentAt: string | null;
  status: string;
};

const STATUSES = [
  { value: 'pending', label: 'Pending RSVP' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'declined', label: 'Declined' },
  { value: 'all', label: 'Everyone' },
];

const EMPTY_AUDIENCE: Audience = { recipients: [], noNumberCount: 0, noTableCount: 0, notNeededCount: 0, alreadySentCount: 0 };

/** The guest's level ticks and percent, shown under their number while working through a run. */
function GuestTicks({ guest }: { guest: Recipient }) {
  const { levels, doneCount, total, percent } = levelProgress(guest.messageEvents, guest);

  return (
    <p className="-mt-3 mb-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
      {levels.map((entry) => (
        <span key={entry.key} className={entry.done ? 'text-emerald-700' : 'text-slate-400'}>
          {entry.notNeeded ? '–' : entry.done ? '✓' : '○'} {stepLabel(entry)} · {entry.label}
          {entry.notNeeded && ' (not needed)'}
        </span>
      ))}
      <span className="font-stat">
        {doneCount}/{total} · {percent}%
      </span>
    </p>
  );
}

function formatSentAt(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString('en-GB');
}

/**
 * WhatsApp messaging center (PRD P1-06/P1-07).
 *
 * "Bulk send" with wa.me links is a worklist, not a broadcast: the admin picks
 * a template and an audience, then steps through recipients one at a time.
 * Each one opens WhatsApp with the message pre-filled and records a MessageLog
 * entry so the next run can skip whoever has already been handled.
 */
export default function MessagingCenter({
  templates: initialTemplates,
  categories,
  siteUrl,
  weddingDate,
  venueName,
  party,
}: {
  party: 'bride' | 'groom';
  templates: MessageTemplate[];
  categories: string[];
  siteUrl: string;
  weddingDate: string;
  venueName: string;
}) {
  const [templateList, setTemplateList] = useState(initialTemplates);
  const [levelKey, setLevelKey] = useState(MESSAGE_LEVELS[0].key);
  // Which of the level's wordings is open in the editor (1 = the first).
  const [variantNo, setVariantNo] = useState(1);
  const [status, setStatus] = useState(DEFAULT_AUDIENCE[MESSAGE_LEVELS[0].key]);
  const [progress, setProgress] = useState<LevelProgress[]>([]);
  const [relationship, setRelationship] = useState('all');
  const [skipSent, setSkipSent] = useState(true);

  const [audience, setAudience] = useState<Audience>(EMPTY_AUDIENCE);
  const [loading, setLoading] = useState(true);

  // null = not started; otherwise the index of the recipient being worked on.
  const [queueIndex, setQueueIndex] = useState<number | null>(null);
  // null = show the freshly rendered template; a string = the admin's edit.
  const [draft, setDraft] = useState<string | null>(null);

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [csrfToken, setCsrfToken] = useState('');
  const [busy, setBusy] = useState(false);
  const showToast = useToast();

  // Guards against an older in-flight audience request overwriting a newer one.
  const requestId = useRef(0);

  const level = MESSAGE_LEVELS.find((entry) => entry.key === levelKey) ?? MESSAGE_LEVELS[0];
  const variants = templateVariants(level, templateList);
  const openVariant = variants.find((entry) => entry.variant === variantNo) ?? variants[0];
  const levelTemplate = templateList.find((entry) => entry.name === level.templateName);
  // The wording being edited, or its default until one is saved.
  const templateBody = openVariant.body;

  const loadLogs = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/messages/log');
      const data = await res.json();
      if (data.success) setLogs(data.logs);
    } catch {
      // The log is supporting detail — a failure here must not block sending.
    }
  }, []);

  const loadAudience = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);

    const params = new URLSearchParams({
      status,
      relationship,
      level: levelKey,
      skipSent: String(skipSent),
    });

    try {
      const res = await fetch('/api/admin/messages?' + params.toString());
      const data = await res.json();
      if (id !== requestId.current) return; // a newer request already answered
      if (data.success) {
        setAudience({
          recipients: data.recipients,
          noNumberCount: data.noNumberCount,
          noTableCount: data.noTableCount ?? 0,
          notNeededCount: data.notNeededCount ?? 0,
          alreadySentCount: data.alreadySentCount,
        });
        setProgress(data.progress ?? []);
      } else {
        showToast({ kind: 'error', text: data.message || 'Could not load the audience.' });
      }
    } catch {
      if (id === requestId.current) {
        showToast({ kind: 'error', text: 'Could not load the audience.' });
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [status, relationship, levelKey, skipSent, showToast]);

  useEffect(() => {
    fetch('/api/csrf')
      .then((res) => res.json())
      .then((data) => setCsrfToken(data.token))
      .catch(() => showToast({ kind: 'error', text: 'Could not reach the server.' }));

    const timer = setTimeout(loadLogs, 0);
    return () => clearTimeout(timer);
  }, [loadLogs, showToast]);

  // Re-read the saved templates whenever this tab is shown again, so a change made on
  // another device or tab is never sent from a stale copy.
  useEffect(() => {
    async function refreshTemplates() {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/api/admin/message-templates', { cache: 'no-store' });
        const data = await res.json();
        if (data.success) setTemplateList(data.templates);
      } catch {
        // Keep the current copy if the fresh read fails.
      }
    }
    document.addEventListener('visibilitychange', refreshTemplates);
    window.addEventListener('focus', refreshTemplates);
    return () => {
      document.removeEventListener('visibilitychange', refreshTemplates);
      window.removeEventListener('focus', refreshTemplates);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(loadAudience, 0);
    return () => clearTimeout(timer);
  }, [loadAudience]);

  /** Changing the template or audience invalidates a run in progress. */
  function resetRun() {
    setQueueIndex(null);
    setDraft(null);
  }

  const { recipients } = audience;
  const current = queueIndex === null ? null : recipients[queueIndex] ?? null;
  const finished = queueIndex !== null && queueIndex >= recipients.length;

  // The wording a guest gets: the one linked to their group, else the first.
  function variantFor(recipient: Recipient) {
    return variantForGroup(level, templateList, recipient.relationship);
  }

  function templateIdFor(recipient: Recipient): string {
    const name = variantFor(recipient).name;
    return templateList.find((entry) => entry.name === name)?.id ?? levelTemplate?.id ?? '';
  }

  /** Adds or replaces one saved row, keeping what it already holds (photo, groups). */
  function upsertTemplate(name: string, patch: Partial<MessageTemplate>) {
    setTemplateList((list) => {
      const existing = list.find((entry) => entry.name === name);
      const rest = list.filter((entry) => entry.name !== name);
      return [
        ...rest,
        {
          id: existing?.id ?? `template-${name}`,
          name,
          label: level.label,
          body: existing?.body ?? level.defaultBody,
          channel: 'whatsapp',
          imageUrl: existing?.imageUrl ?? null,
          groups: existing?.groups ?? [],
          ...patch,
        },
      ];
    });
  }

  function renderFor(recipient: Recipient): string {
    return renderTemplate(variantFor(recipient).body, {
      name: recipient.name,
      code: recipient.code,
      link: buildSiteLink(siteUrl, level.shareTag),
      date: weddingDate,
      venue: venueName,
      greeting: greetingForParty(party),
      tablenumber: recipient.tableName,
    });
  }

  const messageText = current ? draft ?? renderFor(current) : '';

  function advance() {
    setDraft(null);
    setQueueIndex((index) => (index === null ? null : index + 1));
  }

  // The Windows WhatsApp app can turn emoji in a pre-filled link into "�".
  // Pasting the copied text keeps every emoji intact. Copying does not log.
  async function handleCopy() {
    if (!messageText.trim()) {
      showToast({ kind: 'error', text: 'Message cannot be empty.' });
      return;
    }
    try {
      await navigator.clipboard.writeText(messageText);
      showToast({ kind: 'ok', text: 'Message copied. Paste it into WhatsApp.' });
      askAfterwards();
    } catch {
      showToast({ kind: 'error', text: 'Could not copy. Select the text and copy it by hand.' });
    }
  }

  async function handleOpenAndLog() {
    if (!current) return;

    if (!messageText.trim()) {
      showToast({ kind: 'error', text: 'Message cannot be empty.' });
      return;
    }

    let waLink = '';
    try {
      waLink = buildWhatsAppLink(current.whatsappNumber, messageText);
    } catch {
      showToast({ kind: 'error', text: `${current.name} has no usable WhatsApp number.` });
      return;
    }

    if (!openInNewTab(waLink)) {
      showToast({
        kind: 'error',
        text: 'WhatsApp could not be opened (pop-up blocked). Nothing was logged.',
      });
      return;
    }

    askAfterwards();
    setBusy(true);

    try {
      const res = await fetch('/api/admin/messages/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrfToken },
        body: JSON.stringify({ guestId: current.id, templateId: templateIdFor(current) }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        showToast({
          kind: 'error',
          text: data.message || 'WhatsApp opened, but the send could not be logged.',
        });
      }
      // Opening WhatsApp does not tick: SendConfirm asks, and "Yes, sent" ticks.
      await loadLogs();
    } catch {
      showToast({
        kind: 'error',
        text: 'WhatsApp opened, but the send could not be logged.',
      });
    } finally {
      setBusy(false);
    }
  }

  function isTicked(recipient: Recipient): boolean {
    return recipient.messageEvents.some(
      (entry) => entry.eventName === level.eventName && entry.isCompleted
    );
  }

  /** Starts the "did you send it?" pop-up, unless this level is already ticked. */
  function askAfterwards() {
    if (!current || isTicked(current)) return;
    savePending(party, {
      guestId: current.id,
      guestName: current.name,
      eventName: level.eventName,
      label: `${stepLabel(level)} · ${level.label}`,
    });
  }

  /** After "Yes, sent": move on in a run, otherwise (e.g. after a refresh) reload. */
  function handleConfirmed({ guestId, eventName }: SentConfirmation) {
    if (current?.id !== guestId || level.eventName !== eventName) {
      loadAudience();
      return;
    }
    setAudience((value) => ({
      ...value,
      recipients: value.recipients.map((entry) =>
        entry.id === guestId
          ? {
              ...entry,
              messageEvents: [
                ...entry.messageEvents.filter((event) => event.eventName !== eventName),
                { eventName, isCompleted: true },
              ],
            }
          : entry
      ),
    }));
    advance();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <SendConfirm party={party} onConfirmed={handleConfirmed} />
      <div className="lg:col-span-2 space-y-4">
        {/* How far each level has got across this side's guests */}
        {progress.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {progress.map((entry) => (
              <div key={entry.key} className="bg-white rounded-xl border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-500">{stepLabel(entry)}</p>
                <p className="text-sm font-semibold text-slate-900">{entry.label}</p>
                <p className="mt-1 text-2xl font-bold font-stat">{entry.percent}%</p>
                <div className="mt-2 h-1.5 rounded-full bg-slate-100" aria-hidden="true">
                  <div
                    className="h-1.5 rounded-full bg-emerald-500"
                    style={{ width: `${entry.percent}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {entry.done} of {entry.total} guests ticked
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Level + audience */}
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="flex-1 min-w-[200px]">
              <label
                htmlFor="level"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                Message level
              </label>
              <select
                id="level"
                value={levelKey}
                onChange={(e) => {
                  resetRun();
                  setVariantNo(1);
                  setLevelKey(e.target.value);
                  setStatus(DEFAULT_AUDIENCE[e.target.value] ?? 'all');
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {MESSAGE_LEVELS.map((entry) => (
                  <option key={entry.key} value={entry.key}>
                    {stepLabel(entry)} · {entry.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="audience-status"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                Audience
              </label>
              <select
                id="audience-status"
                value={status}
                onChange={(e) => {
                  resetRun();
                  setStatus(e.target.value);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {STATUSES.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="audience-group"
                className="block text-xs font-semibold text-slate-500 mb-1"
              >
                Group
              </label>
              <select
                id="audience-group"
                value={relationship}
                onChange={(e) => {
                  resetRun();
                  setRelationship(e.target.value);
                }}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="all">All groups</option>
                {categories.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={skipSent}
              onChange={(e) => {
                resetRun();
                setSkipSent(e.target.checked);
              }}
              className="rounded border-slate-300"
            />
            Skip guests already ticked for this level
          </label>

          <p className="mt-3 text-sm text-slate-600" role="status">
            {loading ? (
              'Working out who is in this group…'
            ) : (
              <>
                <span className="font-semibold text-slate-900">
                  {recipients.length} recipient{recipients.length === 1 ? '' : 's'}
                </span>
                {audience.alreadySentCount > 0 && ` · ${audience.alreadySentCount} already sent`}
                {audience.noNumberCount > 0 &&
                  ` · ${audience.noNumberCount} skipped (no WhatsApp number)`}
                {audience.notNeededCount > 0 &&
                  ` · ${audience.notNeededCount} not needed (${levelKey === 'table_update' ? 'declined' : 'already answered'})`}
                {audience.noTableCount > 0 &&
                  ` · ${audience.noTableCount} waiting for a table`}
              </>
            )}
          </p>

          {queueIndex === null && (
            <button
              type="button"
              onClick={() => setQueueIndex(0)}
              disabled={loading || recipients.length === 0}
              className="mt-3 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              Start sending
            </button>
          )}
        </div>

        {level.maxTemplates > 1 && (
          <TemplateVariants
            key={level.key}
            levelKey={level.key}
            levelLabel={level.label}
            variants={variants}
            openVariant={openVariant.variant}
            maxTemplates={level.maxTemplates}
            categories={categories}
            csrfToken={csrfToken}
            onOpen={setVariantNo}
            onAdded={(variant, body) => {
              upsertTemplate(variantTemplateName(level, variant), { body, groups: [] });
              setVariantNo(variant);
            }}
            onRemoved={(templates) => {
              // The server moved later templates up, so take its fresh list.
              setTemplateList(templates);
              setVariantNo(1);
            }}
            onTemplates={setTemplateList}
          />
        )}

        <TemplateEditor
          key={level.key + openVariant.variant + templateBody}
          levelKey={level.key}
          levelLabel={level.label}
          variant={openVariant.variant}
          savedBody={templateBody}
          defaultBody={level.defaultBody}
          csrfToken={csrfToken}
          siteUrl={siteUrl}
          shareTag={level.shareTag}
          weddingDate={weddingDate}
          venueName={venueName}
          onSaved={(body) => upsertTemplate(openVariant.name, { body })}
        />

        {/* Worklist */}
        {current && (
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-baseline justify-between mb-1">
              <h2 className="font-semibold">
                {current.name}{' '}
                <span className="font-mono text-xs text-slate-500">{current.code}</span>
              </h2>
              <span className="text-xs text-slate-500 font-stat">
                {(queueIndex ?? 0) + 1} of {recipients.length}
              </span>
            </div>
            <p className="text-sm text-slate-500 mb-4">
              {current.whatsappNumber} · {current.relationship} · {current.rsvpStatus}
            </p>
            <GuestTicks guest={current} />
            {variants.length > 1 && (
              <p className="-mt-2 mb-3 text-xs text-slate-500">
                Using invitation template {variantFor(current).variant} for the {current.relationship} group.
              </p>
            )}

            <label
              htmlFor="bulk-message"
              className="block text-xs font-semibold text-slate-500 mb-1"
            >
              Message
            </label>
            <textarea
              id="bulk-message"
              rows={6}
              value={messageText}
              onChange={(e) => setDraft(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <div className="mt-1 flex justify-between items-center">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="text-xs text-slate-500 hover:text-slate-800 underline"
              >
                Reset to template
              </button>
              <span className="text-xs text-slate-400">{messageText.length} characters</span>
            </div>

            <p className="mt-4 text-xs text-slate-500">
              This opens WhatsApp with the message filled in and records it in the log below.
              Nothing is sent until you press Send inside WhatsApp yourself — delivery is not
              tracked. After you open WhatsApp or copy the message, you will be asked whether
              it was sent.
            </p>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={handleOpenAndLog}
                disabled={busy || !csrfToken}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy ? 'Logging…' : 'Open in WhatsApp'}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100"
              >
                Copy message
              </button>
              <button
                type="button"
                onClick={advance}
                disabled={busy}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50"
              >
                {isTicked(current) ? 'Next guest' : 'Skip'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setQueueIndex(null);
                  setDraft(null);
                }}
                className="ml-auto px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100"
              >
                Stop
              </button>
            </div>
          </div>
        )}

        {finished && (
          <div className="bg-white rounded-xl border border-slate-200 p-5 text-center">
            <p className="font-semibold mb-1">That is everyone in this group.</p>
            <p className="text-sm text-slate-500 mb-4">
              Refresh to pick up anyone still outstanding.
            </p>
            <button
              type="button"
              onClick={() => {
                setQueueIndex(null);
                loadAudience();
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              Refresh audience
            </button>
          </div>
        )}
      </div>

      {/* Recent activity */}
      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <h2 className="font-semibold mb-1">Recent messages</h2>
        <p className="text-xs text-slate-500 mb-3">
          Logged when WhatsApp is opened, not when the guest receives it.
        </p>

        {logs.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">Nothing sent yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {logs.map((log) => (
              <li key={log.id} className="py-2">
                <span className="font-medium">{log.guestName}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{log.guestCode}</span>
                <div className="text-xs text-slate-500">
                  {log.templateLabel} · {formatSentAt(log.sentAt)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
