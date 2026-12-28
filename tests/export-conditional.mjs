import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHarness} from './support/harness.mjs';

const {FF} = createHarness();

function makeState(elements) {
  return {
    formConfig: {title: 'Conditional Form', description: 'Rules', submitLabel: 'Send', successMessage: 'Saved'},
    elements,
    activeTheme: 'default'
  };
}

function showRule(field, operator, value = '') {
  return {field, operator, value};
}

function conditional(action, rules, options = {}) {
  return {
    enabled: options.enabled !== false,
    action,
    logicOperator: options.operator || 'AND',
    rules
  };
}

function field(id, type, props = {}, conditionalLogic) {
  const element = {id, type, props: Object.assign({label: id, validation: {}}, props)};
  if (conditionalLogic) element.conditionalLogic = conditionalLogic;
  return element;
}

function logicConfigs(html) {
  const match = html.match(/<script type="application\/json" id="ff-conditional-logic">([\s\S]*?)<\/script>/);
  return match ? JSON.parse(match[1]) : [];
}

class FakeNode {
  constructor(tag, options = {}) {
    this.tagName = String(tag).toUpperCase();
    this.type = options.type || '';
    this.name = options.name || '';
    this.id = options.id || '';
    this.value = options.value !== undefined ? options.value : '';
    this.checked = Boolean(options.checked);
    this.disabled = false;
    this.required = Boolean(options.required);
    this.multiple = Boolean(options.multiple);
    this.selectedOptions = options.selectedOptions || [];
    this.hidden = false;
    this.style = {};
    this.dataset = Object.assign({}, options.dataset || {});
    this.attrs = Object.assign({}, options.attrs || {});
    this.children = [];
    this.parent = null;
    this.listeners = {};
    this.customError = '';
  }

  append(child) {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  setAttribute(name, value) {
    this.attrs[name] = String(value);
    if (name === 'hidden') this.hidden = true;
  }

  addEventListener(type, listener) {
    (this.listeners[type] || (this.listeners[type] = [])).push(listener);
  }

  dispatch(type, event = {}) {
    const eventObject = Object.assign({
      target: this,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }
    }, event);
    (this.listeners[type] || []).slice().forEach(listener => listener(eventObject));
    return eventObject;
  }

  setCustomValidity(message) {
    this.customError = String(message || '');
  }

  matches(selector) {
    return selector.split(',').some(part => this.matchesOne(part.trim()));
  }

  matchesOne(selector) {
    let checked = false;
    let text = selector;
    if (text.endsWith(':checked')) {
      checked = true;
      text = text.slice(0, -8);
    }
    const match = text.match(/^([a-zA-Z]+)?(?:\[([^\]=]+)(?:=(?:"([^"]*)"|([^\]]*)))?\])?$/);
    if (!match) return false;
    const tag = match[1];
    const attr = match[2];
    const value = match[3] !== undefined ? match[3] : match[4];
    if (tag && this.tagName !== tag.toUpperCase()) return false;
    if (checked && !this.checked) return false;
    if (attr) {
      let actual;
      if (attr === 'type') actual = this.type;
      else if (attr === 'name') actual = this.name;
      else if (attr === 'data-required-group') actual = this.dataset.requiredGroup !== undefined ? this.dataset.requiredGroup : this.attrs[attr];
      else if (attr === 'data-ff-field') actual = this.attrs[attr] !== undefined ? this.attrs[attr] : this.dataset.ffField;
      else actual = this.attrs[attr] !== undefined ? this.attrs[attr] : this.dataset[attr];
      if (value === undefined) {
        if (actual === undefined || actual === null) return false;
      } else if (String(actual) !== value) {
        return false;
      }
    }
    return true;
  }

  querySelectorAll(selector) {
    const found = [];
    const visit = node => {
      for (const child of node.children) {
        if (child.matches(selector)) found.push(child);
        visit(child);
      }
    };
    visit(this);
    return found;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }

  closest(selector) {
    let node = this;
    while (node) {
      if (node.matches && node.matches(selector)) return node;
      node = node.parent;
    }
    return null;
  }
}

function setup(state) {
  const html = FF.Export.buildHtml(state);
  const configs = logicConfigs(html);
  const configured = new Set(configs.map(config => config.id));
  const form = new FakeNode('form', {id: 'main-form'});
  const success = new FakeNode('div', {id: 'success-msg'});
  const nodes = {'main-form': form, 'success-msg': success};
  if (configs.length) {
    const logicNode = new FakeNode('script', {id: 'ff-conditional-logic'});
    logicNode.textContent = html.match(/<script type="application\/json" id="ff-conditional-logic">([\s\S]*?)<\/script>/)[1];
    nodes['ff-conditional-logic'] = logicNode;
  }
  const byName = {};
  const wraps = {};
  for (const el of state.elements) {
    const props = el.props || {};
    let container = form;
    if (configured.has(el.id)) {
      container = form.append(new FakeNode('div', {attrs: {'data-ff-field': el.id}}));
      wraps[el.id] = container;
    }
    const addControl = control => {
      container.append(control);
      (byName[el.id] || (byName[el.id] = [])).push(control);
      return control;
    };
    if (el.type === 'dropdown' || el.type === 'multi-select') {
      const select = addControl(new FakeNode('select', {name: el.id, required: !!props.required, multiple: el.type === 'multi-select'}));
      (props.options || []).forEach(option => select.append(new FakeNode('option', {value: option})));
      if (el.type === 'dropdown') select.value = props.defaultValue !== undefined ? String(props.defaultValue) : '';
    } else if (el.type === 'radio' || el.type === 'rating') {
      const options = el.type === 'rating' ? ['1', '2', '3', '4', '5'] : (props.options || []);
      options.forEach((option, index) => addControl(new FakeNode('input', {
        type: 'radio',
        name: el.id,
        value: option,
        required: !!props.required && index === 0,
        checked: el.type === 'radio' && props.defaultValue === option
      })));
    } else if (el.type === 'checkbox' || el.type === 'toggle') {
      addControl(new FakeNode('input', {
        type: 'checkbox',
        name: el.id,
        required: !!props.required,
        checked: props.defaultValue === true || props.defaultValue === 'true'
      }));
    } else if (el.type === 'checkbox-group') {
      const group = new FakeNode('div', {
        dataset: {requiredGroup: props.required ? 'true' : 'false'},
        attrs: {'data-required-group': props.required ? 'true' : 'false'}
      });
      container.append(group);
      (props.options || []).forEach(option => {
        const checkbox = new FakeNode('input', {type: 'checkbox', name: el.id, value: option});
        group.append(checkbox);
        (byName[el.id] || (byName[el.id] = [])).push(checkbox);
      });
    } else if (el.type === 'textarea') {
      addControl(new FakeNode('textarea', {name: el.id, required: !!props.required, value: props.defaultValue !== undefined ? String(props.defaultValue) : ''}));
    } else if (el.type === 'hidden') {
      addControl(new FakeNode('input', {type: 'hidden', name: el.id, value: props.defaultValue !== undefined ? String(props.defaultValue) : ''}));
    } else if (!['divider', 'section-header', 'rich-text'].includes(el.type)) {
      addControl(new FakeNode('input', {
        type: el.type || 'text',
        name: el.id,
        required: !!props.required,
        value: props.defaultValue !== undefined ? String(props.defaultValue) : ''
      }));
    }
  }
  form.reportValidity = () => {
    const controls = form.querySelectorAll('input,select,textarea');
    for (const control of controls) {
      if (control.disabled || control.type === 'hidden') continue;
      if (control.customError) return false;
      if (control.type === 'radio') {
        if (control.required) {
          const radios = form.querySelectorAll('[name="' + control.name + '"]');
          if (!radios.some(radio => radio.checked)) return false;
        }
        continue;
      }
      if (control.type === 'checkbox') {
        if (control.required && !control.checked) return false;
        continue;
      }
      if (control.required && String(control.value).trim() === '') return false;
    }
    return true;
  };
  const document = {getElementById(id) { return nodes[id] || null; }};
  vm.runInNewContext(html.match(/<script>\n([\s\S]*?)<\/script>\n<\/body>/)[1], {document, console});
  const control = name => byName[name][0];
  const controls = name => byName[name];
  const setValue = (name, value) => {
    const list = byName[name];
    const target = list[0];
    if (target.tagName === 'SELECT' && target.multiple) {
      target.selectedOptions = target.children.filter(option => value.includes(option.value));
    } else {
      target.value = value;
    }
    form.dispatch('input', {target});
    form.dispatch('change', {target});
  };
  const setChecked = (name, index, checked) => {
    const target = byName[name][index || 0];
    target.checked = checked;
    form.dispatch('change', {target});
  };
  const submit = () => {
    success.style.display = '';
    const event = form.dispatch('submit');
    return {success: success.style.display === 'block', prevented: event.defaultPrevented};
  };
  return {html, configs, form, success, byName, wraps, control, controls, setValue, setChecked, submit};
}

test('standalone HTML embeds validated conditional rules and sanitizes unsafe values', () => {
  const evilValue = '</script><script>alert(1)</script>';
  const elements = [
    field('role', 'dropdown', {label: 'Role', options: ['Student', 'Teacher']}),
    field('bio', 'text', {label: 'Bio'}),
    field('school', 'text', {label: 'School'}, conditional('show', [showRule('role', 'equals', 'Teacher')])),
    field('guardian', 'text', {label: 'Guardian', required: true}, conditional('show', [showRule('role', 'equals', 'Student')])),
    field('notes', 'text', {label: 'Notes'}, conditional('require', [showRule('role', 'equals', 'Teacher')])),
    field('legacy', 'text', {label: 'Legacy', required: true}, conditional('disable', [showRule('role', 'equals', 'Student')])),
    field('andField', 'text', {label: 'And'}, conditional('show', [showRule('role', 'equals', 'Teacher'), showRule('bio', 'is_not_empty')])),
    field('orField', 'text', {label: 'Or'}, conditional('hide', [showRule('role', 'equals', 'Student'), showRule('bio', 'contains', 'urgent')], {operator: 'OR'})),
    field('missingRef', 'text', {label: 'Missing'}, conditional('show', [showRule('ghost', 'is_empty')])),
    field('evil', 'text', {label: 'Evil'}, conditional('show', [showRule('role', 'equals', evilValue)])),
    field('badField', 'text', {label: 'Bad field'}, conditional('show', [showRule('x" onload="1', 'equals', 'a')])),
    field('badOp', 'text', {label: 'Bad op'}, conditional('show', [showRule('role', 'eval', 'a')])),
    field('badAction', 'text', {label: 'Bad action'}, conditional('execute', [showRule('role', 'equals', 'Teacher')])),
    field('off', 'text', {label: 'Off'}, conditional('show', [showRule('role', 'equals', 'Teacher')], {enabled: false})),
    field('tooMany', 'text', {label: 'Too many'}, conditional('show', Array.from({length: 21}, () => showRule('role', 'equals', 'Teacher')))),
    field('unsafe id', 'text', {label: 'Unsafe'})
  ];
  const html = FF.Export.buildHtml(makeState(elements));
  const configs = logicConfigs(html);
  const byId = Object.fromEntries(configs.map(config => [config.id, config]));
  assert.deepEqual(Object.keys(byId).sort(), ['andField', 'evil', 'guardian', 'legacy', 'missingRef', 'notes', 'orField', 'school']);
  assert.equal(html.includes('data-ff-field="school"'), true);
  assert.equal(html.includes('data-ff-field="guardian"'), true);
  for (const id of ['role', 'badField', 'badOp', 'badAction', 'off', 'tooMany']) {
    assert.equal(html.includes('data-ff-field="' + id + '"'), false, id);
  }
  assert.deepEqual(byId.guardian, {id: 'guardian', action: 'show', operator: 'AND', baseRequired: true, rules: [{field: 'role', operator: 'equals', value: 'Student'}]});
  assert.equal(byId.legacy.baseRequired, true);
  assert.equal(byId.orField.operator, 'OR');
  assert.equal(byId.orField.action, 'hide');
  assert.deepEqual(byId.missingRef.rules, [{field: 'ghost', operator: 'is_empty', value: ''}]);
  assert.deepEqual(byId.evil.rules, [{field: 'role', operator: 'equals', value: evilValue}]);
  assert.equal(html.includes(evilValue), false);
  assert.equal(html.includes('</script><script>alert(1)'), false);
  assert.equal((html.match(/<script>/g) || []).length, 1);
  assert.equal((html.match(/<script type="application\/json" id="ff-conditional-logic">/g) || []).length, 1);
  assert.equal(FF.Export.buildHtml(makeState([field('plain', 'text')])).includes('<script type="application/json" id="ff-conditional-logic">'), false);
});

test('show action hides fields and does not let hidden required fields block submission', () => {
  const scenario = setup(makeState([
    field('role', 'dropdown', {options: ['Student', 'Teacher']}),
    field('guardian', 'text', {required: true}, conditional('show', [showRule('role', 'equals', 'Teacher')])),
    field('school', 'text', {}, conditional('show', [showRule('role', 'equals', 'Teacher')]))
  ]));
  assert.equal(scenario.wraps.guardian.hidden, true);
  assert.equal(scenario.control('guardian').disabled, true);
  assert.equal(scenario.control('guardian').required, false);
  assert.equal(scenario.wraps.school.hidden, true);
  assert.equal(scenario.submit().success, true, 'hidden required field must not block submit');
  scenario.setValue('role', 'Teacher');
  assert.equal(scenario.wraps.guardian.hidden, false);
  assert.equal(scenario.control('guardian').disabled, false);
  assert.equal(scenario.control('guardian').required, true);
  assert.equal(scenario.wraps.school.hidden, false);
  assert.equal(scenario.submit().success, false);
  scenario.setValue('guardian', 'Ada');
  assert.equal(scenario.submit().success, true);
  scenario.setValue('role', 'Student');
  assert.equal(scenario.wraps.guardian.hidden, true);
  assert.equal(scenario.control('guardian').required, false);
  assert.equal(scenario.submit().success, true);
});

test('hide, require and disable actions update visibility and validation state', () => {
  const scenario = setup(makeState([
    field('role', 'dropdown', {options: ['Student', 'Teacher']}),
    field('alt', 'text', {}, conditional('hide', [showRule('role', 'equals', 'Teacher')])),
    field('notes', 'text', {}, conditional('require', [showRule('role', 'equals', 'Teacher')])),
    field('mandatory', 'text', {required: true}, conditional('require', [showRule('role', 'equals', 'Teacher')])),
    field('legacy', 'text', {required: true}, conditional('disable', [showRule('role', 'equals', 'Student')]))
  ]));
  assert.equal(scenario.wraps.alt.hidden, false);
  assert.equal(scenario.control('alt').disabled, false);
  assert.equal(scenario.control('notes').required, false);
  assert.equal(scenario.control('mandatory').required, true);
  assert.equal(scenario.control('legacy').disabled, false);
  assert.equal(scenario.control('legacy').required, true);
  scenario.setValue('role', 'Student');
  assert.equal(scenario.wraps.alt.hidden, false);
  assert.equal(scenario.control('legacy').disabled, true);
  assert.equal(scenario.control('legacy').required, false);
  assert.equal(scenario.control('mandatory').required, true);
  scenario.setValue('mandatory', 'Present');
  assert.equal(scenario.submit().success, true, 'disabled required field must not block submit');
  scenario.setValue('role', 'Teacher');
  assert.equal(scenario.wraps.alt.hidden, true);
  assert.equal(scenario.control('alt').disabled, true);
  assert.equal(scenario.control('notes').required, true);
  assert.equal(scenario.control('legacy').disabled, false);
  assert.equal(scenario.control('legacy').required, true);
  assert.equal(scenario.submit().success, false, 'require action and newly enabled required field block');
  scenario.setValue('notes', 'Added');
  assert.equal(scenario.submit().success, false, 'legacy is required again');
  scenario.setValue('legacy', 'Filled');
  assert.equal(scenario.submit().success, true);
});

test('AND and OR rules re-evaluate for text, checkbox and checkbox-group sources', () => {
  const scenario = setup(makeState([
    field('role', 'dropdown', {options: ['Student', 'Teacher']}),
    field('bio', 'text'),
    field('confirm', 'checkbox'),
    field('topics', 'checkbox-group', {options: ['a', 'b', 'c']}),
    field('single', 'checkbox-group', {options: ['only']}),
    field('andField', 'text', {}, conditional('show', [showRule('role', 'equals', 'Teacher'), showRule('confirm', 'equals', true)])),
    field('orField', 'text', {}, conditional('show', [showRule('role', 'equals', 'Student'), showRule('bio', 'contains', 'urgent')], {operator: 'OR'})),
    field('arrayField', 'text', {}, conditional('show', [showRule('topics', 'contains', 'b')])),
    field('singleField', 'text', {}, conditional('show', [showRule('single', 'contains', 'only')]))
  ]));
  assert.equal(scenario.wraps.andField.hidden, true);
  assert.equal(scenario.wraps.orField.hidden, true);
  assert.equal(scenario.wraps.arrayField.hidden, true);
  assert.equal(scenario.wraps.singleField.hidden, true);
  scenario.setChecked('single', 0, true);
  assert.equal(scenario.wraps.singleField.hidden, false);
  scenario.setChecked('single', 0, false);
  assert.equal(scenario.wraps.singleField.hidden, true);
  scenario.setValue('role', 'Teacher');
  assert.equal(scenario.wraps.andField.hidden, true);
  scenario.setChecked('confirm', 0, true);
  assert.equal(scenario.wraps.andField.hidden, false);
  scenario.setChecked('confirm', 0, false);
  assert.equal(scenario.wraps.andField.hidden, true);
  scenario.setValue('role', 'Student');
  assert.equal(scenario.wraps.orField.hidden, false);
  scenario.setChecked('topics', 1, true);
  assert.equal(scenario.wraps.arrayField.hidden, false);
  scenario.setChecked('topics', 1, false);
  assert.equal(scenario.wraps.arrayField.hidden, true);
  scenario.setValue('role', 'Teacher');
  assert.equal(scenario.wraps.orField.hidden, true);
  scenario.setValue('bio', 'This is urgent');
  assert.equal(scenario.wraps.orField.hidden, false);
});

test('required checkbox groups skip hidden or disabled fields and activate with require action', () => {
  const scenario = setup(makeState([
    field('role', 'dropdown', {options: ['Student', 'Teacher', 'Parent']}),
    field('combo', 'checkbox-group', {options: ['A', 'B'], required: true}, conditional('show', [showRule('role', 'equals', 'Student')])),
    field('extra', 'checkbox-group', {options: ['X']}, conditional('require', [showRule('role', 'equals', 'Parent')]))
  ]));
  assert.equal(scenario.wraps.combo.hidden, true);
  assert.equal(scenario.submit().success, true, 'hidden required checkbox group must not block submit');
  scenario.setValue('role', 'Student');
  assert.equal(scenario.wraps.combo.hidden, false);
  assert.equal(scenario.controls('combo')[0].disabled, false);
  assert.equal(scenario.submit().success, false);
  assert.match(scenario.controls('combo')[0].customError, /Select at least one option/);
  scenario.setChecked('combo', 0, true);
  assert.equal(scenario.controls('combo')[0].customError, '');
  assert.equal(scenario.submit().success, true);
  scenario.setValue('role', 'Parent');
  assert.equal(scenario.wraps.combo.hidden, true);
  assert.equal(scenario.submit().success, false, 'require action activates optional checkbox group');
  assert.match(scenario.controls('extra')[0].customError, /Select at least one option/);
  scenario.setChecked('extra', 0, true);
  assert.equal(scenario.controls('extra')[0].customError, '');
  assert.equal(scenario.submit().success, true);
  scenario.setValue('role', 'Teacher');
  assert.equal(scenario.controls('extra')[0].customError, '');
  assert.equal(scenario.submit().success, true);
});

test('missing references and all conditional rule operators work without errors', () => {
  const scenario = setup(makeState([
    field('role', 'dropdown', {options: ['Student', 'Teacher']}),
    field('bio', 'text'),
    field('emptyRule', 'text', {}, conditional('show', [showRule('ghost', 'is_empty')])),
    field('notEmptyRule', 'text', {}, conditional('show', [showRule('ghost', 'is_not_empty')])),
    field('equalsRule', 'text', {}, conditional('show', [showRule('bio', 'equals', 'yes')])),
    field('notEqualsRule', 'text', {}, conditional('show', [showRule('bio', 'not_equals', 'no')])),
    field('containsRule', 'text', {}, conditional('show', [showRule('bio', 'contains', 'secret')]))
  ]));
  assert.equal(scenario.wraps.emptyRule.hidden, false);
  assert.equal(scenario.wraps.notEmptyRule.hidden, true);
  assert.equal(scenario.wraps.equalsRule.hidden, true);
  assert.equal(scenario.wraps.notEqualsRule.hidden, false);
  assert.equal(scenario.wraps.containsRule.hidden, true);
  scenario.setValue('bio', 'yes');
  assert.equal(scenario.wraps.equalsRule.hidden, false);
  assert.equal(scenario.wraps.notEqualsRule.hidden, false);
  assert.equal(scenario.wraps.containsRule.hidden, true);
  scenario.setValue('bio', 'yes secret');
  assert.equal(scenario.wraps.equalsRule.hidden, true);
  assert.equal(scenario.wraps.notEqualsRule.hidden, false);
  assert.equal(scenario.wraps.containsRule.hidden, false);
  scenario.setValue('bio', 'no');
  assert.equal(scenario.wraps.equalsRule.hidden, true);
  assert.equal(scenario.wraps.notEqualsRule.hidden, true);
  assert.equal(scenario.wraps.containsRule.hidden, true);
});
