import test from 'node:test';
import assert from 'node:assert/strict';
import {createHarness} from './support/harness.mjs';
const {FF}=createHarness();

const stateWith = elements => ({formConfig:{title:'Export',description:'',submitLabel:'Send',successMessage:'Thanks'},elements,activeTheme:'default'});
const inputFor = (jsx, id) => {
  const match = jsx.match(new RegExp('<input[^>]*id=\\{"' + id + '"\\}[^>]*>'));
  assert.ok(match, 'input for ' + id + ' exists');
  return match[0];
};

test('JSX export maps numeric min and max, including zero values', () => {
  const jsx = FF.Export.buildReactJsx(stateWith([
    {id:'zero-bounds',type:'number',props:{label:'Zero',validation:{min:0,max:0}}},
    {id:'range-bounds',type:'number',props:{label:'Range',required:true,validation:{min:-5,max:12.5}}},
    {id:'text-bounds',type:'text',props:{label:'Text',validation:{min:0,max:100,minLength:0,maxLength:100,pattern:'[0-9]+'}}}
  ]));
  const zero = inputFor(jsx, 'zero-bounds');
  assert.match(zero, /min=\{0\}/);
  assert.match(zero, /max=\{0\}/);
  assert.doesNotMatch(zero, /minLength|maxLength|pattern/);
  const range = inputFor(jsx, 'range-bounds');
  assert.match(range, /min=\{-5\}/);
  assert.match(range, /max=\{12\.5\}/);
  assert.match(range, /required=\{true\}/);
  const text = inputFor(jsx, 'text-bounds');
  assert.doesNotMatch(text, / min=| max=| min=\{/);
  assert.match(text, /minLength=\{0\}/);
  assert.match(text, /maxLength=\{100\}/);
  assert.match(text, /pattern=\{"\^\(\?:\[0-9\]\+\)\$"\}/);
});

test('JSX export maps text lengths to text-like inputs and textareas', () => {
  const jsx = FF.Export.buildReactJsx(stateWith([
    {id:'email-field',type:'email',props:{label:'Email',validation:{minLength:3,maxLength:254}}},
    {id:'url-field',type:'url',props:{label:'URL',validation:{minLength:10,maxLength:2048}}},
    {id:'tel-field',type:'tel',props:{label:'Tel',validation:{minLength:7,maxLength:20}}},
    {id:'notes',type:'textarea',props:{label:'Notes',required:true,validation:{minLength:0,maxLength:500,pattern:'[a-z]+'}}}
  ]));
  for (const [id,min,max] of [['email-field',3,254],['url-field',10,2048],['tel-field',7,20]]) {
    const input = inputFor(jsx, id);
    assert.match(input, new RegExp('minLength=\\{' + min + '\\}'), id);
    assert.match(input, new RegExp('maxLength=\\{' + max + '\\}'), id);
  }
  const notes = jsx.match(/<textarea[^>]*id=\{"notes"\}[^>]*>/);
  assert.ok(notes);
  assert.match(notes[0], /minLength=\{0\}/);
  assert.match(notes[0], /maxLength=\{500\}/);
  assert.match(notes[0], /required=\{true\}/);
  assert.doesNotMatch(notes[0], /pattern=/, 'textarea does not take a pattern attribute');
});

test('JSX export includes only valid, bounded, safely escaped patterns', () => {
  const jsx = FF.Export.buildReactJsx(stateWith([
    {id:'good-pattern',type:'text',props:{label:'Code',validation:{pattern:'^[A-Z]+$'}}},
    {id:'quote-pattern',type:'text',props:{label:'Quote',validation:{pattern:'^[a-z"<>&/]+$'}}},
    {id:'bad-pattern',type:'text',props:{label:'Bad',validation:{pattern:'['}}},
    {id:'long-pattern',type:'text',props:{label:'Long',validation:{pattern:'a'.repeat(201)}}},
    {id:'empty-pattern',type:'text',props:{label:'Empty',validation:{pattern:''}}}
  ]));
  assert.match(inputFor(jsx, 'good-pattern'), /pattern=\{"\^\[A-Z\]\+\$"\}/);
  assert.ok(jsx.includes('pattern={"^[a-z\\"<>&\\u002f]+$"}'), 'quotes and slashes are escaped in the pattern literal');
  assert.doesNotMatch(inputFor(jsx, 'bad-pattern'), /pattern=/);
  assert.doesNotMatch(inputFor(jsx, 'long-pattern'), /pattern=/);
  assert.doesNotMatch(inputFor(jsx, 'empty-pattern'), /pattern=/);
});

test('JSX export leaves other controls unchanged and keeps attributes typed', () => {
  const jsx = FF.Export.buildReactJsx(stateWith([
    {id:'choice',type:'radio',props:{label:'Choice',required:true,options:['One','Two']}},
    {id:'agree',type:'checkbox',props:{label:'Agree',required:true,validation:{minLength:5}}},
    {id:'select',type:'dropdown',props:{label:'Pick',options:['A','B'],validation:{min:1,max:2}}},
    {id:'when',type:'date',props:{label:'When',validation:{min:1}}}
  ]));
  assert.match(jsx, /<input type="radio"[^>]*required=\{true\}/);
  const agree = inputFor(jsx, 'agree');
  assert.match(agree, /required=\{true\}/);
  assert.doesNotMatch(agree, /minLength|min=|max=/);
  assert.doesNotMatch(jsx.match(/<select[^>]*>/)[0], /min=|max=/);
  assert.doesNotMatch(inputFor(jsx, 'when'), /min=|max=/);
});


test('JSX export renders accessible toggle switches with escaped content and boolean defaults', () => {
  const jsx = FF.Export.buildReactJsx(stateWith([
    {id:'required-toggle',type:'toggle',props:{label:'Accept <Terms> & "Conditions"',helperText:'Read <carefully> & agree',required:true,defaultValue:true}},
    {id:'optional-toggle',type:'toggle',props:{label:'Optional',required:false,defaultValue:false}}
  ]));
  const required = inputFor(jsx, 'required-toggle');
  assert.match(required, /type="checkbox"/);
  assert.match(required, /role="switch"/);
  assert.match(required, /name=\{"required-toggle"\}/);
  assert.match(required, /defaultChecked=\{true\}/);
  assert.match(required, /required=\{true\}/);
  assert.ok(jsx.includes('<label htmlFor='+FF.Safe.jsxString('required-toggle')+'>'+FF.Safe.jsxString('Accept <Terms> & "Conditions" *')+'</label>'));
  assert.ok(jsx.includes(FF.Safe.jsxString('Read <carefully> & agree')));
  const optional = inputFor(jsx, 'optional-toggle');
  assert.match(optional, /defaultChecked=\{false\}/);
  assert.doesNotMatch(optional, /required=/);
});

test('JSX export renders rating and slider fields with accessible labels, defaults and valid bounds', () => {
  const jsx = FF.Export.buildReactJsx(stateWith([
    {id:'rating',type:'rating',props:{label:'Score <overall>',helperText:'Choose one',required:true,defaultValue:'4'}},
    {id:'slider',type:'slider',props:{label:'Satisfaction',helperText:'Range',required:true,defaultValue:0,validation:{min:0,max:10}}},
    {id:'bad-bounds',type:'slider',props:{label:'Unbounded',validation:{min:'bad',max:Infinity}}}
  ]));
  const rating = jsx.slice(jsx.indexOf('<fieldset className="field-wrap rating-field"'), jsx.indexOf('</fieldset>', jsx.indexOf('<fieldset className="field-wrap rating-field"')) + 11);
  assert.match(rating, /<legend>\{"Score <overall> \*"\}<\/legend>/);
  for (const value of ['1','2','3','4','5']) assert.ok(rating.includes('value={"'+value+'"}'));
  assert.match(rating, /value=\{"4"\} defaultChecked=\{true\}/);
  assert.match(rating, /required=\{true\}/);
  assert.ok(rating.includes('{"Choose one"}'));

  const slider = inputFor(jsx, 'slider');
  assert.match(slider, /type="range"/);
  assert.match(slider, /min=\{0\}/);
  assert.match(slider, /max=\{10\}/);
  assert.match(slider, /defaultValue=\{0\}/);
  assert.match(slider, /required=\{true\}/);
  const invalid = inputFor(jsx, 'bad-bounds');
  assert.doesNotMatch(invalid, /min=|max=/);
});

test('JSX export renders multi-select and checkbox groups with Unicode options and required semantics', () => {
  const jsx = FF.Export.buildReactJsx(stateWith([
    {id:'topics',type:'multi-select',props:{label:'Topics',helperText:'Select several',required:true,options:['Café','東京','<Other>'],defaultValue:['Café','東京']}},
    {id:'empty-multi',type:'multi-select',props:{label:'No choices',options:[]}},
    {id:'channels',type:'checkbox-group',props:{label:'Channels',helperText:'Choose any',required:true,options:['Email','SMS & <Push>'],defaultValue:['SMS & <Push>']}},
    {id:'optional-group',type:'checkbox-group',props:{label:'Optional group',required:false,options:['A','B']}},
    {id:'empty-group',type:'checkbox-group',props:{label:'Empty group',required:true,options:[]}}
  ]));
  const multi = jsx.slice(jsx.indexOf('<select id={"topics"}'), jsx.indexOf('</select>', jsx.indexOf('<select id={"topics"}')) + 9);
  assert.match(multi, /multiple=\{true\}/);
  assert.match(multi, /defaultValue=\{\["Café","東京"\]\}/);
  assert.ok(multi.includes('{"東京"}'));
  assert.ok(multi.includes('{"<Other>"}'));
  assert.match(multi, /required=\{true\}/);
  assert.match(jsx, /data-required-group="true" aria-required=\{true\}/);
  assert.ok(jsx.includes('value={"SMS & <Push>"} defaultChecked={true}'));
  assert.match(jsx, /data-required-group="false" aria-required=\{false\}/);
  assert.match(jsx, /<fieldset className="field-wrap" data-required-group="true"[^>]*>\n        <legend>\{"Empty group \*"\}<\/legend>\n\n/);
  assert.match(jsx, /querySelectorAll\('\[data-required-group="true"\]'\)/);
  assert.match(jsx, /setCustomValidity/);
  assert.match(jsx, /const nativeValid = e\.currentTarget\.reportValidity\(\);/);
  assert.match(jsx, /if \(!groupsValid \|\| !nativeValid\) return;/);
});

test('JSX export preserves defaults across supported native control families without controlled values', () => {
  const jsx = FF.Export.buildReactJsx(stateWith([
    {id:'text',type:'text',props:{label:'Text',defaultValue:'<Hello> "world" & more'}},
    {id:'number',type:'number',props:{label:'Number',defaultValue:0}},
    {id:'empty-number',type:'number',props:{label:'Empty number',defaultValue:''}},
    {id:'date',type:'date',props:{label:'Date',defaultValue:'2026-12-28'}},
    {id:'textarea',type:'textarea',props:{label:'Notes',defaultValue:'line one\nline "two" & <three>'}},
    {id:'dropdown',type:'dropdown',props:{label:'Choice',defaultValue:'A & B',options:['A & B','Other']}},
    {id:'checkbox-on',type:'checkbox',props:{label:'Checked',defaultValue:true}},
    {id:'checkbox-off',type:'checkbox',props:{label:'Unchecked',defaultValue:false}},
    {id:'radio',type:'radio',props:{label:'Radio',defaultValue:'Two',options:['One','Two']}},
    {id:'no-default',type:'text',props:{label:'Unset'}}
  ]));
  assert.ok(inputFor(jsx, 'text').includes('defaultValue='+FF.Safe.jsxString('<Hello> "world" & more')));
  assert.match(inputFor(jsx, 'number'), /defaultValue=\{0\}/);
  assert.match(inputFor(jsx, 'empty-number'), /defaultValue=\{""\}/);
  assert.match(inputFor(jsx, 'date'), /type="date"[^>]*defaultValue=\{"2026-12-28"\}/);
  const textarea = jsx.match(/<textarea[^>]*id=\{"textarea"\}[^>]*>/);
  assert.ok(textarea);
  assert.ok(jsx.includes('<select id='+FF.Safe.jsxString('dropdown')+' name='+FF.Safe.jsxString('dropdown')+' defaultValue='+FF.Safe.jsxString('A & B')));
  assert.ok(textarea[0].includes('defaultValue='+FF.Safe.jsxString('line one\nline "two" & <three>')));
  assert.match(inputFor(jsx, 'checkbox-on'), /defaultChecked=\{true\}/);
  assert.match(inputFor(jsx, 'checkbox-off'), /defaultChecked=\{false\}/);
  assert.match(jsx, /name=\{"radio"\} value=\{"Two"\} defaultChecked=\{true\}/);
  assert.doesNotMatch(inputFor(jsx, 'no-default'), /defaultValue=|value=/);
  assert.doesNotMatch(inputFor(jsx, 'text'), / value=/);
  assert.doesNotMatch(jsx, /noValidate/);
});
