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

test('JSON Schema serializes valid number and slider defaults as JSON numbers',()=>{
 const state=makeState('Numbers','Amount');
 state.elements=[
  {id:'int-str',type:'number',props:{label:'Int',defaultValue:'12',validation:{}}},
  {id:'int-num',type:'number',props:{label:'IntNum',defaultValue:7,validation:{}}},
  {id:'zero-str',type:'number',props:{label:'Zero',defaultValue:'0',validation:{}}},
  {id:'neg-dec',type:'slider',props:{label:'NegDec',defaultValue:'-4.5',validation:{}}},
  {id:'empty',type:'number',props:{label:'Empty',defaultValue:'',validation:{}}},
  {id:'spaces',type:'number',props:{label:'Spaces',defaultValue:'   ',validation:{}}},
  {id:'bad',type:'number',props:{label:'Bad',defaultValue:'abc',validation:{}}},
  {id:'inf',type:'slider',props:{label:'Inf',defaultValue:'Infinity',validation:{}}},
  {id:'nan',type:'number',props:{label:'NaN',defaultValue:NaN,validation:{}}},
  {id:'bool',type:'number',props:{label:'Bool',defaultValue:true,validation:{}}},
  {id:'txt',type:'text',props:{label:'Text',defaultValue:'12',validation:{}}},
  {id:'dt',type:'date',props:{label:'Date',defaultValue:'2026-12-27',validation:{}}}
 ];
 const schema=JSON.parse(FF.Export.buildJsonSchema(state));
 assert.strictEqual(schema.properties['int-str'].default,12);
 assert.strictEqual(schema.properties['int-num'].default,7);
 assert.strictEqual(schema.properties['zero-str'].default,0);
 assert.strictEqual(schema.properties['neg-dec'].default,-4.5);
 for(const id of ['empty','spaces','bad','inf','nan','bool']) {
  assert.equal(Object.hasOwn(schema.properties[id],'default'),false,id+' should omit invalid default');
 }
 assert.strictEqual(schema.properties.txt.default,'12');
 assert.strictEqual(schema.properties.dt.default,'2026-12-27');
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
