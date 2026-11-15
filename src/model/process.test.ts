import { describe, expect, it } from 'vitest';
import { responsesRule } from './config';
import { newForm, newQuestion, normalizeForm, type Form } from './form';
import { decides, field, processGraph, processName, processRule, STEP_OF_ELEMENT } from './process';

// A form for requests: a title question, a process with every step on, and the
// council (a role key) deciding within seven days.
function requests(change: (form: Form) => void = () => {}): Form {
  const form = newForm('Molbe zboru');
  const title = { ...newQuestion('short'), id: 'naslov', title: 'Naslov' };
  form.items = [title];

  const process = form.settings.process;
  process.enabled = true;
  process.announce.text = `Stigla je molba: ${field('naslov')}`;
  process.subgroup.name = `Molba: ${field('naslov')}`;
  process.decision.role = 'savet';
  process.decision.outcomes = ['Odobri', 'Odbij'];
  process.decision.notifyText = 'Molba čeka odluku.';
  process.decision.deadlineDays = 7;
  process.decision.reminderText = 'Molba još čeka odluku.';
  process.after.texts = ['Odobreno.', 'Odbijeno.'];

  change(form);
  return form;
}

const ids = (form: Form) => processGraph(form)?.nodes.map((node) => node.id);

describe('the process of responses', () => {
  it('makes every step, in order, with the answers as fields of the value', () => {
    const graph = processGraph(requests());

    expect(graph?.nodes.map((node) => node.id)).toEqual([
      'start',
      'najava',
      'podgrupa',
      'javi',
      'odluka',
      'ishod-1',
      'ishod-2',
      'podsetnik',
      'kraj',
    ]);

    expect(graph?.nodes[1]).toEqual({
      id: 'najava',
      type: 'serviceTask',
      action: 'message',
      in: 'app',
      text: 'Stigla je molba: {{a.naslov}}',
    });

    expect(graph?.nodes.find((node) => node.id === 'odluka')).toEqual({
      id: 'odluka',
      type: 'userTask',
      role: 'savet',
      outcomes: ['Odobri', 'Odbij'],
      deadline: 'P7D',
    });

    expect(graph?.flows).toEqual([
      { from: 'start', to: 'najava' },
      { from: 'najava', to: 'podgrupa' },
      { from: 'podgrupa', to: 'javi' },
      { from: 'javi', to: 'odluka' },
      { from: 'odluka', to: 'ishod-1', outcome: 'Odobri' },
      { from: 'ishod-1', to: 'kraj' },
      { from: 'odluka', to: 'ishod-2', outcome: 'Odbij' },
      { from: 'ishod-2', to: 'kraj' },
      { from: 'odluka', to: 'podsetnik', deadline: true },
      { from: 'podsetnik', to: 'odluka' },
    ]);
  });

  it('runs the sub-group by whoever sent the response, the deciding role and the owner', () => {
    const subgroup = processGraph(requests())?.nodes.find((node) => node.id === 'podgrupa');
    expect(subgroup).toMatchObject({ action: 'subgroup', admins: ['triggered_by', 'savet', 'owner'] });

    const anonymous = processGraph(requests((form) => (form.settings.anonymous = true)));
    expect(anonymous?.nodes.find((node) => node.id === 'podgrupa')).toMatchObject({ admins: ['savet', 'owner'] });
  });

  it('leaves out the steps that are off or have no words', () => {
    expect(ids(requests((form) => (form.settings.process.announce.on = false)))).not.toContain('najava');
    expect(ids(requests((form) => (form.settings.process.subgroup.name = '  ')))).not.toContain('podgrupa');
    expect(ids(requests((form) => (form.settings.process.decision.notify = false)))).not.toContain('javi');

    // No reminder without a deadline, and no deadline without its reminder.
    const noDeadline = processGraph(requests((form) => (form.settings.process.decision.deadlineDays = null)));
    expect(noDeadline?.nodes.map((node) => node.id)).not.toContain('podsetnik');
    expect(noDeadline?.nodes.find((node) => node.id === 'odluka')).not.toHaveProperty('deadline');

    // An outcome without a message goes straight to the end.
    const quiet = processGraph(requests((form) => (form.settings.process.after.texts = ['Odobreno.', ''])));
    expect(quiet?.flows).toContainEqual({ from: 'odluka', to: 'kraj', outcome: 'Odbij' });
    expect(quiet?.nodes.map((node) => node.id)).not.toContain('ishod-2');
  });

  it('sends the message after the decision to the form when there is no sub-group', () => {
    const graph = processGraph(requests((form) => (form.settings.process.subgroup.on = false)));
    expect(graph?.nodes.find((node) => node.id === 'ishod-1')).toMatchObject({ in: 'app' });
  });

  it('decides only with a role and two outcomes', () => {
    expect(decides(requests().settings.process)).toBe(true);

    const noRole = requests((form) => (form.settings.process.decision.role = null));
    expect(decides(noRole.settings.process)).toBe(false);
    expect(ids(noRole)).toEqual(['start', 'najava', 'podgrupa', 'kraj']);
  });

  it('is no rule at all when it is off or does nothing', () => {
    expect(processRule(requests((form) => (form.settings.process.enabled = false)))).toBeNull();

    const nothing = requests((form) => {
      form.settings.process.announce.on = false;
      form.settings.process.subgroup.on = false;
      form.settings.process.decision.on = false;
    });

    expect(processRule(nothing)).toBeNull();
    expect(responsesRule(nothing).process).toBeNull();
  });

  it('goes into the responses rule under the form name', () => {
    const rule = responsesRule(requests());
    expect(rule.process?.name).toBe('Molbe zboru');
    expect(rule.process?.graph?.nodes).toHaveLength(9);

    expect(processName(requests((form) => (form.title = 'x'.repeat(80))))).toHaveLength(60);
    expect(processName(requests((form) => (form.title = '  ')))).toBe('Forma');
  });

  it('tells the step of every element it makes', () => {
    const graph = processGraph(requests());
    for (const node of graph?.nodes ?? []) {
      if (node.id !== 'start' && node.id !== 'kraj') expect(STEP_OF_ELEMENT[node.id]).toBeDefined();
    }
  });

  it('reads saved settings without trusting them', () => {
    const form = normalizeForm({
      settings: {
        process: {
          enabled: true,
          decision: { role: 'savet', outcomes: ['Da', 'Da', '', 'Ne', 'Možda', 'Kasnije', 'Nikad'], deadlineDays: 90 },
          after: { texts: ['a', 'b', 'c', 'd', 'e'] },
        },
      },
    });
    const process = form.settings.process;

    expect(process.enabled).toBe(true);
    expect(process.decision.outcomes).toEqual(['Da', 'Ne', 'Možda', 'Kasnije']);
    expect(process.decision.deadlineDays).toBe(30);
    expect(process.after.texts).toHaveLength(4);
    expect(normalizeForm({}).settings.process.enabled).toBe(false);
  });
});
