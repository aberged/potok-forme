// What happens to each response, as the graph of a process Potok runs for
// every new value of `responses` (`Processes.Graph` in potok-ide). The editor
// switches four steps on or off and never draws the graph: it always comes out
// in the same order, so it always holds.
//
//   start → announce → sub-group → notify → decision ⇄ reminder
//                                              ↘ a message per outcome → end
//
// Element ids are fixed, so a refusal's path (`nodes.3`) tells the step.

import type { PotokProcessFlow, PotokProcessGraph, PotokProcessNode, PotokRule } from '../potok';
import { questions, type Form, type ProcessSettings } from './form';

/** Fixed ids of the elements each step makes. */
export const STEP_OF_ELEMENT: Record<string, keyof Omit<ProcessSettings, 'enabled'>> = {
  najava: 'announce',
  podgrupa: 'subgroup',
  javi: 'decision',
  odluka: 'decision',
  podsetnik: 'decision',
  'ishod-1': 'after',
  'ishod-2': 'after',
  'ishod-3': 'after',
  'ishod-4': 'after',
};

const MAX_NAME = 60;
const MAX_PUSH = 240;

/** An answer of `questionId` in a text, as the engine fills it in. */
export const field = (questionId: string) => `{{a.${questionId}}}`;

/** The questions whose answers read well in a text: words, dates and times. */
export const textQuestions = (form: Form) =>
  questions(form).filter((question) => ['short', 'paragraph', 'date', 'time'].includes(question.kind));

/** The rule's `process`: the form's name and its graph, or null when nothing happens. */
export function processRule(form: Form): PotokRule['process'] {
  if (!form.settings.process.enabled) return null;
  const graph = processGraph(form);
  return graph ? { name: processName(form), graph } : null;
}

export function processName(form: Form): string {
  return form.title.trim().slice(0, MAX_NAME) || 'Forma';
}

/** Whether the decision step can stand: a role and at least two outcomes. */
export function decides(process: ProcessSettings): boolean {
  return process.decision.on && process.decision.role !== null && process.decision.outcomes.length >= 2;
}

export function processGraph(form: Form): PotokProcessGraph | null {
  const process = form.settings.process;
  const nodes: PotokProcessNode[] = [{ id: 'start', type: 'startEvent' }];
  const flows: PotokProcessFlow[] = [];
  let last = 'start';

  const chain = (node: PotokProcessNode) => {
    nodes.push(node);
    flows.push({ from: last, to: node.id });
    last = node.id;
  };

  const announce = process.announce.on ? process.announce.text.trim() : '';
  if (announce) chain({ id: 'najava', type: 'serviceTask', action: 'message', in: 'app', text: announce });

  const name = process.subgroup.on ? process.subgroup.name.trim() : '';
  if (name) chain({ id: 'podgrupa', type: 'serviceTask', action: 'subgroup', name, admins: admins(form) });

  const decision = process.decision;

  if (decides(process) && decision.role) {
    const notify = decision.notify ? decision.notifyText.trim().slice(0, MAX_PUSH) : '';
    if (notify) chain({ id: 'javi', type: 'serviceTask', action: 'push', role: decision.role, text: notify });

    // A deadline needs its reminder, which leads back to the task.
    const reminder = decision.reminderText.trim().slice(0, MAX_PUSH);
    const deadline = decision.deadlineDays && reminder ? `P${decision.deadlineDays}D` : null;

    chain({
      id: 'odluka',
      type: 'userTask',
      role: decision.role,
      outcomes: decision.outcomes,
      ...(deadline ? { deadline } : {}),
    });

    decision.outcomes.forEach((outcome, index) => {
      const text = process.after.on ? (process.after.texts[index] ?? '').trim() : '';

      if (text) {
        const id = `ishod-${index + 1}`;
        nodes.push({ id, type: 'serviceTask', action: 'message', in: name ? 'podgrupa' : 'app', text });
        flows.push({ from: 'odluka', to: id, outcome }, { from: id, to: 'kraj' });
      } else {
        flows.push({ from: 'odluka', to: 'kraj', outcome });
      }
    });

    if (deadline) {
      nodes.push({ id: 'podsetnik', type: 'serviceTask', action: 'push', role: decision.role, text: reminder });
      flows.push({ from: 'odluka', to: 'podsetnik', deadline: true }, { from: 'podsetnik', to: 'odluka' });
    }
  } else {
    flows.push({ from: last, to: 'kraj' });
  }

  nodes.push({ id: 'kraj', type: 'endEvent' });

  // Only a start and an end: nothing would happen.
  return nodes.length > 2 ? { nodes, flows } : null;
}

// Who runs a response's sub-group: whoever sent it (not for an anonymous
// form), the role that decides, and the form's owner while they edit it.
function admins(form: Form): string[] {
  const process = form.settings.process;
  const keys = [
    ...(form.settings.anonymous ? [] : ['triggered_by']),
    ...(decides(process) && process.decision.role ? [process.decision.role] : []),
    'owner',
  ];

  return [...new Set(keys)];
}
