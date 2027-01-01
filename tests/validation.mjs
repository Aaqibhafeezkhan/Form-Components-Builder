import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHarness,sourceRoot} from './support/harness.mjs';
const {FF}=createHarness();
const data=()=>({formConfig:{title:'Form',description:'',submitLabel:'Send',successMessage:'Thanks',pages:[],customCss:''},elements:[{id:'field-1',type:'text',props:{label:'Name',placeholder:'',helperText:'',options:[],validation:{pattern:'^[A-Z]+$'}},conditionalLogic:{enabled:true,rules:[{field:'field-2',operator:'equals',value:'yes'}]}}]});
test('dangerous own keys are rejected recursively',()=>{
 const value=data(); Object.defineProperty(value.elements[0].props,'__proto__',{value:{polluted:true},enumerable:true});
 assert.equal(FF.Validation.validateImport(value).valid,false);
});
test('strict limits reject large text while non-strict mode stays compatible',()=>{
 const value=data(); value.elements[0].props.label='x'.repeat(501);
 assert.equal(FF.Validation.validateImport(value).valid,true);
 assert.equal(FF.Validation.validateImport(value,{strict:true}).valid,false);
});
test('pattern validation and tester limits are enforced',()=>{
 const field={type:'text',props:{label:'Name',validation:{pattern:'^[A-Z]+$'}}};
 assert.equal(FF.Validation.validateField(field,'HELLO').valid,true);
 assert.equal(FF.Validation.validateField(field,'Hello').valid,false);
 assert.match(FF.Validation.testRegex('x'.repeat(201),'x').error,/200/);
 assert.match(FF.Validation.testRegex('x','x'.repeat(2001)).error,/2,000/);
});
test('custom CSS policy allows basic rules and rejects risky constructs',()=>{
 assert.equal(FF.Safe.checkCustomCss('body { color: red; }').ok,true);
 for(const css of ['@import "x";','a { background: url(x); }','a { width: expression(x); }','a { content: "x\\y"; }','x'.repeat(20001)]) assert.equal(FF.Safe.checkCustomCss(css).ok,false);
});
test('sample form passes strict import and all exporters',()=>{
 const sample=JSON.parse(fs.readFileSync(sourceRoot()+'/sample-contact-form.json','utf8'));
 const check=FF.Validation.validateImport(sample,{strict:true});
 assert.equal(check.valid,true,JSON.stringify(check.errors));
 const state={formConfig:sample.formConfig,elements:sample.elements,activeTheme:sample.activeTheme};
 assert.doesNotThrow(()=>FF.Export.buildFormJson(state));
 assert.doesNotThrow(()=>FF.Export.buildHtml(state));
 assert.doesNotThrow(()=>FF.Export.buildReactJsx(state));
 assert.doesNotThrow(()=>FF.Export.buildJsonSchema(state));
});

test('required checkbox and toggle fields must be enabled',()=>{
 for(const type of ['checkbox','toggle']){
  const field={type,props:{label:type,required:true,validation:{}}};
  assert.equal(FF.Validation.validateField(field,false).valid,false);
  assert.equal(FF.Validation.validateField(field,true).valid,true);
  field.props.required=false;
  assert.equal(FF.Validation.validateField(field,false).valid,true);
 }
});
test('required text rejects whitespace and email and URL formats are validated',()=>{
 const requiredText={type:'text',props:{label:'Name',required:true,validation:{}}};
 assert.equal(FF.Validation.validateField(requiredText,'   ').valid,false);
 assert.equal(FF.Validation.validateField({type:'email',props:{label:'Email',validation:{}}},'invalid-email').valid,false);
 assert.equal(FF.Validation.validateField({type:'email',props:{label:'Email',validation:{}}},'person@example.com').valid,true);
 assert.equal(FF.Validation.validateField({type:'url',props:{label:'Website',validation:{}}},'not a url').valid,false);
 assert.equal(FF.Validation.validateField({type:'url',props:{label:'Website',validation:{}}},'https://example.com').valid,true);
});

test('pattern validation requires the whole value to match like HTML pattern',()=>{
 const field={type:'text',props:{label:'ZIP',validation:{pattern:'[0-9]{5}'}}};
 assert.equal(FF.Validation.validateField(field,'12345').valid,true);
 for(const value of [' 12345','12345 ','123456','x12345','12345x','abc']) assert.equal(FF.Validation.validateField(field,value).valid,false,value);
 assert.equal(FF.Validation.testRegex('[0-9]{5}','12345').valid,true);
 assert.equal(FF.Validation.testRegex('[0-9]{5}',' 12345 ').valid,false);
});
test('anchored and alternation patterns keep full-value semantics',()=>{
 const anchored={type:'text',props:{label:'Code',validation:{pattern:'^[A-Z]+$'}}};
 assert.equal(FF.Validation.validateField(anchored,'HELLO').valid,true);
 assert.equal(FF.Validation.validateField(anchored,'Hello').valid,false);
 assert.equal(FF.Validation.validateField(anchored,'HELLO!').valid,false);
 const alternatives={type:'text',props:{label:'Choice',validation:{pattern:'[0-9]{5}|[A-Z]{2}'}}};
 for(const value of ['12345','AB']) assert.equal(FF.Validation.validateField(alternatives,value).valid,true,value);
 for(const value of ['xAB','12345x','ABC']) assert.equal(FF.Validation.validateField(alternatives,value).valid,false,value);
 const anchoredAlternatives={type:'text',props:{label:'Word',validation:{pattern:'^foo|bar$'}}};
 for(const value of ['foo','bar']) assert.equal(FF.Validation.validateField(anchoredAlternatives,value).valid,true,value);
 for(const value of ['foobar','xfoo','barx']) assert.equal(FF.Validation.validateField(anchoredAlternatives,value).valid,false,value);
});
test('unsafe patterns are rejected by validation, the regex tester, and strict import',()=>{
 const patterns=['(a+)+$','^(a*)*b$','(\\w+\\s?)*','(a+){20}','(a|a)+','(a|ab)+','(\\w|\\d)+','(a|)+','((a|b)+)+','('.repeat(0)+'x'.repeat(201)];
 for(const pattern of patterns){
  const safety=FF.Validation.checkPatternSafety(pattern);
  assert.equal(safety.safe,false,pattern);
  assert.ok(safety.reason.length>0,pattern);
  const field={type:'text',props:{label:'Bad',validation:{pattern}}};
  const result=FF.Validation.validateField(field,'aaaa');
  assert.equal(result.valid,false,pattern);
  assert.match(result.message,/unsafe|200 characters/i,pattern);
  const tester=FF.Validation.testRegex(pattern,'aaaa');
  assert.equal(tester.valid,false,pattern);
  assert.ok(tester.error,pattern);
  const value=data(); value.elements[0].props.validation.pattern=pattern; delete value.elements[0].conditionalLogic;
  const check=FF.Validation.validateImport(value,{strict:true});
  assert.equal(check.valid,false,pattern);
  assert.ok(check.errors.some(error=>/unsafe|500|200/.test(error)),JSON.stringify(check.errors));
 }
 assert.match(FF.Validation.testRegex('(a+)+$','aaaa').error,/Unsafe pattern/);
 assert.match(FF.Validation.validateField({type:'text',props:{label:'Bad',validation:{pattern:'(a+)+$'}}},'aaaa').message,/Nested quantifiers/);
});
test('ordinary patterns stay accepted by the safety check',()=>{
 const patterns=['^[A-Za-z]+$','^\\d{3}-\\d{4}$','^(cat|dog)$','^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$','https?://[^\\s]+','^(?:foo|bar)+$','^(\\+1[- ]?)?\\(?\\d{3}\\)?[- ]?\\d{3}[- ]?\\d{4}$','^v\\d+(\\.\\d+){1,2}$','^\\(\\d{1,3}\\.\\){3}\\d{1,3}$'];
 for(const pattern of patterns){
  assert.equal(FF.Validation.checkPatternSafety(pattern).safe,true,pattern);
  const field={type:'text',props:{label:'Good',validation:{pattern}}};
  assert.doesNotMatch(FF.Validation.validateField(field,'abc').message,/unsafe/i,pattern);
  assert.equal(FF.Validation.testRegex(pattern,'abc').error,null,pattern);
  const value=data(); value.elements[0].props.validation.pattern=pattern; delete value.elements[0].conditionalLogic;
  const check=FF.Validation.validateImport(value,{strict:true});
  assert.equal(check.valid,true,JSON.stringify(check.errors));
 }
});
test('invalid patterns keep their validation error',()=>{
 const field={type:'text',props:{label:'Broken',validation:{pattern:'['}}};
 const result=FF.Validation.validateField(field,'abc');
 assert.equal(result.valid,false);
 assert.match(result.message,/invalid validation pattern/i);
 assert.equal(FF.Validation.anchorPattern('^[A-Z]+$'),'^[A-Z]+$');
 assert.equal(FF.Validation.anchorPattern('[0-9]{5}'),'^(?:[0-9]{5})$');
});

test('multi-select and checkbox-group enforce min and max selection counts',()=>{
 for(const type of ['multi-select','checkbox-group']){
  const field={type,props:{label:'Choices',options:['A','B','C','D'],validation:{min:2,max:3}}};
  assert.equal(FF.Validation.validateField(field,[]).valid,false);
  assert.equal(FF.Validation.validateField(field,['A']).valid,false);
  assert.equal(FF.Validation.validateField(field,['A','B']).valid,true);
  assert.equal(FF.Validation.validateField(field,['A','B','C']).valid,true);
  assert.equal(FF.Validation.validateField(field,['A','B','C','D']).valid,false);
  const inverted={type,props:{label:'Choices',options:['A','B'],validation:{min:3,max:1}}};
  assert.equal(FF.Validation.validateField(inverted,['A','B']).valid,false);
  assert.match(FF.Validation.validateField(inverted,['A','B']).message,/cannot exceed/);
 }
});
