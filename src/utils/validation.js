window.FF = window.FF || {};
FF.Validation = (() => {
  const TYPES = new Set(['text','textarea','email','number','dropdown','checkbox','radio','date','multi-select','checkbox-group','time','file','rating','toggle','slider','signature','tel','url','hidden','section-header','divider','rich-text']);
  const OPS = new Set(['equals','not_equals','contains','is_empty','is_not_empty']);
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isEmpty = value => value === undefined || value === null || value === '' || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0);
  const stringWithin = (object,key,max) => object[key] === undefined || (typeof object[key] === 'string' && object[key].length <= max);
  function isFullyAnchored(source) {
    if (!source.startsWith('^') || !source.endsWith('$')) return false;
    let backslashes = 0;
    for (let i = source.length - 2; i >= 0 && source[i] === '\\'; i--) backslashes++;
    if (backslashes % 2 === 1) return false;
    let depth = 0;
    let inClass = false;
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (ch === '\\') { i++; continue; }
      if (inClass) { if (ch === ']') inClass = false; continue; }
      if (ch === '[') { inClass = true; continue; }
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      else if (ch === '|' && depth === 0) return false;
    }
    return true;
  }
  // Pattern contract: the complete value must match, like the HTML pattern
  // attribute and JSON Schema patterns anchored to the whole value.
  function anchorPattern(pattern) {
    const source = String(pattern == null ? '' : pattern);
    return isFullyAnchored(source) ? source : '^(?:' + source + ')$';
  }
  // Pattern safety policy: a pattern must be at most 200 characters, nest at
  // most 10 groups, and must not repeat a group many times (*, +, {n,} or
  // {n,m} with m of 10 or more) when the group holds another quantifier (for
  // example (a+)+) or alternatives that can start with the same character (for
  // example (a|ab)+). Such patterns can backtrack catastrophically.
  const MAX_PATTERN_LENGTH = 200;
  const MAX_GROUP_DEPTH = 10;
  function safetySet() { return { any: false, chars: new Set(), classes: new Set() }; }
  function charSet(ch) { const set = safetySet(); set.chars.add(ch); return set; }
  function anySet() { const set = safetySet(); set.any = true; return set; }
  function mergeSet(target, source) {
    target.any = target.any || source.any;
    source.chars.forEach(ch => target.chars.add(ch));
    source.classes.forEach(cls => target.classes.add(cls));
    return target;
  }
  function classMatches(classId, ch) {
    if (classId === 'd') return ch >= '0' && ch <= '9';
    if (classId === 'w') return /[A-Za-z0-9_]/.test(ch);
    return /\s/.test(ch);
  }
  function setsOverlap(a, b) {
    if (a.any || b.any) return true;
    for (const ch of a.chars) {
      if (b.chars.has(ch)) return true;
      for (const cls of b.classes) if (classMatches(cls, ch)) return true;
    }
    for (const ch of b.chars) {
      for (const cls of a.classes) if (classMatches(cls, ch)) return true;
    }
    for (const ca of a.classes) {
      for (const cb of b.classes) {
        if (ca === cb || (ca === 'd' && cb === 'w') || (ca === 'w' && cb === 'd')) return true;
      }
    }
    return false;
  }
  function analyzePattern(source) {
    let index = 0;
    let problem = null;
    const setProblem = reason => { if (!problem) problem = reason; };
    const emptySet = () => safetySet();
    const atom = (first, nullable, hasQuantifier, branches) => ({ first, nullable, hasQuantifier: !!hasQuantifier, branches: branches || null });
    function readQuantifier() {
      const ch = source[index];
      if (ch === '*' || ch === '+' || ch === '?') {
        index++;
        const quant = { min: ch === '+' ? 1 : 0, max: ch === '?' ? 1 : Infinity };
        if (source[index] === '?') index++;
        return quant;
      }
      if (ch !== '{') return null;
      const match = /^\{(\d+)(,(\d*)?)?\}/.exec(source.slice(index));
      if (!match) return null;
      index += match[0].length;
      const min = Number(match[1]);
      const max = match[2] === undefined ? min : (match[3] === undefined || match[3] === '' ? Infinity : Number(match[3]));
      if (source[index] === '?') index++;
      return { min, max };
    }
    function readClass() {
      index++;
      let negated = false;
      if (source[index] === '^') { negated = true; index++; }
      const set = safetySet();
      let firstChar = true;
      while (index < source.length && (source[index] !== ']' || firstChar)) {
        firstChar = false;
        let ch = source[index++];
        if (ch === '\\') {
          const esc = source[index];
          if (esc === undefined) break;
          if (esc === 'd' || esc === 'w' || esc === 's') { index++; set.classes.add(esc); continue; }
          if (esc === 'D' || esc === 'W' || esc === 'S') { index++; set.any = true; continue; }
          if (esc === 'x' || esc === 'u') {
            index++;
            let hex;
            if (esc === 'u' && source[index] === '{') { const end = source.indexOf('}', index); hex = source.slice(index + 1, end); index = end < 0 ? source.length : end + 1; }
            else { const size = esc === 'x' ? 2 : 4; hex = source.slice(index, index + size); index += hex.length; }
            const code = parseInt(hex, 16);
            set.chars.add(isNaN(code) ? esc : String.fromCharCode(code));
            continue;
          }
          index++;
          ch = esc === 'n' ? '\n' : esc === 't' ? '\t' : esc === 'r' ? '\r' : esc;
        }
        if (source[index] === '-' && source[index + 1] !== undefined && source[index + 1] !== ']') {
          index++;
          let end = source[index++];
          if (end === '\\') end = source[index++];
          const from = ch.charCodeAt(0);
          const to = String(end).charCodeAt(0);
          if (to >= from && to - from <= 128) { for (let code = from; code <= to; code++) set.chars.add(String.fromCharCode(code)); }
          else set.any = true;
        } else {
          set.chars.add(ch);
        }
      }
      if (source[index] === ']') index++;
      return negated ? anySet() : set;
    }
    function readEscape() {
      const ch = source[index];
      if (ch === undefined) return atom(charSet('\\'), false);
      if (ch === 'b' || ch === 'B') { index++; return atom(emptySet(), true); }
      if (ch === 'd' || ch === 'w' || ch === 's') { index++; const set = safetySet(); set.classes.add(ch); return atom(set, false); }
      if (ch === 'D' || ch === 'W' || ch === 'S') { index++; return atom(anySet(), false); }
      if (ch === 'x' || ch === 'u') {
        index++;
        let hex;
        if (ch === 'u' && source[index] === '{') { const end = source.indexOf('}', index); hex = source.slice(index + 1, end); index = end < 0 ? source.length : end + 1; }
        else { const size = ch === 'x' ? 2 : 4; hex = source.slice(index, index + size); index += hex.length; }
        const code = parseInt(hex, 16);
        return atom(charSet(isNaN(code) ? ch : String.fromCharCode(code)), false);
      }
      if (ch === 'p' || ch === 'P' || ch === 'k') {
        index++;
        if (source[index] === '{' || (ch === 'k' && source[index] === '<')) {
          const closing = source[index] === '{' ? '}' : '>';
          const end = source.indexOf(closing, index);
          index = end < 0 ? source.length : end + 1;
        }
        return atom(anySet(), false);
      }
      if (ch >= '0' && ch <= '9') { index++; return atom(anySet(), false); }
      index++;
      return atom(charSet(ch === 'n' ? '\n' : ch === 't' ? '\t' : ch === 'r' ? '\r' : ch), false);
    }
    function parseAlternation(depth) {
      if (depth > MAX_GROUP_DEPTH) setProblem('Pattern nests groups too deeply.');
      const branches = [];
      let current = { first: emptySet(), nullable: true, hasQuantifier: false };
      let running = true;
      while (index < source.length) {
        const ch = source[index];
        if (ch === ')') { index++; break; }
        if (ch === '|') {
          index++;
          branches.push(current);
          current = { first: emptySet(), nullable: true, hasQuantifier: false };
          running = true;
          continue;
        }
        const next = parseAtom(depth);
        if (running) mergeSet(current.first, next.first);
        running = running && next.nullable;
        current.nullable = running;
        current.hasQuantifier = current.hasQuantifier || next.hasQuantifier;
      }
      branches.push(current);
      const result = { first: emptySet(), nullable: false, hasQuantifier: false, branches };
      for (const branch of branches) {
        mergeSet(result.first, branch.first);
        result.nullable = result.nullable || branch.nullable;
        result.hasQuantifier = result.hasQuantifier || branch.hasQuantifier;
      }
      return result;
    }
    function parseAtom(depth) {
      const ch = source[index];
      if (ch === '^' || ch === '$') { index++; return atom(emptySet(), true); }
      let next;
      if (ch === '(') {
        index++;
        let lookaround = false;
        if (source.startsWith('?:', index)) index += 2;
        else if (source.startsWith('?=', index) || source.startsWith('?!', index)) { index += 2; lookaround = true; }
        else if (source.startsWith('?<=', index) || source.startsWith('?<!', index)) { index += 3; lookaround = true; }
        else if (source.startsWith('?<', index)) { const close = source.indexOf('>', index + 2); index = close < 0 ? source.length : close + 1; }
        const group = parseAlternation(depth + 1);
        next = lookaround ? atom(emptySet(), true, group.hasQuantifier) : atom(group.first, group.nullable, group.hasQuantifier, group.branches);
      } else if (ch === '[') {
        next = atom(readClass(), false);
      } else if (ch === '.') {
        index++;
        next = atom(anySet(), false);
      } else if (ch === '\\') {
        index++;
        next = readEscape();
      } else {
        index++;
        next = atom(charSet(ch), false);
      }
      const quant = readQuantifier();
      if (!quant) return next;
      const repeated = quant.max === Infinity || quant.max >= 10;
      if (repeated && next.branches) {
        if (next.hasQuantifier) setProblem('Nested quantifiers can cause very slow matching. Remove a repetition from the repeated group.');
        const branches = next.branches;
        for (let a = 0; a < branches.length; a++) {
          if (branches[a].nullable) { setProblem('A repeated group contains an optional or empty branch, which can cause very slow matching.'); break; }
          for (let b = a + 1; b < branches.length; b++) {
            if (setsOverlap(branches[a].first, branches[b].first)) {
              setProblem('Overlapping alternatives inside a repeated group can cause very slow matching. Make each alternative start with a different character.');
              break;
            }
          }
        }
      }
      return atom(next.first, next.nullable || quant.min === 0, true);
    }
    parseAlternation(0);
    return problem;
  }
  function checkPatternSafety(pattern) {
    const source = String(pattern == null ? '' : pattern);
    if (source.length > MAX_PATTERN_LENGTH) return { safe: false, reason: 'Pattern must be 200 characters or fewer.' };
    let problem = null;
    try { problem = analyzePattern(source); }
    catch (error) { problem = null; }
    return problem ? { safe: false, reason: problem } : { safe: true, reason: '' };
  }
  function validateField(element, value) {
    const props = isObject(element && element.props) ? element.props : {};
    const rules = isObject(props.validation) ? props.validation : {};
    const label = props.label || 'This field';
    const fail = message => ({ valid: false, message: rules.customMessage || message });
    const booleanField = ['checkbox','toggle'].includes(element && element.type);
    const checked = value === true || value === 1 || value === 'true';
    const choiceGroup = ['multi-select','checkbox-group'].includes(element && element.type);
    if (choiceGroup) {
      const selected = Array.isArray(value) ? value : (isEmpty(value) ? [] : [value]);
      const hasMin = rules.min !== undefined && rules.min !== null && rules.min !== '';
      const hasMax = rules.max !== undefined && rules.max !== null && rules.max !== '';
      const min = hasMin ? Number(rules.min) : undefined;
      const max = hasMax ? Number(rules.max) : undefined;
      if (min !== undefined && (!Number.isFinite(min) || min < 0)) return fail(label + ' minimum selections must be a non-negative number.');
      if (max !== undefined && (!Number.isFinite(max) || max < 0)) return fail(label + ' maximum selections must be a non-negative number.');
      if (min !== undefined && max !== undefined && min > max) return fail(label + ' minimum selections cannot exceed its maximum.');
      if (props.required && selected.length === 0) return fail(label + ' is required.');
      if (selected.length === 0 && !(min !== undefined && min > 0)) return { valid: true, message: '' };
      if (min !== undefined && selected.length < min) return fail(label + ' requires at least ' + min + ' selection' + (min === 1 ? '' : 's') + '.');
      if (max !== undefined && selected.length > max) return fail(label + ' allows at most ' + max + ' selection' + (max === 1 ? '' : 's') + '.');
      return { valid: true, message: '' };
    }
    if (props.required && (isEmpty(value) || (booleanField && !checked))) return fail(label + ' is required.');
    if (isEmpty(value)) return { valid: true, message: '' };
    if (element.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim())) return fail(label + ' must be a valid email address.');
    if (element.type === 'url') {
      try {
        const url = new URL(String(value).trim());
        if (!['http:','https:'].includes(url.protocol) || !url.hostname) throw new Error('Invalid URL');
      } catch (error) {
        return fail(label + ' must be a valid HTTP or HTTPS URL.');
      }
    }
    const text = Array.isArray(value) ? value.join(',') : String(value);
    if (rules.minLength !== undefined && text.length < Number(rules.minLength)) return fail(label + ' is too short.');
    if (rules.maxLength !== undefined && text.length > Number(rules.maxLength)) return fail(label + ' is too long.');
    if (['number','slider'].includes(element.type)) {
      const number = Number(value);
      if (!Number.isFinite(number)) return fail(label + ' must be a number.');
      if (rules.min !== undefined && number < Number(rules.min)) return fail(label + ' is below the minimum.');
      if (rules.max !== undefined && number > Number(rules.max)) return fail(label + ' is above the maximum.');
    }
    const pattern = rules.pattern === undefined ? '' : String(rules.pattern);
    if (typeof value === 'string' && pattern.length > 0 && value.length <= 2000) {
      if (pattern.length > 200) return fail(label + ' has an unsafe validation pattern. Pattern must be 200 characters or fewer.');
      let regex;
      try { regex = new RegExp(anchorPattern(pattern)); }
      catch(error) { return fail(label + ' has an invalid validation pattern.'); }
      const safety = checkPatternSafety(pattern);
      if (!safety.safe) return fail(label + ' has an unsafe validation pattern. ' + safety.reason);
      if (!regex.test(value)) return fail(label + ' does not match the required format.');
    }
    return { valid: true, message: '' };
  }
  function evaluateRule(rule, values) {
    if (!rule || !OPS.has(rule.operator)) return false;
    const current = values && typeof values.get === 'function' ? values.get(rule.field) : values && values[rule.field];
    if (rule.operator === 'is_empty') return isEmpty(current);
    if (rule.operator === 'is_not_empty') return !isEmpty(current);
    if (rule.operator === 'contains' && Array.isArray(current)) return current.map(String).includes(String(rule.value));
    if (rule.operator === 'contains') return String(current == null ? '' : current).includes(String(rule.value));
    if (rule.operator === 'equals') return String(current) === String(rule.value);
    if (rule.operator === 'not_equals') return String(current) !== String(rule.value);
    return false;
  }
  function evaluateConditionalLogic(element, values) {
    const baseRequired = !!(element && element.props && element.props.required);
    const result = { visible: true, required: baseRequired, disabled: false };
    const logic = element && element.conditionalLogic;
    if (!logic || !logic.enabled || !Array.isArray(logic.rules) || !logic.rules.length) return result;
    const matches = logic.logicOperator === 'OR' ? logic.rules.some(rule => evaluateRule(rule, values)) : logic.rules.every(rule => evaluateRule(rule, values));
    const action = logic.action || (logic.rules[0] && logic.rules[0].action) || 'show';
    if (action === 'show') result.visible = matches;
    if (action === 'hide') result.visible = !matches;
    if (action === 'require') result.required = matches || baseRequired;
    if (action === 'disable') result.disabled = matches;
    return result;
  }
  function testRegex(pattern, value) {
    const source=String(pattern==null?'':pattern);
    const input=String(value==null?'':value);
    if(source.length>200) return {valid:false,error:'Pattern must be 200 characters or fewer.'};
    if(input.length>2000) return {valid:false,error:'Test value must be 2,000 characters or fewer.'};
    let regex;
    try { regex = new RegExp(anchorPattern(source)); }
    catch (error) { return { valid: false, error: error.message }; }
    const safety = checkPatternSafety(source);
    if (!safety.safe) return { valid: false, error: 'Unsafe pattern: ' + safety.reason, unsafe: true };
    return { valid: regex.test(input), error: null };
  }
  function validateImport(data, options) {
    const strict=!!(options&&options.strict);
    const errors = [];
    if (!isObject(data)) return { valid: false, errors: ['Root must be an object.'] };
    if (FF.Safe.hasDangerousKeys(data)) return {valid:false,errors:['Import contains a dangerous object key or exceeds the supported nesting limits.']};
    if (!isObject(data.formConfig)) errors.push('Form configuration is missing.');
    if (!Array.isArray(data.elements) || data.elements.length > 200) errors.push('Elements must be an array containing no more than 200 fields.');
    if (errors.length) return { valid: false, errors };
    const ids = new Set();
    const allIds = new Set(data.elements.filter(isObject).map(element=>String(element.id||'')));
    data.elements.forEach((element, index) => {
      if (!isObject(element) || !isObject(element.props)) { errors.push('Element ' + index + ' is incomplete.'); return; }
      if (!FF.Safe.isSafeId(element.id)) errors.push('Element ' + index + ' has an invalid ID.');
      else if (ids.has(element.id)) errors.push('Duplicate element ID: ' + element.id);
      else ids.add(element.id);
      if (!TYPES.has(element.type)) errors.push('Element ' + index + ' has an unsupported type.');
      if (strict) {
        ['label','placeholder','helperText'].forEach(key=>{
          if(!stringWithin(element.props,key,500)) errors.push('Element '+index+' '+key+' must be a string of at most 500 characters.');
        });
        if(element.props.options!==undefined&&(!Array.isArray(element.props.options)||element.props.options.length>200||element.props.options.some(option=>typeof option!=='string'||option.length>200))) errors.push('Element '+index+' options must contain no more than 200 strings of at most 200 characters each.');
        const validation=element.props.validation;
        if(validation!==undefined) {
          if(!isObject(validation)) errors.push('Element '+index+' validation settings must be an object.');
          else {
            ['min','max','minLength','maxLength'].forEach(key=>{
              if(validation[key]!==undefined&&(!Number.isFinite(Number(validation[key]))||Number(validation[key])<0)) errors.push('Element '+index+' '+key+' must be a non-negative number.');
            });
            if(validation.min!==undefined&&validation.max!==undefined&&Number(validation.min)>Number(validation.max)) errors.push('Element '+index+' minimum cannot exceed its maximum.');
            if(validation.minLength!==undefined&&validation.maxLength!==undefined&&Number(validation.minLength)>Number(validation.maxLength)) errors.push('Element '+index+' minimum length cannot exceed its maximum length.');
            if(validation.pattern!==undefined) {
              if(typeof validation.pattern!=='string'||validation.pattern.length>200) errors.push('Element '+index+' pattern must be a string of at most 200 characters.');
              else {
                try {
                  new RegExp(validation.pattern);
                  const safety = checkPatternSafety(validation.pattern);
                  if (!safety.safe) errors.push('Element '+index+' has an unsafe regular-expression pattern. '+safety.reason);
                } catch(error) { errors.push('Element '+index+' has an invalid regular-expression pattern.'); }
              }
            }
          }
        }
        if(element.conditionalLogic!==undefined) {
          const rules=element.conditionalLogic&&element.conditionalLogic.rules;
          if(!isObject(element.conditionalLogic)||!Array.isArray(rules)||rules.length>20||rules.some(rule=>!isObject(rule)||!FF.Safe.isSafeId(rule.field)||!allIds.has(String(rule.field))||!OPS.has(rule.operator))) errors.push('Element '+index+' has invalid conditional logic rules.');
        }
      }
    });
    if (data.formConfig.redirectUrl && !FF.Safe.isSafeRedirectUrl(data.formConfig.redirectUrl)) errors.push('Redirect URL must use HTTP or HTTPS.');
    if (strict) {
      const cfg=data.formConfig;
      [['title',200],['description',2000],['submitLabel',100],['successMessage',1000]].forEach(([key,max])=>{
        if(!stringWithin(cfg,key,max)) errors.push('Form '+key+' must be a string of at most '+max+' characters.');
      });
      if(cfg.pages!==undefined&&(!Array.isArray(cfg.pages)||cfg.pages.length>50)) errors.push('Form pages must contain no more than 50 entries.');
      if(cfg.customCss!==undefined&&!FF.Safe.checkCustomCss(cfg.customCss).ok) errors.push('Custom CSS contains a disallowed construct or exceeds 20,000 characters.');
    }
    return { valid: errors.length === 0, errors };
  }
  return { validateField, evaluateRule, evaluateConditionalLogic, testRegex, validateImport, anchorPattern, checkPatternSafety, FIELD_TYPES: TYPES };
})();