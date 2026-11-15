// The process of a response, where its readers see the response: its status,
// the decision for those holding the task's role, who decided what, and for
// editors an instance that stopped, to take up again.

import { html, nothing } from 'lit-html';
import { moment } from '../../model/format';
import type { PotokCollectionValue, PotokProcess } from '../../potok';
import { decide, retry, runsProcess, statusLabel } from '../../store/processes';
import { state } from '../../store/state';
import { button, ui, underlined } from '../common';

// Comments being written, by instance, until the decision goes.
const comments = new Map<number, string>();

/** The response's status in a word, or nothing when the form runs no process. */
export function processPill(valueId: number) {
  const process = state.processes[valueId];
  if (!runsProcess() || !process) return nothing;

  return html`<span class="pf-process-pill pf-process-${process.status}" id="process-status-${valueId}">
    ${statusLabel(process)}
  </span>`;
}

function decision(row: PotokCollectionValue, process: PotokProcess) {
  const t = ui.t;
  const task = process.task;
  if (!task?.can_complete) return nothing;

  return html`<div class="pf-process-decide" id="process-decide-${row.id}">
    ${underlined(comments.get(process.id) ?? '', t('decisionComment'), (value) => comments.set(process.id, value), {
      id: `process-comment-${row.id}`,
      multiline: true,
      maxlength: 1_000,
    })}
    <div class="pf-after-links">
      ${task.outcomes.map((outcome, index) =>
        button(
          outcome,
          () => {
            const comment = comments.get(process.id) ?? '';
            comments.delete(process.id);
            void decide(process, outcome, comment);
          },
          { kind: index === 0 ? 'primary' : 'secondary', id: `process-outcome-${row.id}-${index}` },
        ),
      )}
    </div>
  </div>`;
}

/** What the process of a response is doing, in "Individual". */
export function processCard(row: PotokCollectionValue) {
  const t = ui.t;
  const process = state.processes[row.id];
  if (!runsProcess() || !process) return nothing;

  return html`<div class="pf-process-card" id="process-${row.id}">
    <div class="pf-process-head">${processPill(row.id)}</div>
    ${process.status === 'failed'
      ? html`<p class="pf-muted pf-small">
            ${t('processStopped', { name: process.error?.element ?? process.element, a: process.error?.reason ?? '' })}
          </p>
          ${state.reply?.manage ? button(t('retryProcess'), () => void retry(process), { kind: 'secondary', id: `process-retry-${row.id}` }) : nothing}`
      : nothing}
    ${decision(row, process)}
    ${process.log.length > 0
      ? html`<div class="pf-process-log">
          <div class="pf-small">${t('decisionsTitle')}</div>
          <ul>
            ${process.log.map(
              (entry) => html`<li>
                ${t('decisionBy', { a: entry.outcome, name: entry.by.username ?? '—' })}
                <span class="pf-muted">· ${moment(entry.at, ui.lang)}</span>
                ${entry.comment ? html`<div class="pf-muted">${entry.comment}</div>` : nothing}
              </li>`,
            )}
          </ul>
        </div>`
      : nothing}
  </div>`;
}

/** The status of what the respondent just sent, under "Response sent". */
export function sentStatus(valueId: number | undefined) {
  const process = valueId === undefined ? undefined : state.processes[valueId];
  if (!runsProcess() || !process) return nothing;

  return html`<p class="pf-process-sent" id="process-sent">${ui.t('yourResponseStatus', { name: statusLabel(process) })}</p>`;
}
