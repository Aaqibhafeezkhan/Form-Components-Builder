import test from 'node:test';
import assert from 'node:assert/strict';
import {createHarness} from './support/harness.mjs';
const {FF}=createHarness();
const makeState=(title,label)=>({formConfig:{title,description:'A form',submitLabel:'Send',successMessage:'Thanks'},elements:[{id:'field-1',type:'text',props:{label,placeholder:'Name',helperText:'Help',required:true,width:9999,validation:{}}}],activeTheme:'default'});
test('HTML export escapes user text, rejects unsafe IDs and clamps widths',()=>{
 const state=makeState('</title><script>x</script>','"><img src=x onerror=alert(1)>');
 const html=FF.Export.buildHtml(state);
 assert.equal((html.match(/<script>/g)||[]).length,1);
 assert.equal(html.includes('<img src=x'),false);
 assert.equal(html.includes('fonts.googleapis.com'),false);
 assert.match(html,/width:100%/);
 state.elements[0].id='a" onfocus="x';
 assert.equal(FF.Export.buildHtml(state).includes('onfocus="x'),false);
});
test('JSX export emits literals and valid component identifiers',()=>{
 for(const title of ['123 Survey','','Cafe Order!']) {
  const jsx=FF.Export.buildReactJsx(makeState(title,'label { value }'));
  assert.match(jsx,/export default function (Form123SurveyForm|GeneratedForm|CafeOrderForm)\(/);
  assert.equal(jsx.includes('/*'),false);
  assert.ok(jsx.includes('{'+JSON.stringify('label { value } *')+'}'));
 }
});
test('JSON Schema keeps zero constraints and field formats',()=>{
 const state=makeState('Schema','Field');
 state.elements=[
  {id:'n',type:'number',props:{label:'N',validation:{min:0,max:0,minLength:0,maxLength:0}}},
  {id:'e',type:'email',props:{label:'E',validation:{}}},
  {id:'u',type:'url',props:{label:'U',validation:{}}},
  {id:'d',type:'date',props:{label:'D',validation:{}}},
  {id:'t',type:'time',props:{label:'T',validation:{}}},
  {id:'m',type:'multi-select',props:{label:'M',options:['A','B'],validation:{}}},
  {id:'l',type:'divider',props:{label:'L',validation:{}}}
 ];
 const schema=JSON.parse(FF.Export.buildJsonSchema(state));
 assert.equal(schema.properties.n.minimum,0);
 assert.equal(schema.properties.n.maximum,0);
 assert.equal(schema.properties.n.minLength,0);
 assert.equal(schema.properties.n.maxLength,0);
 assert.equal(schema.properties.e.format,'email');
 assert.equal(schema.properties.u.format,'uri');
 assert.equal(schema.properties.d.format,'date');
 assert.equal(schema.properties.t.format,'time');
 assert.deepEqual(Array.from(schema.properties.m.items.enum),['A','B']);
 assert.equal(schema.properties.l,undefined);
});
test('invalid patterns are omitted from JSON Schema',()=>{
 const state=makeState('Invalid','Pattern'); state.elements[0].props.validation.pattern='[';
 assert.equal(JSON.parse(FF.Export.buildJsonSchema(state)).properties['field-1'].pattern,undefined);
});

test('JSON Schema exports toggle and checkbox fields as booleans with boolean defaults',()=>{
 const state=makeState('Booleans','Flag');
 state.elements=[
  {id:'t-none',type:'toggle',props:{label:'Toggle defaultless',validation:{}}},
  {id:'t-true',type:'toggle',props:{label:'Toggle on',defaultValue:true,validation:{}}},
  {id:'t-false',type:'toggle',props:{label:'Toggle off',defaultValue:false,validation:{}}},
  {id:'c-true',type:'checkbox',props:{label:'Checkbox on',defaultValue:true,validation:{}}},
  {id:'c-false',type:'checkbox',props:{label:'Checkbox off',defaultValue:false,validation:{}}},
  {id:'txt',type:'text',props:{label:'Text',validation:{}}}
 ];
 const schema=JSON.parse(FF.Export.buildJsonSchema(state));
 assert.equal(schema.properties['t-none'].type,'boolean');
 assert.equal(schema.properties['t-none'].default,undefined);
 assert.equal(schema.properties['t-true'].type,'boolean');
 assert.strictEqual(schema.properties['t-true'].default,true);
 assert.equal(schema.properties['t-false'].type,'boolean');
 assert.strictEqual(schema.properties['t-false'].default,false);
 assert.equal(schema.properties['c-true'].type,'boolean');
 assert.strictEqual(schema.properties['c-true'].default,true);
 assert.equal(schema.properties['c-false'].type,'boolean');
 assert.strictEqual(schema.properties['c-false'].default,false);
 assert.equal(schema.properties.txt.type,'string');
});

test('JSON Schema constrains rating fields to values 1 through 5',()=>{
 const state=makeState('Ratings','Score');
 state.elements=[
  {id:'rate',type:'rating',props:{label:'Rating',helperText:'1 to 5',defaultValue:'4',required:true,validation:{}}},
  {id:'choice',type:'radio',props:{label:'Choice',options:['Yes','No'],validation:{}}}
 ];
 const schema=JSON.parse(FF.Export.buildJsonSchema(state));
 const rating=schema.properties.rate;
 assert.equal(rating.type,'string');
 assert.equal(rating.title,'Rating');
 assert.equal(rating.description,'1 to 5');
 assert.equal(rating.default,'4');
 assert.deepEqual(Array.from(rating.enum),['1','2','3','4','5']);
 assert.ok(schema.required.includes('rate'));
 for(const accepted of ['1','2','3','4','5']) assert.ok(rating.enum.includes(accepted));
 for(const rejected of ['0','6',1,'high','']) assert.equal(rating.enum.includes(rejected),false);
 assert.deepEqual(Array.from(schema.properties.choice.enum),['Yes','No']);
});

test('JSON Schema requires at least one item for required array fields',()=>{
 const state=makeState('Choices','Pick');
 state.elements=[
  {id:'req-multi',type:'multi-select',props:{label:'Req Multi',required:true,options:['A','B'],validation:{}}},
  {id:'opt-multi',type:'multi-select',props:{label:'Opt Multi',required:false,options:['A','B'],validation:{}}},
  {id:'req-group',type:'checkbox-group',props:{label:'Req Group',required:true,options:['X','Y'],validation:{}}},
  {id:'opt-group',type:'checkbox-group',props:{label:'Opt Group',options:['X','Y'],validation:{}}}
 ];
 const schema=JSON.parse(FF.Export.buildJsonSchema(state));
 const accepts=(id,value)=>{
  const field=schema.properties[id];
  if(value===undefined) return !schema.required.includes(id);
  if(!Array.isArray(value)) return false;
  if(field.minItems!==undefined && value.length<field.minItems) return false;
  return value.every(item=>typeof item===field.items.type && field.items.enum.includes(item));
 };
 for(const id of ['req-multi','req-group']) {
  assert.equal(schema.properties[id].minItems,1);
  assert.equal(schema.required.includes(id),true);
  assert.equal(accepts(id,undefined),false);
  assert.equal(accepts(id,[]),false);
 }
 assert.equal(accepts('req-multi',['A']),true);
 assert.equal(accepts('req-group',['X']),true);
 assert.deepEqual(Array.from(schema.properties['req-multi'].items.enum),['A','B']);
 assert.deepEqual(Array.from(schema.properties['req-group'].items.enum),['X','Y']);
 for(const id of ['opt-multi','opt-group']) {
  assert.equal(schema.properties[id].minItems,undefined);
  assert.equal(schema.required.includes(id),false);
  assert.equal(accepts(id,undefined),true);
  assert.equal(accepts(id,[]),true);
 }
 assert.equal(accepts('opt-multi',['B']),true);
 assert.equal(accepts('opt-group',['Y']),true);
});

test('JSON Schema and HTML export preserve min/max selections for choice groups',()=>{
 const state=makeState('Limits','Pick');
 state.elements=[
  {id:'ms',type:'multi-select',props:{label:'MS',options:['A','B','C'],validation:{min:1,max:2}}},
  {id:'cg',type:'checkbox-group',props:{label:'CG',options:['X','Y','Z'],validation:{min:2,max:3}}}
 ];
 const schema=JSON.parse(FF.Export.buildJsonSchema(state));
 assert.equal(schema.properties.ms.minItems,1);
 assert.equal(schema.properties.ms.maxItems,2);
 assert.equal(schema.properties.ms.minimum,undefined);
 assert.equal(schema.properties.ms.maximum,undefined);
 assert.equal(schema.properties.cg.minItems,2);
 assert.equal(schema.properties.cg.maxItems,3);
 const html=FF.Export.buildHtml(state);
 assert.match(html,/select[^>]*multiple[^>]*data-min-selections="1"[^>]*data-max-selections="2"/);
 assert.match(html,/data-required-group="false"[^>]*data-min-selections="2"[^>]*data-max-selections="3"/);
 assert.match(html,/data-min-selections/);
 const formJson=JSON.parse(FF.Export.buildFormJson(state));
 assert.deepEqual(formJson.elements[0].props.validation,{min:1,max:2});
 assert.deepEqual(formJson.elements[1].props.validation,{min:2,max:3});
});

test('React JSX keeps native validation enabled and requires radio groups',()=>{
 const jsx=FF.Export.buildReactJsx({formConfig:{title:'Survey'},elements:[{id:'choice',type:'radio',props:{label:'Choice',required:true,options:['One','Two']}}]});
 assert.doesNotMatch(jsx,/noValidate/);
 assert.match(jsx,/<input type="radio"[^>]*required=\{true\}/);
});

const themeHtml=theme=>FF.Export.buildHtml({...makeState('Themed','Name'),...(theme===undefined?{}:{activeTheme:theme})});
const rootBlock=html=>html.match(/:root \{([^}]*)\}/)[1];
test('HTML export defaults to Default theme tokens and keeps the original Default appearance',()=>{
 const html=themeHtml('default');
 assert.equal(themeHtml(undefined),html);
 assert.equal(themeHtml('unknown'),html);
 const root=rootBlock(html);
 for(const token of ['--color-background: #F3F4F6','--color-text-primary: #111827','--color-surface: #fff','--color-primary: #4F46E5','--color-primary-hover: #4338CA','--color-text-secondary: #6B7280','--color-input-border: #D1D5DB','--btn-radius: 8px','--form-shadow: 0 4px 24px rgba(0,0,0,.08)']) assert.ok(root.includes(token),token);
});
test('HTML export embeds explicit tokens for each theme',()=>{
 const expected={
  default:['--color-primary: #4F46E5','--color-background: #F3F4F6'],
  dark:['--color-primary: #818CF8','--color-surface: #1F2937','--color-background: #111827','--color-text-primary: #F9FAFB','--color-border: #374151'.replace('border','input-border')],
  minimal:['--color-primary: #111827','--color-background: #F5F5F5','--color-text-secondary: #4B5563','--btn-radius: 2px','--form-shadow: none'],
  corporate:['--color-primary: #0EA5E9','--color-primary-hover: #0284C7','--color-background: #F1F5F9','--color-text-primary: #0F172A','--color-input-border: #CBD5E1']
 };
 const roots=new Set();
 for(const [theme,tokens] of Object.entries(expected)) {
  const root=rootBlock(themeHtml(theme));
  roots.add(root);
  for(const token of tokens) assert.ok(root.includes(token),theme+': '+token);
 }
 assert.equal(roots.size,4);
});
test('themed HTML exports are self-contained',()=>{
 for(const theme of ['default','dark','minimal','corporate']) {
  const html=themeHtml(theme);
  assert.doesNotMatch(html,/<link\b/i);
  assert.doesNotMatch(html,/@import/i);
  assert.doesNotMatch(html,/<script[^>]*\ssrc=/i);
  assert.doesNotMatch(html,/https?:\/\//i);
  assert.doesNotMatch(html,/themes\.css|theme-(dark|minimal|corporate|default)/);
  assert.equal((html.match(/<style>/g)||[]).length,1);
 }
});

test('HTML export associates helper text with text, select and textarea controls', () => {
  const state = makeState('Descriptions', 'Field');
  state.elements = [
    { id: 'name', type: 'text', props: { helperText: 'Full <name>' } },
    { id: 'choice', type: 'dropdown', props: { helperText: 'Choose one' } },
    { id: 'notes', type: 'textarea', props: { helperText: 'Optional details' } },
    { id: 'empty', type: 'text', props: { helperText: '' } },
  ];
  const html = FF.Export.buildHtml(state);
  assert.match(html, /<input[^>]*id="name"[^>]*aria-describedby="ff-helper:name"/);
  assert.match(html, /<select[^>]*id="choice"[^>]*aria-describedby="ff-helper:choice"/);
  assert.match(html, /<textarea[^>]*id="notes"[^>]*aria-describedby="ff-helper:notes"/);
  assert.match(html, /<p id="ff-helper:name"[^>]*>Full &lt;name&gt;<\/p>/);
  assert.match(html, /<p id="ff-helper:choice"[^>]*>Choose one<\/p>/);
  assert.match(html, /<p id="ff-helper:notes"[^>]*>Optional details<\/p>/);
  assert.doesNotMatch(html, /ff-helper:empty/);
});


test('JSON Schema converts finite numeric defaults to numbers and omits invalid values', () => {
  const state = makeState('Numeric defaults', 'Value');
  state.elements = [
    { id: 'number-zero', type: 'number', props: { defaultValue: '0', validation: {} } },
    { id: 'number-negative', type: 'number', props: { defaultValue: '-12.5', validation: {} } },
    { id: 'slider-decimal', type: 'slider', props: { defaultValue: '3.75', validation: {} } },
    { id: 'number-empty', type: 'number', props: { defaultValue: '', validation: {} } },
    { id: 'slider-whitespace', type: 'slider', props: { defaultValue: '  \t ', validation: {} } },
    { id: 'number-invalid', type: 'number', props: { defaultValue: 'not-a-number', validation: {} } },
    { id: 'number-nan', type: 'number', props: { defaultValue: NaN, validation: {} } },
    { id: 'slider-infinity', type: 'slider', props: { defaultValue: Infinity, validation: {} } },
    { id: 'number-true', type: 'number', props: { defaultValue: true, validation: {} } },
    { id: 'number-false', type: 'number', props: { defaultValue: false, validation: {} } },
    { id: 'text-number-like', type: 'text', props: { defaultValue: '12', validation: {} } },
    { id: 'date-string', type: 'date', props: { defaultValue: '2026-12-28', validation: {} } },
  ];

  const schema = JSON.parse(FF.Export.buildJsonSchema(state));
  assert.equal(schema.properties['number-zero'].type, 'number');
  assert.strictEqual(schema.properties['number-zero'].default, 0);
  assert.strictEqual(schema.properties['number-negative'].default, -12.5);
  assert.strictEqual(schema.properties['slider-decimal'].default, 3.75);

  for (const id of [
    'number-empty',
    'slider-whitespace',
    'number-invalid',
    'number-nan',
    'slider-infinity',
    'number-true',
    'number-false',
  ]) {
    assert.equal(Object.hasOwn(schema.properties[id], 'default'), false, id);
  }

  assert.equal(schema.properties['text-number-like'].type, 'string');
  assert.strictEqual(schema.properties['text-number-like'].default, '12');
  assert.equal(schema.properties['date-string'].type, 'string');
  assert.strictEqual(schema.properties['date-string'].default, '2026-12-28');
  assert.equal(schema.properties['date-string'].format, 'date');
});

test('HTML export and JSON Schema use the full-value pattern contract',()=>{
 const state=makeState('Patterns','ZIP');
 state.elements[0].props.validation.pattern='[0-9]{5}';
 const schema=JSON.parse(FF.Export.buildJsonSchema(state));
 assert.equal(schema.properties['field-1'].pattern,'^(?:[0-9]{5})$');
 const html=FF.Export.buildHtml(state);
 assert.ok(html.includes('pattern="^(?:[0-9]{5})$"'));
 const matches=value=>new RegExp(schema.properties['field-1'].pattern).test(value);
 assert.equal(matches('12345'),true);
 for(const value of [' 12345','12345 ','123456','x12345']) assert.equal(matches(value),false,value);
});
test('anchored patterns keep their form and invalid patterns are omitted from HTML and schema',()=>{
 const state=makeState('Anchored','Code');
 state.elements[0].props.validation.pattern='^[A-Z]+$';
 const html=FF.Export.buildHtml(state);
 const schema=JSON.parse(FF.Export.buildJsonSchema(state));
 assert.equal(schema.properties['field-1'].pattern,'^[A-Z]+$');
 assert.ok(html.includes('pattern="^[A-Z]+$"'));
 state.elements[0].props.validation.pattern='[';
 const invalidHtml=FF.Export.buildHtml(state);
 const invalidSchema=JSON.parse(FF.Export.buildJsonSchema(state));
 assert.equal(invalidSchema.properties['field-1'].pattern,undefined);
 assert.equal(/pattern="/.test(invalidHtml),false);
});
test('JSX export renders file and time inputs with escaping and omits unsupported attributes', () => {
  const state = makeState('Uploads', 'Field');
  state.elements = [
    {
      id: 'resume-upload',
      type: 'file',
      props: {
        label: 'Upload {CV} / "PDF"',
        helperText: 'Max <5MB> / PDF',
        required: true,
        value: 'secret.pdf',
        defaultValue: 'C:\\secret.pdf',
        placeholder: 'Choose {file}',
        validation: { min: 1, max: 10, minLength: 2, maxLength: 50, pattern: '^[a-z]+$' },
      },
    },
    {
      id: 'optional-file',
      type: 'file',
      props: { label: 'Attachment', required: false },
    },
    {
      id: 'meeting-time',
      type: 'time',
      props: {
        label: 'Start {Time} / "IST"',
        helperText: 'Use <24h> / format',
        required: true,
        value: '09:30',
        defaultValue: '09:30',
        placeholder: '09:00',
        validation: { min: 0, max: 23, minLength: 5, maxLength: 5, pattern: '^[0-9:]+$' },
      },
    },
    {
      id: 'optional-time',
      type: 'time',
      props: { label: 'End Time', required: false },
    },
  ];

  const jsx = FF.Export.buildReactJsx(state);
  const inputFor = (id) => {
    const match = jsx.match(new RegExp('<input[^>]*id=\\{"' + id + '"\\}[^>]*/>'));
    assert.ok(match, 'input for ' + id + ' exists');
    return match[0];
  };

  const resume = inputFor('resume-upload');
  assert.match(resume, /type="file"/);
  assert.match(resume, /name=\{"resume-upload"\}/);
  assert.match(resume, /required=\{true\}/);
  assert.doesNotMatch(resume, /\b(value|defaultValue|placeholder|min|max|minLength|maxLength|pattern)=/);
  assert.equal(jsx.includes('secret.pdf'), false);
  assert.equal(jsx.includes('Choose {file}'), false);
  assert.ok(jsx.includes('<label htmlFor={"resume-upload"}>{"Upload {CV} \\u002f \\"PDF\\" *"}</label>'));
  assert.ok(jsx.includes('<p className="helper">{"Max <5MB> \\u002f PDF"}</p>'));

  const optionalFile = inputFor('optional-file');
  assert.match(optionalFile, /type="file"/);
  assert.match(optionalFile, /name=\{"optional-file"\}/);
  assert.doesNotMatch(optionalFile, /\b(required|value|defaultValue|placeholder)=/);
  assert.ok(jsx.includes('<label htmlFor={"optional-file"}>{"Attachment"}</label>'));

  const meetingTime = inputFor('meeting-time');
  assert.match(meetingTime, /type="time"/);
  assert.match(meetingTime, /name=\{"meeting-time"\}/);
  assert.match(meetingTime, /required=\{true\}/);
  assert.doesNotMatch(meetingTime, /\b(value|defaultValue|placeholder|min|max|minLength|maxLength|pattern)=/);
  assert.equal(jsx.includes('09:00'), false);
  assert.ok(jsx.includes('<label htmlFor={"meeting-time"}>{"Start {Time} \\u002f \\"IST\\" *"}</label>'));
  assert.ok(jsx.includes('<p className="helper">{"Use <24h> \\u002f format"}</p>'));

  const optionalTime = inputFor('optional-time');
  assert.match(optionalTime, /type="time"/);
  assert.match(optionalTime, /name=\{"optional-time"\}/);
  assert.doesNotMatch(optionalTime, /\b(required|placeholder)=/);
  assert.ok(jsx.includes('<label htmlFor={"optional-time"}>{"End Time"}</label>'));

  assert.equal((jsx.match(/<p className="helper">/g) || []).length, 2);
});
