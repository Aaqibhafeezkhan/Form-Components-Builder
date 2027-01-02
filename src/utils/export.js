window.FF = window.FF || {};

FF.Export = (() => {
  const escape=FF.Safe.escapeHtml;
  const validNumber=value=>value!==undefined&&value!==null&&value!==''&&Number.isFinite(Number(value));
  const numberAttr=(name,value)=>validNumber(value)?' '+name+'="'+escape(Number(value))+'"':'';
  const validPattern=value=>{
    const pattern=String(value==null?'':value);
    if(!pattern||pattern.length>200) return '';
    if(!FF.Validation.checkPatternSafety(pattern).safe) return '';
    try { new RegExp(pattern); return FF.Validation.anchorPattern(pattern); } catch(error) { return ''; }
  };
  const widthValue=value=>[25,50,75,100].includes(Number(value))?Number(value):100;
  const CONDITIONAL_OPS=new Set(['equals','not_equals','contains','is_empty','is_not_empty']);
  const CONDITIONAL_ACTIONS=new Set(['show','hide','require','disable']);
  const safeJson=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
  function getConditionalConfig(el) {
    if(!el||!FF.Safe.isSafeId(el.id)) return null;
    const logic=el.conditionalLogic;
    if(!logic||!logic.enabled||!Array.isArray(logic.rules)||!logic.rules.length||logic.rules.length>20) return null;
    const rules=[];
    logic.rules.forEach(rule=>{
      if(!rule||!FF.Safe.isSafeId(rule.field)||!CONDITIONAL_OPS.has(rule.operator)) return;
      const value=typeof rule.value==='string'||typeof rule.value==='number'||typeof rule.value==='boolean'?String(rule.value):'';
      rules.push({field:String(rule.field),operator:String(rule.operator),value:value});
    });
    if(!rules.length) return null;
    const rawAction=logic.action||(logic.rules[0]&&logic.rules[0].action)||'show';
    if(!CONDITIONAL_ACTIONS.has(rawAction)) return null;
    return {id:String(el.id),action:rawAction,operator:logic.logicOperator==='OR'?'OR':'AND',baseRequired:!!(el.props&&el.props.required),rules:rules};
  }
  const CONDITIONAL_RUNTIME = `<script>
    const form = document.getElementById("main-form");
    const logicNode = document.getElementById("ff-conditional-logic");
    const conditionalConfigs = logicNode ? JSON.parse(logicNode.textContent || "[]") : [];
    const conditionalFields = conditionalConfigs.map(config => ({
      config: config,
      wrap: form.querySelector('[data-ff-field="' + config.id + '"]')
    })).filter(entry => entry.wrap);
    const conditionalBases = conditionalFields.map(entry => {
      const wrap = entry.wrap;
      const controls = wrap.matches("input,select,textarea,button,canvas") ? [wrap] : Array.from(wrap.querySelectorAll("input,select,textarea,button,canvas"));
      return { wrap: wrap, controls: controls };
    });
    const fieldEmpty = value => value === undefined || value === null || value === "" || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0);
    const readFieldValue = field => {
      const controls = form.querySelectorAll('[name="' + field + '"]');
      if (!controls.length) return undefined;
      const first = controls[0];
      if (first.type === "radio") {
        const checked = form.querySelector('[name="' + field + '"]:checked');
        return checked ? checked.value : "";
      }
      if (first.type === "checkbox") {
        if (controls.length > 1 || first.closest("[data-required-group]")) return Array.from(form.querySelectorAll('[name="' + field + '"]:checked')).map(input => input.value);
        return first.checked;
      }
      if (first.tagName === "SELECT" && first.multiple) return Array.from(first.selectedOptions || []).map(option => option.value);
      return first.value;
    };
    const evaluateRule = (rule, values) => {
      if (!rule || !rule.operator) return false;
      const current = values[rule.field];
      if (rule.operator === "is_empty") return fieldEmpty(current);
      if (rule.operator === "is_not_empty") return !fieldEmpty(current);
      if (rule.operator === "contains" && Array.isArray(current)) return current.map(String).includes(String(rule.value));
      if (rule.operator === "contains") return String(current == null ? "" : current).includes(String(rule.value));
      if (rule.operator === "equals") return String(current) === String(rule.value);
      if (rule.operator === "not_equals") return String(current) !== String(rule.value);
      return false;
    };
    const applyConditionalLogic = () => {
      const values = {};
      conditionalFields.forEach(entry => entry.config.rules.forEach(rule => {
        if (!Object.prototype.hasOwnProperty.call(values, rule.field)) values[rule.field] = readFieldValue(rule.field);
      }));
      const states = conditionalFields.map(entry => {
        const config = entry.config;
        const matches = config.operator === "OR"
          ? config.rules.some(rule => evaluateRule(rule, values))
          : config.rules.every(rule => evaluateRule(rule, values));
        let visible = true;
        let required = Boolean(config.baseRequired);
        let disabled = false;
        if (config.action === "show") visible = matches;
        if (config.action === "hide") visible = !matches;
        if (config.action === "require") required = matches || Boolean(config.baseRequired);
        if (config.action === "disable") disabled = matches;
        return { visible: visible, required: required, disabled: disabled };
      });
      conditionalFields.forEach((entry, index) => {
        const state = states[index];
        const wrap = entry.wrap;
        const base = conditionalBases[index];
        const requiredActive = state.required && state.visible && !state.disabled;
        wrap.hidden = !state.visible;
        wrap.style.display = state.visible ? "" : "none";
        wrap.setAttribute("aria-hidden", state.visible ? "false" : "true");
        base.controls.forEach((control, controlIndex) => {
          if ("disabled" in control) control.disabled = !state.visible || state.disabled;
          if (!control.matches("input,select,textarea")) return;
          if (control.type === "hidden") return;
          control.required = controlIndex === 0 && requiredActive;
        });
        const requiredGroup = wrap.querySelector("[data-required-group]");
        if (requiredGroup) {
          requiredGroup.dataset.ffRequired = requiredActive ? "true" : "false";
          base.controls.forEach(control => { control.required = false; });
        }
      });
    };
    const validateRequiredGroups = () => {
      form.querySelectorAll("[data-required-group]").forEach(group => {
        const checkboxes = Array.from(group.querySelectorAll("input[type=checkbox]"));
        if (!checkboxes[0]) return;
        const wrap = group.closest("[data-ff-field]");
        const required = group.dataset.ffRequired === "true" || (group.dataset.ffRequired === undefined && group.dataset.requiredGroup === "true");
        const hiddenOrDisabled = (wrap && (wrap.hidden || wrap.style.display === "none")) || checkboxes.every(input => input.disabled);
        if (hiddenOrDisabled) {
          checkboxes[0].setCustomValidity("");
          return;
        }
        const count = checkboxes.filter(input => input.checked).length;
        const minAttr = group.dataset.minSelections;
        const maxAttr = group.dataset.maxSelections;
        const min = minAttr !== undefined && minAttr !== "" ? Number(minAttr) : undefined;
        const max = maxAttr !== undefined && maxAttr !== "" ? Number(maxAttr) : undefined;
        if (min !== undefined && max !== undefined && min > max) {
          checkboxes[0].setCustomValidity("Minimum selections cannot exceed maximum selections.");
        } else if (required && count === 0) {
          checkboxes[0].setCustomValidity("Select at least one option.");
        } else if (min !== undefined && (count > 0 || min > 0) && count < min) {
          checkboxes[0].setCustomValidity("Select at least " + min + " option" + (min === 1 ? "" : "s") + ".");
        } else if (max !== undefined && count > max) {
          checkboxes[0].setCustomValidity("Select at most " + max + " option" + (max === 1 ? "" : "s") + ".");
        } else {
          checkboxes[0].setCustomValidity("");
        }
      });
      form.querySelectorAll("select[multiple][data-min-selections], select[multiple][data-max-selections]").forEach(select => {
        const wrap = select.closest("[data-ff-field]");
        const hiddenOrDisabled = (wrap && (wrap.hidden || wrap.style.display === "none")) || select.disabled;
        if (hiddenOrDisabled) {
          select.setCustomValidity("");
          return;
        }
        const count = Array.from(select.selectedOptions || []).length;
        const minAttr = select.dataset.minSelections;
        const maxAttr = select.dataset.maxSelections;
        const min = minAttr !== undefined && minAttr !== "" ? Number(minAttr) : undefined;
        const max = maxAttr !== undefined && maxAttr !== "" ? Number(maxAttr) : undefined;
        if (min !== undefined && max !== undefined && min > max) {
          select.setCustomValidity("Minimum selections cannot exceed maximum selections.");
        } else if (min !== undefined && count < min) {
          select.setCustomValidity("Select at least " + min + " option" + (min === 1 ? "" : "s") + ".");
        } else if (max !== undefined && count > max) {
          select.setCustomValidity("Select at most " + max + " option" + (max === 1 ? "" : "s") + ".");
        } else {
          select.setCustomValidity("");
        }
      });
    };
    form.addEventListener("input", applyConditionalLogic);
    form.addEventListener("change", event => {
      applyConditionalLogic();
      if (event.target.closest("[data-required-group]") || event.target.matches("select[multiple]")) validateRequiredGroups();
    });
    applyConditionalLogic();
    validateRequiredGroups();
    form.addEventListener("submit", function(e) {
      applyConditionalLogic();
      validateRequiredGroups();
      if (!form.reportValidity()) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      document.getElementById("success-msg").style.display = "block";
    });
  </script>`;

  function buildJsonSchema(state) {
    const { formConfig, elements } = state;
    const props = {};
    const required = [];
    elements.forEach(el => {
      if (!el||!FF.Safe.isSafeId(el.id)||['divider','section-header','rich-text'].includes(el.type)) return;
      const p=el.props||{};
      const schema = { type: 'string', title: p.label||'' };
      if (p.helperText) schema.description = p.helperText;
      const numeric = el.type === 'number' || el.type === 'slider';
      const value = p.defaultValue;
      if (numeric) {
        schema.type = 'number';
        if ((typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && validNumber(value)) {
          schema.default = Number(value);
        }
      } else if (value !== undefined && value !== '') {
        schema.default = value;
      }
      if (el.type === 'checkbox' || el.type === 'toggle') schema.type = 'boolean';
      else if (el.type === 'multi-select' || el.type === 'checkbox-group') {
        schema.type = 'array';
        schema.items = { type: 'string', enum: Array.isArray(p.options)?p.options:[] };
        const choiceRules=p.validation||{};
        const minChoice=validNumber(choiceRules.min)?Number(choiceRules.min):undefined;
        const maxChoice=validNumber(choiceRules.max)?Number(choiceRules.max):undefined;
        if (minChoice!==undefined) schema.minItems=p.required?Math.max(1,minChoice):minChoice;
        else if (p.required) schema.minItems = 1;
        if (maxChoice!==undefined) schema.maxItems=maxChoice;
      } else if (el.type === 'rating') schema.enum = ['1', '2', '3', '4', '5'];
      else if (['dropdown','radio'].includes(el.type)) schema.enum = Array.isArray(p.options)?p.options:[];
      if (el.type==='email') schema.format='email';
      if (el.type==='url') schema.format='uri';
      if (el.type==='date') schema.format='date';
      if (el.type==='time') schema.format='time';
      const rules=p.validation||{};
      if(validNumber(rules.minLength)) schema.minLength=Number(rules.minLength);
      if(validNumber(rules.maxLength)) schema.maxLength=Number(rules.maxLength);
      const pattern=validPattern(rules.pattern);
      if(pattern) schema.pattern=pattern;
      if(el.type!=='multi-select'&&el.type!=='checkbox-group') {
        if(validNumber(rules.min)) schema.minimum=Number(rules.min);
        if(validNumber(rules.max)) schema.maximum=Number(rules.max);
      }
      props[el.id] = schema;
      if (p.required) required.push(el.id);
    });
    return JSON.stringify({
      $schema: 'http://json-schema.org/draft-07/schema#',
      title: formConfig.title,
      description: formConfig.description,
      type: 'object',
      properties: props,
      required,
    }, null, 2);
  }

  function renderPreviewFieldInner(el) {
    if(!el||!FF.Safe.isSafeId(el.id)) return '';
    const {type,props={},id}=el;
    const label=escape(props.label||'');
    const ph=escape(props.placeholder||'');
    const helperId=escape('ff-helper:'+id);
    const describedBy=props.helperText?' aria-describedby="'+helperId+'"':'';
    const helper=props.helperText?'<p id="'+helperId+'" style="font-size:12px;color:var(--color-text-secondary);margin-top:4px">'+escape(props.helperText)+'</p>':'';
    const width=widthValue(props.width);
    const req=props.required?' required':'';
    const reqMark=props.required?'<span style="color:#EF4444">*</span>':'';
    const validation=props.validation||{};
    const min=numberAttr('min',validation.min),max=numberAttr('max',validation.max);
    const pattern=validPattern(validation.pattern);
    const patternAttr=pattern?' pattern="'+escape(pattern)+'"':'';
    const minLength=validNumber(validation.minLength)?numberAttr('minlength',validation.minLength):'';
    const maxLength=validNumber(validation.maxLength)?numberAttr('maxlength',validation.maxLength):'';
    const rows=validNumber(props.rows)?Number(props.rows):4;
    const identity='id="'+escape(id)+'" name="'+escape(id)+'"';
    const common=identity+describedBy;
    const wrap=inner=>'<div style="margin-bottom:16px;width:'+width+'%"><label for="'+escape(id)+'" style="display:block;font-weight:500;margin-bottom:4px;font-size:14px">'+label+' '+reqMark+'</label>'+inner+helper+'</div>';
    const style=' style="width:100%;padding:8px 12px;border:1px solid var(--color-input-border);border-radius:6px;font-size:14px;box-sizing:border-box"';
    if(['text','email','tel','url'].includes(type)) return wrap('<input type="'+type+'" '+common+' placeholder="'+ph+'"'+req+minLength+maxLength+patternAttr+style+'>');
    if(type==='textarea') return wrap('<textarea '+common+' placeholder="'+ph+'" rows="'+rows+'"'+req+minLength+maxLength+patternAttr+style+'></textarea>');
    if(type==='number'||type==='slider') return wrap('<input type="'+(type==='slider'?'range':'number')+'" '+common+' placeholder="'+ph+'"'+min+max+req+patternAttr+style+'>');
    if(type==='dropdown'||type==='multi-select') {
      const options=(Array.isArray(props.options)?props.options:[]).map(o=>'<option value="'+escape(o)+'">'+escape(o)+'</option>').join('');
      const selConstraints=type==='multi-select'?numberAttr('data-min-selections',validation.min)+numberAttr('data-max-selections',validation.max):'';
      return wrap('<select '+common+(type==='multi-select'?' multiple':'')+selConstraints+req+style+'>'+(type==='dropdown'?'<option value="">-- Select --</option>':'')+options+'</select>');
    }
    if(type==='radio') {
      const radios=(Array.isArray(props.options)?props.options:[]).map((o,i)=>'<label style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><input type="radio" name="'+escape(id)+'" value="'+escape(o)+'"'+describedBy+(i===0&&props.required?req:'')+'> '+escape(o)+'</label>').join('');
      return wrap(radios);
    }
    if(type==='checkbox') return '<div style="margin-bottom:16px;display:flex;align-items:center;gap:8px"><input type="checkbox" '+common+req+'><label for="'+escape(id)+'" style="font-size:14px">'+label+'</label></div>'+helper;
    if(type==='checkbox-group') {
      const checks=(Array.isArray(props.options)?props.options:[]).map(o=>'<label style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><input type="checkbox" name="'+escape(id)+'" value="'+escape(o)+'"'+describedBy+'> '+escape(o)+'</label>').join('');
      const groupConstraints=numberAttr('data-min-selections',validation.min)+numberAttr('data-max-selections',validation.max);
      return wrap('<div data-required-group="'+(props.required?'true':'false')+'"'+groupConstraints+'>'+checks+'</div>');
    }
    if(type==='date'||type==='time'||type==='file') return wrap('<input type="'+type+'" '+common+req+' style="font-size:14px">');
    if(type==='toggle') return '<div style="margin-bottom:16px;display:flex;align-items:center;gap:12px"><input type="checkbox" '+common+' role="switch"'+req+'><label for="'+escape(id)+'" style="font-size:14px;font-weight:500">'+label+'</label></div>'+helper;
    if(type==='rating') return wrap('<div style="display:flex;gap:8px">'+[1,2,3,4,5].map(n=>'<label style="cursor:pointer;font-size:24px"><input type="radio" name="'+escape(id)+'" value="'+n+'"'+describedBy+' style="position:absolute;opacity:0"> &#9733;</label>').join('')+'</div>');
    if(type==='divider') return '<hr style="margin:16px 0;border:none;border-top:1px solid var(--color-divider)">';
    if(type==='section-header') return '<h3 style="font-size:18px;font-weight:600;margin:24px 0 8px">'+label+'</h3>';
    if(type==='rich-text') return '<div style="font-size:14px;color:var(--color-text-body);margin-bottom:16px">'+label+'</div>';
    if(type==='hidden') return '<input type="hidden" '+identity+' value="'+escape(props.defaultValue==null?'':props.defaultValue)+'">';
    if(type==='signature') return wrap('<canvas '+common+' width="400" height="120" style="border:1px solid var(--color-input-border);border-radius:6px;cursor:crosshair;display:block"></canvas>');
    return '';
  }

  function renderPreviewField(el) {
    const content=renderPreviewFieldInner(el);
    if(!content) return '';
    if(!getConditionalConfig(el)) return content;
    return '<div data-ff-field="'+escape(el.id)+'">'+content+'</div>';
  }

  const THEME_TOKENS={
    default:{'--color-primary':'#4F46E5','--color-primary-hover':'#4338CA','--color-on-primary':'#fff','--color-surface':'#fff','--color-background':'#F3F4F6','--color-text-primary':'#111827','--color-text-secondary':'#6B7280','--color-text-body':'#374151','--color-divider':'#E5E7EB','--color-input-bg':'#fff','--color-input-text':'inherit','--color-input-border':'#D1D5DB','--form-border':'none','--form-shadow':'0 4px 24px rgba(0,0,0,.08)','--btn-radius':'8px'},
    dark:{'--color-primary':'#818CF8','--color-primary-hover':'#A5B4FC','--color-on-primary':'#111827','--color-surface':'#1F2937','--color-background':'#111827','--color-text-primary':'#F9FAFB','--color-text-secondary':'#9CA3AF','--color-text-body':'#D1D5DB','--color-divider':'#374151','--color-input-bg':'#111827','--color-input-text':'#F9FAFB','--color-input-border':'#374151','--form-border':'none','--form-shadow':'0 4px 24px rgba(0,0,0,.08)','--btn-radius':'8px'},
    minimal:{'--color-primary':'#111827','--color-primary-hover':'#374151','--color-on-primary':'#fff','--color-surface':'#fff','--color-background':'#F5F5F5','--color-text-primary':'#111827','--color-text-secondary':'#4B5563','--color-text-body':'#374151','--color-divider':'#D1D5DB','--color-input-bg':'#fff','--color-input-text':'inherit','--color-input-border':'#D1D5DB','--form-border':'1px solid #D1D5DB','--form-shadow':'none','--btn-radius':'2px'},
    corporate:{'--color-primary':'#0EA5E9','--color-primary-hover':'#0284C7','--color-on-primary':'#fff','--color-surface':'#fff','--color-background':'#F1F5F9','--color-text-primary':'#0F172A','--color-text-secondary':'#475569','--color-text-body':'#334155','--color-divider':'#CBD5E1','--color-input-bg':'#fff','--color-input-text':'inherit','--color-input-border':'#CBD5E1','--form-border':'none','--form-shadow':'0 4px 24px rgba(0,0,0,.08)','--btn-radius':'8px'}
  };
  const themeCss=theme=>{
    const tokens=THEME_TOKENS[Object.prototype.hasOwnProperty.call(THEME_TOKENS,theme)?theme:'default'];
    return '    :root {\n'+Object.keys(tokens).map(k=>'      '+k+': '+tokens[k]+';').join('\n')+'\n    }';
  };
  function buildHtml(state) {
    const {formConfig,elements}=state;
    const cfg=formConfig||{};
    const fields=(Array.isArray(elements)?elements:[]).map(renderPreviewField).filter(Boolean).join('\n');
    const conditionalConfigs=(Array.isArray(elements)?elements:[]).map(getConditionalConfig).filter(Boolean);
    const conditionalScript=conditionalConfigs.length?'<script type="application/json" id="ff-conditional-logic">'+safeJson(conditionalConfigs)+'</script>\n  ':'';
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>'+escape(cfg.title||'')+'</title>\n  <style>\n'+themeCss(state.activeTheme)+'\n    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }\n    body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--color-background); color: var(--color-text-primary); padding: 40px 20px; }\n    .form-wrap { max-width: 680px; margin: 0 auto; background: var(--color-surface); border: var(--form-border); border-radius: 12px; box-shadow: var(--form-shadow); padding: 40px; }\n    h1 { font-size: 24px; font-weight: 700; margin-bottom: 8px; }\n    .form-desc { color: var(--color-text-secondary); font-size: 14px; margin-bottom: 32px; }\n    .form-fields { display: flex; flex-wrap: wrap; gap: 0; }\n    .btn-submit { background: var(--color-primary); color: var(--color-on-primary); border: none; padding: 12px 32px; border-radius: var(--btn-radius); font-size: 16px; font-weight: 600; cursor: pointer; margin-top: 24px; }\n    .btn-submit:hover { background: var(--color-primary-hover); }\n    input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]), select, textarea { background: var(--color-input-bg); color: var(--color-input-text); }\n    .success-msg { display:none; background:#D1FAE5; border:1px solid #6EE7B7; border-radius:8px; padding:16px; color:#065F46; font-weight:500; margin-top:16px; }\n  </style>\n</head>\n<body>\n  <div class="form-wrap">\n    <h1>'+escape(cfg.title||'')+'</h1>\n    '+(cfg.description?'<p class="form-desc">'+escape(cfg.description)+'</p>':'')+'\n    <form id="main-form">\n      <div class="form-fields">\n        '+fields+'\n      </div>\n      <button type="submit" class="btn-submit">'+escape(cfg.submitLabel||'Submit')+'</button>\n      <div class="success-msg" id="success-msg">'+escape(cfg.successMessage||'Thank you!')+'</div>\n    </form>\n  </div>\n  '+conditionalScript+CONDITIONAL_RUNTIME+'\n</body>\n</html>';
  }

  function buildReactJsx(state) {
    const {formConfig,elements}=state;
    const cfg=formConfig||{};
    const q=FF.Safe.jsxString;
    const jsxArray=value=>'{'+JSON.stringify(value).replace(/\//g,'\\u002f')+'}';
    const fieldJsx=(Array.isArray(elements)?elements:[]).map(el=>{
      if(!el||!FF.Safe.isSafeId(el.id)) return '';
      const p=el.props||{},id=el.id,label=p.label||'',ph=p.placeholder||'',helper=p.helperText||'';
      const req=p.required?' required={true}':'';
      const labelLine='<label htmlFor='+q(id)+'>'+q(String(label)+(p.required?' *':''))+'</label>';
      const helperId='ff-helper-'+id;
      const helperLine=helper?'<p id='+q(helperId)+' className="helper">'+q(helper)+'</p>':'';
      const describedBy=helper?' aria-describedby='+q(helperId):'';
      const validation=p.validation&&typeof p.validation==='object'?p.validation:{};
      const minAttr=validNumber(validation.min)?' min={'+Number(validation.min)+'}':'';
      const maxAttr=validNumber(validation.max)?' max={'+Number(validation.max)+'}':'';
      const minLengthAttr=validNumber(validation.minLength)?' minLength={'+Number(validation.minLength)+'}':'';
      const maxLengthAttr=validNumber(validation.maxLength)?' maxLength={'+Number(validation.maxLength)+'}':'';
      const patternValue=validPattern(validation.pattern);
      const patternAttr=patternValue?' pattern='+q(patternValue):'';
      const hasDefault=p.defaultValue!==undefined&&p.defaultValue!==null;
      const defaultValueAttr=hasDefault?' defaultValue='+q(p.defaultValue):'';
      const numericDefaultIsValid=hasDefault&&(p.defaultValue===''||
        (typeof p.defaultValue==='number'&&Number.isFinite(p.defaultValue))||
        (typeof p.defaultValue==='string'&&p.defaultValue.trim()!==''&&Number.isFinite(Number(p.defaultValue))));
      const numericDefaultAttr=numericDefaultIsValid
        ?(typeof p.defaultValue==='number'?' defaultValue={'+String(p.defaultValue)+'}':' defaultValue='+q(p.defaultValue))
        :'';
      const checkedDefaultAttr=typeof p.defaultValue==='boolean'?' defaultChecked={'+String(p.defaultValue)+'}':'';
      if(['text','email','tel','url'].includes(el.type)) return '      <div className="field-wrap">\n        '+labelLine+'\n        <input type="'+el.type+'" id='+q(id)+' name='+q(id)+' placeholder='+q(ph)+defaultValueAttr+req+minLengthAttr+maxLengthAttr+patternAttr+' />\n        '+helperLine+'\n      </div>';
      if(el.type==='number') return '      <div className="field-wrap">\n        '+labelLine+'\n        <input type="number" id='+q(id)+' name='+q(id)+' placeholder='+q(ph)+numericDefaultAttr+req+minAttr+maxAttr+' />\n        '+helperLine+'\n      </div>';
      if(el.type==='slider') return '      <div className="field-wrap">\n        '+labelLine+'\n        <input type="range" id='+q(id)+' name='+q(id)+numericDefaultAttr+minAttr+maxAttr+req+describedBy+' />\n        '+helperLine+'\n      </div>';
      if(el.type==='textarea') return '      <div className="field-wrap">\n        '+labelLine+'\n        <textarea id='+q(id)+' name='+q(id)+' placeholder='+q(ph)+defaultValueAttr+' rows={4}'+req+minLengthAttr+maxLengthAttr+' />\n        '+helperLine+'\n      </div>';
      if(el.type==='dropdown') {
        const opts=(Array.isArray(p.options)?p.options:[]).map(o=>'          <option value='+q(o)+'>{'+JSON.stringify(String(o)).replace(/\//g,'\\u002f')+'}</option>').join('\n');
        return '      <div className="field-wrap">\n        '+labelLine+'\n        <select id='+q(id)+' name='+q(id)+defaultValueAttr+req+'>\n          <option value="">-- Select --</option>\n'+opts+'\n        </select>\n        '+helperLine+'\n      </div>';
      }
      if(el.type==='multi-select') {
        const options=Array.isArray(p.options)?p.options:[];
        const opts=options.map(o=>'          <option value='+q(o)+'>{'+JSON.stringify(String(o)).replace(/\//g,'\\u002f')+'}</option>').join('\n');
        const selected=Array.isArray(p.defaultValue)?' defaultValue='+jsxArray(p.defaultValue.map(String)):'';
        return '      <div className="field-wrap">\n        '+labelLine+'\n        <select id='+q(id)+' name='+q(id)+' multiple={true}'+selected+req+describedBy+'>\n'+opts+'\n        </select>\n        '+helperLine+'\n      </div>';
      }
      if(el.type==='checkbox') return '      <div className="field-wrap field-wrap--check">\n        <input type="checkbox" id='+q(id)+' name='+q(id)+checkedDefaultAttr+req+' />\n        <label htmlFor='+q(id)+'>'+q(label)+'</label>\n        '+helperLine+'\n      </div>';
      if(el.type==='toggle') return '      <div className="field-wrap field-wrap--check">\n        <input type="checkbox" role="switch" id='+q(id)+' name='+q(id)+checkedDefaultAttr+req+describedBy+' />\n        <label htmlFor='+q(id)+'>'+q(String(label)+(p.required?' *':''))+'</label>\n        '+helperLine+'\n      </div>';
      if(el.type==='checkbox-group') {
        const options=Array.isArray(p.options)?p.options:[];
        const selected=Array.isArray(p.defaultValue)?p.defaultValue.map(String):[];
        const checks=options.map((option,index)=>{
          const optionId=id+'-option-'+(index+1);
          const checked=selected.includes(String(option))?' defaultChecked={true}':'';
          return '          <div className="field-option"><input type="checkbox" id='+q(optionId)+' name='+q(id)+' value='+q(option)+checked+describedBy+' /><label htmlFor='+q(optionId)+'>'+q(option)+'</label></div>';
        }).join('\n');
        const required=p.required?'true':'false';
        return '      <fieldset className="field-wrap" data-required-group="'+required+'" aria-required={'+required+'}'+describedBy+'>\n        <legend>'+q(String(label)+(p.required?' *':''))+'</legend>\n'+checks+'\n        '+helperLine+'\n      </fieldset>';
      }
      if(el.type==='radio') {
        const radios=(Array.isArray(p.options)?p.options:[]).map((o,i)=>{
          const selected=hasDefault&&String(p.defaultValue)===String(o)?' defaultChecked={true}':'';
          return '          <label><input type="radio" name='+q(id)+' value='+q(o)+selected+(i===0&&p.required?' required={true}':'')+' /> {'+JSON.stringify(String(o)).replace(/\//g,'\\u002f')+'}</label>';
        }).join('\n');
        return '      <div className="field-wrap">\n        <fieldset><legend>'+q(String(label)+(p.required?' *':''))+'</legend>\n'+radios+'\n        </fieldset>\n        '+helperLine+'\n      </div>';
      }
      if(el.type==='rating') {
        const radios=[1,2,3,4,5].map((value,index)=>{
          const optionId=id+'-rating-'+value;
          const selected=hasDefault&&String(p.defaultValue)===String(value)?' defaultChecked={true}':'';
          return '          <label htmlFor='+q(optionId)+'><input type="radio" id='+q(optionId)+' name='+q(id)+' value='+q(String(value))+selected+(index===0&&p.required?' required={true}':'')+' /> '+value+'</label>';
        }).join('\n');
        return '      <fieldset className="field-wrap rating-field" aria-required={'+(p.required?'true':'false')+'}'+describedBy+'>\n        <legend>'+q(String(label)+(p.required?' *':''))+'</legend>\n'+radios+'\n        '+helperLine+'\n      </fieldset>';
      }
      if(el.type==='date') return '      <div className="field-wrap">\n        '+labelLine+'\n        <input type="date" id='+q(id)+' name='+q(id)+defaultValueAttr+req+describedBy+' />\n        '+helperLine+'\n      </div>';
      if(el.type==='time'||el.type==='file') return '      <div className="field-wrap">\n        '+labelLine+'\n        <input type="'+el.type+'" id='+q(id)+' name='+q(id)+req+describedBy+' />'+(helperLine?'\n        '+helperLine:'')+'\n      </div>';
      if(el.type==='divider') return '      <hr />';
      if(el.type==='section-header') return '      <h3>'+q(label)+'</h3>';
      if(el.type==='rich-text') return '      <p>'+q(label)+'</p>';
      return '';
    }).filter(Boolean).join('\n');
    let component=String(cfg.title||'').replace(/[^a-zA-Z0-9]/g,'');
    if(!component) component='GeneratedForm';
    if(/^\d/.test(component)) component='Form'+component;
    if(!component.endsWith('Form')) component+='Form';
    return 'import React, { useState } from "react";\n\nexport default function '+component+'() {\n  const [submitted, setSubmitted] = useState(false);\n\n  const handleSubmit = (e) => {\n    e.preventDefault();\n    const requiredGroups = Array.from(e.currentTarget.querySelectorAll(\'[data-required-group="true"]\'));\n    let groupsValid = true;\n    requiredGroups.forEach((group) => {\n      const checkboxes = Array.from(group.querySelectorAll(\'input[type="checkbox"]\'));\n      const valid = checkboxes.some((input) => input.checked);\n      if (checkboxes[0]) checkboxes[0].setCustomValidity(valid ? "" : "Select at least one option.");\n      if (!valid) groupsValid = false;\n    });\n    const nativeValid = e.currentTarget.reportValidity();\n    if (!groupsValid || !nativeValid) return;\n    setSubmitted(true);\n  };\n\n  if (submitted) {\n    return <div className="success">'+q(cfg.successMessage||'Thank you!')+'</div>;\n  }\n\n  return (\n    <form onSubmit={handleSubmit}>\n      <h2>'+q(cfg.title||'')+'</h2>\n      '+(cfg.description?'<p className="form-desc">'+q(cfg.description)+'</p>':'')+'\n'+fieldJsx+'\n      <button type="submit">'+q(cfg.submitLabel||'Submit')+'</button>\n    </form>\n  );\n}';
  }

  function buildFormJson(state) {
    return JSON.stringify({
      formConfig: state.formConfig,
      elements: state.elements,
      activeTheme: state.activeTheme,
      exportedAt: new Date().toISOString(),
      version: FF.SCHEMA_VERSION,
    }, null, 2);
  }
  function sampleFieldValue(el) {
    const p = el.props || {};
    const rules = p.validation && typeof p.validation === 'object' ? p.validation : {};
    const options = Array.isArray(p.options) ? p.options.map(String) : [];
    const hasDefault = p.defaultValue !== undefined && p.defaultValue !== null && p.defaultValue !== '';

    const fitText = (fallback) => {
      let value = hasDefault ? String(p.defaultValue) : fallback;
      const minLen = validNumber(rules.minLength) ? Math.max(0, Math.floor(Number(rules.minLength))) : undefined;
      const maxLen = validNumber(rules.maxLength) ? Math.max(0, Math.floor(Number(rules.maxLength))) : undefined;
      if (minLen !== undefined && value.length < minLen) value = value.padEnd(minLen, 'x');
      if (maxLen !== undefined && value.length > maxLen) value = value.slice(0, maxLen);
      return value;
    };

    if (el.type === 'number' || el.type === 'slider') {
      if (hasDefault && validNumber(p.defaultValue)) return Number(p.defaultValue);
      const hasMin = validNumber(rules.min);
      const hasMax = validNumber(rules.max);
      if (hasMin && hasMax) return Number(((Number(rules.min) + Number(rules.max)) / 2).toFixed(2));
      if (hasMin) return Number(rules.min);
      if (hasMax) return Math.min(42, Number(rules.max));
      return 42;
    }
    if (el.type === 'checkbox' || el.type === 'toggle') {
      return typeof p.defaultValue === 'boolean' ? p.defaultValue : true;
    }
    if (el.type === 'multi-select' || el.type === 'checkbox-group') {
      if (Array.isArray(p.defaultValue)) return p.defaultValue.map(String);
      const min = validNumber(rules.min) ? Math.max(0, Math.floor(Number(rules.min))) : (p.required ? 1 : 1);
      const max = validNumber(rules.max) ? Math.max(0, Math.floor(Number(rules.max))) : undefined;
      let count = Math.min(options.length, min);
      if (max !== undefined) count = Math.min(count, max);
      if (count === 0 && p.required && options.length > 0 && max !== 0) count = 1;
      return options.slice(0, count);
    }
    if (el.type === 'dropdown' || el.type === 'radio') {
      if (hasDefault && (!options.length || options.includes(String(p.defaultValue)))) return String(p.defaultValue);
      return options.length ? options[0] : 'sample-option';
    }
    if (el.type === 'rating') {
      return hasDefault && ['1', '2', '3', '4', '5'].includes(String(p.defaultValue)) ? String(p.defaultValue) : '5';
    }
    if (el.type === 'email') return hasDefault ? String(p.defaultValue) : 'user@example.com';
    if (el.type === 'tel') return hasDefault ? String(p.defaultValue) : '+1-555-0100';
    if (el.type === 'url') return hasDefault ? String(p.defaultValue) : 'https://example.com';
    if (el.type === 'date') return hasDefault ? String(p.defaultValue) : '2026-01-15';
    if (el.type === 'time') return hasDefault ? String(p.defaultValue) : '09:30';
    if (el.type === 'file') return 'sample-file.txt';
    if (el.type === 'textarea') return fitText('Sample message');
    return fitText('Sample text');
  }

  function evaluateSampleRule(rule, values) {
    if (!rule || !CONDITIONAL_OPS.has(rule.operator)) return false;
    const current = values[rule.field];
    const empty = current === undefined || current === null || current === ''
      || (typeof current === 'string' && current.trim() === '')
      || (Array.isArray(current) && current.length === 0);
    if (rule.operator === 'is_empty') return empty;
    if (rule.operator === 'is_not_empty') return !empty;
    if (rule.operator === 'contains' && Array.isArray(current)) return current.map(String).includes(String(rule.value));
    if (rule.operator === 'contains') return String(current == null ? '' : current).includes(String(rule.value));
    if (rule.operator === 'equals') return String(current) === String(rule.value);
    if (rule.operator === 'not_equals') return String(current) !== String(rule.value);
    return false;
  }

  function buildSampleSubmission(state) {
    const formConfig = (state && state.formConfig) || {};
    const elements = Array.isArray(state && state.elements) ? state.elements : [];
    const candidates = elements.filter(
      el => el && FF.Safe.isSafeId(el.id) && !['divider', 'section-header', 'rich-text'].includes(el.type)
    );
    const seedValues = {};
    candidates.forEach(el => {
      seedValues[el.id] = sampleFieldValue(el);
    });

    const submission = {};
    const conditionalFields = {};
    candidates.forEach(el => {
      const config = getConditionalConfig(el);
      if (!config) {
        submission[el.id] = seedValues[el.id];
        return;
      }
      const matches = config.operator === 'OR'
        ? config.rules.some(rule => evaluateSampleRule(rule, seedValues))
        : config.rules.every(rule => evaluateSampleRule(rule, seedValues));
      const visible = config.action === 'show' ? matches : (config.action === 'hide' ? !matches : true);
      const disabled = config.action === 'disable' ? matches : false;
      const required = config.action === 'require' ? (matches || config.baseRequired) : config.baseRequired;
      const included = visible && !disabled;
      conditionalFields[el.id] = { action: config.action, visible, disabled, required, included };
      if (included) submission[el.id] = seedValues[el.id];
    });

    const payload = {
      _sample: true,
      _note: 'Synthetic sample submission generated from the current form definition. Hidden and disabled conditional fields are omitted from submission.',
      title: String(formConfig.title || ''),
      submission,
    };
    if (Object.keys(conditionalFields).length) payload.conditionalFields = conditionalFields;
    return JSON.stringify(payload, null, 2);
  }

  return {buildJsonSchema,buildSampleSubmission,buildHtml,buildReactJsx,buildFormJson};
})();