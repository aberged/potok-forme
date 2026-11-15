// The process of each response, as Potok runs it: read for the responses on
// screen (a page of the table, the response in "Individual", the viewer's own),
// decided by the people of the task's role, taken up again by editors, and read
// again whenever Potok says an instance moved (`process` in `onValues`).

import { COLLECTION } from '../model/config';
import type { PotokProcess } from '../potok';
import type { Translate } from '../i18n';
import { state, toast, update } from './state';

let t: Translate;

export function setProcessesTranslator(translate: Translate) {
  t = translate;
}

/** Whether the form runs a process for its responses. */
export const runsProcess = () => state.form.settings.process.enabled;

/** The instances of these responses, kept by response. */
export async function loadProcesses(valueIds: number[]) {
  const ids = [...new Set(valueIds)].filter((id) => Number.isInteger(id)).slice(0, 100);
  if (!runsProcess() || ids.length === 0) return;

  const reply = await window.potok.listProcesses(COLLECTION, { ids });
  if (!reply.ok) return;

  update((s) => {
    for (const process of reply.processes) s.processes[process.value_id] = process;
  });
}

/** The responses on screen, whose instances an event may have moved. */
function shownIds(): number[] {
  const r = state.responses;
  return [
    ...r.table.rows.map((row) => row.id),
    ...(r.current ? [r.current.id] : []),
    ...state.mine.map((row) => row.id),
    ...(state.fill.sent ? [state.fill.sent.id] : []),
  ];
}

export function onProcessMoved() {
  void loadProcesses(shownIds());
}

function keep(process: PotokProcess) {
  update((s) => (s.processes[process.value_id] = process));
}

/** Picks `outcome` for the task the response's instance waits on. */
export async function decide(process: PotokProcess, outcome: string, comment: string) {
  if (!process.task) return;

  const reply = await window.potok.completeTask(process.id, process.task.element, outcome, {
    comment: comment.trim() || undefined,
  });

  if (reply.ok) keep(reply.process);
  else {
    toast(reply.error === 'not_waiting' ? t('alreadyDecided') : (reply.message ?? t('failed')));
    void loadProcesses([process.value_id]);
  }
}

/** For editors: takes a stopped instance up again where it stopped. */
export async function retry(process: PotokProcess) {
  const reply = await window.potok.retryProcess(process.id);
  if (reply.ok) keep(reply.process);
  else toast(reply.message ?? t('failed'));
}

/** What the response's process says, in a word: the decision once taken. */
export function statusLabel(process: PotokProcess): string {
  const decided = process.log.at(-1)?.outcome;

  switch (process.status) {
    case 'waiting':
      return process.task ? t('statusWaiting') : t('statusRunning');
    case 'done':
      return decided ?? t('statusDone');
    case 'failed':
      return t('statusFailed');
    case 'cancelled':
      return t('statusCancelled');
    default:
      return decided ?? t('statusRunning');
  }
}
