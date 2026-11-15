// "When a response comes in", in the settings: four steps the editor switches
// on or off, from which `model/process.ts` makes the graph Potok runs. What
// Potok said about the process (`process_warnings`, a refused save) stands at
// the top of the group.

import { html, nothing } from 'lit-html';
import { MAX_DEADLINE_DAYS, MAX_OUTCOMES, type ProcessSettings } from '../../model/form';
import { decides, field, processGraph, STEP_OF_ELEMENT, textQuestions } from '../../model/process';
import { COLLECTION } from '../../model/config';
import { editSettings, setProcessEnabled } from '../../store/editor';
import { state } from '../../store/state';
import { button, notice, select, toggle, ui, underlined } from '../common';

const STEP_TITLE = {
  announce: 'processAnnounce',
  subgroup: 'processSubgroup',
  decision: 'processDecision',
  after: 'processAfter',
} as const;

const PERMISSION = {
  post_values: 'permissionPostValues',
  create_subgroups: 'permissionCreateSubgroups',
  mention_roles: 'permissionMentionRoles',
} as const;

function editProcess(change: (process: ProcessSettings) => void, coalesce: string | null = null) {
  editSettings((settings) => change(settings.process), coalesce);
}

// The text as it will read, with each answer's question in its place.
function readsAs(value: string): string | null {
  const t = ui.t;
  const titles = new Map(textQuestions(state.form).map((question) => [question.id, question.title || t('untitledQuestion')]));
  let fields = false;

  const text = value.replace(/\{\{\s*a\.([A-Za-z0-9_-]+)\s*\}\}/g, (_whole, questionId: string) => {
    fields = true;
    return `«${titles.get(questionId) ?? t('untitledQuestion')}»`;
  });

  return fields ? text : null;
}

// A text with the answers it may hold: picking a question adds its answer.
function textWithAnswers(id: string, value: string, placeholder: string, onInput: (value: string) => void, max: number) {
  const t = ui.t;
  const choices = textQuestions(state.form);
  const preview = readsAs(value);

  return html`<div class="pf-process-text">
    ${underlined(value, placeholder, onInput, { id, multiline: true, maxlength: max, label: placeholder })}
    ${preview ? html`<p class="pf-muted pf-small" id="${id}-reads">${t('processReadsAs', { name: preview })}</p>` : nothing}
    ${choices.length > 0
      ? html`<select
          class="pf-select pf-process-insert"
          id="${id}-insert"
          aria-label=${t('processInsert')}
          @change=${(event: Event) => {
            const target = event.target as HTMLSelectElement;
            if (target.value) onInput(`${value.trimEnd()} ${field(target.value)}`.trimStart());
            target.value = '';
          }}
        >
          <option value="">${t('processInsert')}</option>
          ${choices.map((question) => html`<option value=${question.id}>${question.title || t('untitledQuestion')}</option>`)}
        </select>`
      : nothing}
  </div>`;
}

function step(id: string, title: string, on: boolean, onToggle: (on: boolean) => void, body: unknown, hint?: string) {
  return html`<div class="pf-setting pf-setting-stack pf-process-step" id=${id}>
    ${toggle(on, title, onToggle, { id: `${id}-on` })}
    ${hint ? html`<p class="pf-muted pf-small">${hint}</p>` : nothing}
    ${on ? body : nothing}
  </div>`;
}

// What Potok said: what the process lacks, its owner gone, a refused save.
function said() {
  const t = ui.t;
  const warning = state.processWarnings[COLLECTION];
  const error = state.processError;
  const missing = (warning?.missing ?? [])
    .map((permission) => (permission in PERMISSION ? t(PERMISSION[permission as keyof typeof PERMISSION]) : permission))
    .join(', ');

  return html`${missing ? notice(t('processMissing', { name: missing }), 'warning', 'process-missing') : nothing}
    ${warning?.owner_left ? notice(t('processOwnerLeft'), 'warning', 'process-owner-left') : nothing}
    ${error ? notice(errorText(error), 'warning', 'process-error') : nothing}`;
}

function errorText(error: { path: string; reason: string }) {
  const t = ui.t;
  if (error.reason === 'unknown_role') return t('processUnknownRole');

  const index = Number(/^process\.graph\.nodes\.(\d+)/.exec(error.path)?.[1] ?? NaN);
  const element = processGraph(state.form)?.nodes[index]?.id;
  const stepOf = element ? STEP_OF_ELEMENT[element] : undefined;

  return stepOf ? t('processInvalid', { name: t(STEP_TITLE[stepOf]) }) : t('processNotSaved');
}

export function processGroup() {
  const t = ui.t;
  const process = state.form.settings.process;
  const decision = process.decision;
  const roles = state.roles ?? [];
  const graph = process.enabled ? processGraph(state.form) : null;

  const outcomes = html`<div class="pf-setting-stack pf-process-outcomes" id="process-outcomes">
    <div>${t('processOutcomes')}</div>
    ${decision.outcomes.map(
      (outcome, index) => html`<div class="pf-row-wrap">
        ${underlined(
          outcome,
          t('processOutcome', { n: index + 1 }),
          (value) => editProcess((p) => (p.decision.outcomes[index] = value), `outcome-${index}`),
          { id: `process-outcome-${index}`, maxlength: 40 },
        )}
        ${decision.outcomes.length > 2
          ? button(
              t('processRemoveOutcome'),
              () =>
                editProcess((p) => {
                  p.decision.outcomes.splice(index, 1);
                  p.after.texts.splice(index, 1);
                }),
              { id: `process-outcome-${index}-remove` },
            )
          : nothing}
      </div>`,
    )}
    ${decision.outcomes.length < MAX_OUTCOMES
      ? button(
          t('processAddOutcome'),
          () => editProcess((p) => p.decision.outcomes.push(t('processOutcome', { n: p.decision.outcomes.length + 1 }))),
          { id: 'process-outcome-add', icon: 'addCircle' },
        )
      : nothing}
  </div>`;

  const body = html`${said()}
    ${step(
      'process-announce',
      t('processAnnounce'),
      process.announce.on,
      (on) => editProcess((p) => (p.announce.on = on)),
      textWithAnswers('process-announce-text', process.announce.text, t('processAnnounceText'), (value) =>
        editProcess((p) => (p.announce.text = value), 'announce'), 1_000),
    )}
    ${step(
      'process-subgroup',
      t('processSubgroup'),
      process.subgroup.on,
      (on) => editProcess((p) => (p.subgroup.on = on)),
      textWithAnswers('process-subgroup-name', process.subgroup.name, t('processSubgroupName'), (value) =>
        editProcess((p) => (p.subgroup.name = value), 'subgroup'), 120),
      t('processSubgroupHint'),
    )}
    ${step(
      'process-decision',
      t('processDecision'),
      decision.on,
      (on) => editProcess((p) => (p.decision.on = on)),
      html`${select(
          decision.role ?? '',
          [{ value: '', label: t('processPickRole') }, ...roles.map((role) => ({ value: role.key, label: role.name }))],
          (value) => editProcess((p) => (p.decision.role = value || null)),
          { id: 'process-role', label: t('processRole') },
        )}
        ${decides(process) ? nothing : notice(t('processNeedsRole'), 'info', 'process-needs-role')}
        ${outcomes}
        ${toggle(decision.notify, t('processNotify'), (on) => editProcess((p) => (p.decision.notify = on)), { id: 'process-notify' })}
        ${decision.notify
          ? underlined(decision.notifyText, t('processNotifyText'), (value) => editProcess((p) => (p.decision.notifyText = value), 'notify'), {
              id: 'process-notify-text',
              maxlength: 240,
            })
          : nothing}
        <label class="pf-row-wrap">
          <span>${t('processDeadline')}</span>
          <input
            type="number"
            min="1"
            max=${MAX_DEADLINE_DAYS}
            class="pf-field pf-narrow"
            id="process-deadline"
            placeholder=${t('processNoDeadline')}
            .value=${decision.deadlineDays === null ? '' : String(decision.deadlineDays)}
            @change=${(event: Event) => {
              const raw = (event.target as HTMLInputElement).value.trim();
              const days = Math.round(Number(raw));
              editProcess((p) => (p.decision.deadlineDays = raw === '' || !days ? null : Math.max(1, Math.min(MAX_DEADLINE_DAYS, days))));
            }}
          />
        </label>
        ${decision.deadlineDays !== null
          ? underlined(decision.reminderText, t('processReminderText'), (value) => editProcess((p) => (p.decision.reminderText = value), 'reminder'), {
              id: 'process-reminder-text',
              maxlength: 240,
            })
          : nothing}`,
    )}
    ${decides(process)
      ? step(
          'process-after',
          t('processAfter'),
          process.after.on,
          (on) => editProcess((p) => (p.after.on = on)),
          html`${decision.outcomes.map((outcome, index) =>
            html`<div class="pf-setting-stack">
              <div class="pf-small">${outcome}</div>
              ${textWithAnswers(
                `process-after-${index}`,
                process.after.texts[index] ?? '',
                t('processAfterText', { name: outcome }),
                (value) => editProcess((p) => (p.after.texts[index] = value), `after-${index}`),
                1_000,
              )}
            </div>`,
          )}`,
          t('processAfterHint'),
        )
      : nothing}
    ${graph ? nothing : notice(t('processNothing'), 'info', 'process-nothing')}`;

  return html`<section class="pf-card pf-settings-card" id="settings-process">
    <h2 class="pf-settings-title">${t('processGroup')}</h2>
    <div class="pf-settings-body">
      <div class="pf-setting">
        <div class="pf-setting-text">
          <div>${t('processOn')}</div>
          <div class="pf-muted pf-small">${t('processHint')}</div>
        </div>
        <div class="pf-setting-control">${toggle(process.enabled, t('processOn'), setProcessEnabled, { id: 'setting-process' })}</div>
      </div>
      ${process.enabled ? body : nothing}
    </div>
  </section>`;
}
