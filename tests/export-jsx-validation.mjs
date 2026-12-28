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
