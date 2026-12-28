import test from 'node:test';
import assert from 'node:assert/strict';
import {createHarness} from './support/harness.mjs';

const {FF} = createHarness();

function makeState(pattern, type = 'text') {
  return {
    formConfig: {title: 'Pattern Safety', description: 'Rules', submitLabel: 'Send', successMessage: 'Thanks'},
    elements: [{id: 'code', type, props: {label: 'Code', placeholder: 'ABCD', required: true, validation: {pattern}}}],
    activeTheme: 'default'
  };
}

test('unsafe patterns are omitted from HTML export and JSON Schema', () => {
  for (const pattern of ['(a+)+$', '^(a*)*b$', '(a|ab)+', '([A-Za-z]+\\s?)*']) {
    const state = makeState(pattern);
    const html = FF.Export.buildHtml(state);
    assert.equal(html.includes('pattern='), false, pattern);
    assert.equal(html.includes(pattern), false, pattern);
    const schema = JSON.parse(FF.Export.buildJsonSchema(state));
    assert.equal(schema.properties.code.pattern, undefined, pattern);
  }
});

test('unsafe patterns are omitted from every input type that accepts a pattern', () => {
  for (const type of ['text', 'email', 'tel', 'url', 'textarea', 'number', 'slider']) {
    const html = FF.Export.buildHtml(makeState('(a+)+$', type));
    assert.equal(html.includes('pattern='), false, type);
  }
});

test('ordinary patterns stay intact and anchored in HTML export and JSON Schema', () => {
  const state = makeState('^[A-Z]{3}-\\d{2}$');
  const html = FF.Export.buildHtml(state);
  assert.ok(html.includes('pattern="^[A-Z]{3}-\\d{2}$"'));
  const schema = JSON.parse(FF.Export.buildJsonSchema(state));
  assert.equal(schema.properties.code.pattern, '^[A-Z]{3}-\\d{2}$');
  const unanchored = JSON.parse(FF.Export.buildJsonSchema(makeState('[0-9]{5}')));
  assert.equal(unanchored.properties.code.pattern, '^(?:[0-9]{5})$');
  assert.ok(FF.Export.buildHtml(makeState('[0-9]{5}')).includes('pattern="^(?:[0-9]{5})$"'));
});

test('invalid and oversized patterns remain omitted from exports', () => {
  for (const pattern of ['[', 'x'.repeat(201)]) {
    const state = makeState(pattern);
    assert.equal(FF.Export.buildHtml(state).includes('pattern='), false, pattern);
    assert.equal(JSON.parse(FF.Export.buildJsonSchema(state)).properties.code.pattern, undefined, pattern);
  }
});
