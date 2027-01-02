import test from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from './support/harness.mjs';

const { FF } = createHarness();

function field(id, type, props = {}, conditionalLogic) {
  const el = { id, type, props: Object.assign({ label: id, validation: {} }, props) };
  if (conditionalLogic) el.conditionalLogic = conditionalLogic;
  return el;
}

test('buildSampleSubmission generates labeled synthetic values with preserved shapes for all field types', () => {
  const state = {
    formConfig: { title: 'Sample Intake' },
    elements: [
      field('heading', 'section-header', { label: 'Section' }),
      field('sep', 'divider'),
      field('note', 'rich-text', { label: 'Info' }),
      field('bad id', 'text'),
      field('name', 'text', { validation: { minLength: 5, maxLength: 12 } }),
      field('email', 'email'),
      field('phone', 'tel'),
      field('site', 'url'),
      field('bio', 'textarea'),
      field('age', 'number', { validation: { min: 18, max: 60 } }),
      field('volume', 'slider', { defaultValue: '75' }),
      field('agree', 'checkbox'),
      field('alerts', 'toggle', { defaultValue: false }),
      field('country', 'dropdown', { options: ['US', 'CA'] }),
      field('plan', 'radio', { options: ['free', 'pro'], defaultValue: 'pro' }),
      field('score', 'rating'),
      field('skills', 'multi-select', { options: ['js', 'py', 'go'], validation: { min: 2, max: 3 } }),
      field('topics', 'checkbox-group', { options: ['news', 'tips'], defaultValue: ['tips'] }),
      field('startDate', 'date'),
      field('startTime', 'time'),
      field('resume', 'file'),
    ],
  };

  const result = JSON.parse(FF.Export.buildSampleSubmission(state));
  assert.equal(result._sample, true);
  assert.match(result._note, /Synthetic sample/);
  assert.equal(result.title, 'Sample Intake');
  assert.equal(result.conditionalFields, undefined);

  const s = result.submission;
  assert.equal('heading' in s, false);
  assert.equal('sep' in s, false);
  assert.equal('note' in s, false);
  assert.equal('bad id' in s, false);

  assert.equal(typeof s.name, 'string');
  assert.ok(s.name.length >= 5 && s.name.length <= 12);
  assert.equal(s.email, 'user@example.com');
  assert.equal(s.phone, '+1-555-0100');
  assert.equal(s.site, 'https://example.com');
  assert.equal(typeof s.bio, 'string');
  assert.equal(typeof s.age, 'number');
  assert.equal(s.age, 39);
  assert.equal(s.volume, 75);
  assert.equal(s.agree, true);
  assert.equal(s.alerts, false);
  assert.equal(s.country, 'US');
  assert.equal(s.plan, 'pro');
  assert.equal(s.score, '5');
  assert.deepEqual(Array.from(s.skills), ['js', 'py']);
  assert.deepEqual(Array.from(s.topics), ['tips']);
  assert.equal(s.startDate, '2026-01-15');
  assert.equal(s.startTime, '09:30');
  assert.equal(s.resume, 'sample-file.txt');
});

test('buildSampleSubmission handles conditional show, hide, require, and disable without executing code', () => {
  const state = {
    formConfig: { title: 'Conditional Sample' },
    elements: [
      field('plan', 'radio', { options: ['free', 'pro'], defaultValue: 'pro' }),
      field('tags', 'checkbox-group', { options: ['vip', 'beta'], defaultValue: ['vip'] }),
      field('proNote', 'text', {}, {
        enabled: true,
        action: 'show',
        logicOperator: 'AND',
        rules: [{ field: 'plan', operator: 'equals', value: 'pro' }],
      }),
      field('freeBanner', 'text', {}, {
        enabled: true,
        action: 'show',
        logicOperator: 'AND',
        rules: [{ field: 'plan', operator: 'equals', value: 'free' }],
      }),
      field('hiddenByRule', 'text', {}, {
        enabled: true,
        action: 'hide',
        logicOperator: 'OR',
        rules: [
          { field: 'plan', operator: 'equals', value: 'nope' },
          { field: 'tags', operator: 'contains', value: 'vip' },
        ],
      }),
      field('requiredByRule', 'text', {}, {
        enabled: true,
        action: 'require',
        logicOperator: 'AND',
        rules: [{ field: 'plan', operator: 'is_not_empty', value: '' }],
      }),
      field('disabledByRule', 'text', {}, {
        enabled: true,
        action: 'disable',
        logicOperator: 'AND',
        rules: [{ field: 'plan', operator: 'not_equals', value: 'enterprise' }],
      }),
    ],
  };

  const result = JSON.parse(FF.Export.buildSampleSubmission(state));
  assert.equal('proNote' in result.submission, true);
  assert.equal('freeBanner' in result.submission, false);
  assert.equal('hiddenByRule' in result.submission, false);
  assert.equal('requiredByRule' in result.submission, true);
  assert.equal('disabledByRule' in result.submission, false);

  assert.equal(result.conditionalFields.proNote.visible, true);
  assert.equal(result.conditionalFields.proNote.included, true);
  assert.equal(result.conditionalFields.freeBanner.visible, false);
  assert.equal(result.conditionalFields.freeBanner.included, false);
  assert.equal(result.conditionalFields.hiddenByRule.visible, false);
  assert.equal(result.conditionalFields.hiddenByRule.included, false);
  assert.equal(result.conditionalFields.requiredByRule.required, true);
  assert.equal(result.conditionalFields.requiredByRule.included, true);
  assert.equal(result.conditionalFields.disabledByRule.disabled, true);
  assert.equal(result.conditionalFields.disabledByRule.included, false);
});
