# Reference

## Form data model

A form JSON export contains `formConfig`, `elements`, `activeTheme`, `exportedAt` and `version`. The storage envelope contains `version`, `savedAt` and `data`.

Each element contains `id`, `type`, `order`, `props`, `conditionalLogic` and `meta`. The CSS class override is stored under `meta.cssClass`, not `props`.

## Field type identifiers

- `text`
- `textarea`
- `email`
- `number`
- `dropdown`
- `checkbox`
- `radio`
- `date`
- `multi-select`
- `checkbox-group`
- `time`
- `file`
- `rating`
- `toggle`
- `slider`
- `signature`
- `tel`
- `url`
- `hidden`
- `section-header`
- `divider`
- `rich-text`

## Validation and conditional logic

Validation properties include `minLength`, `maxLength`, `pattern`, `min`, `max` and `customMessage`. Conditional rules use a field ID, an operator (`equals`, `not_equals`, `contains`, `is_empty`, `is_not_empty`), a value and an action (`show`, `hide`, `require`, `disable`). Rules combine with `AND` or `OR`.

`pattern` uses the HTML pattern matching contract: the complete value must match the JavaScript regular expression. Preview validation, the regex pattern tester, exported HTML `pattern` attributes and JSON Schema `pattern` values all apply full-value matching (anchored as `^(?:pattern)$` when the pattern is not already anchored). Explicitly anchored patterns such as `^[A-Z]+$` keep their meaning. Invalid patterns fail preview validation and are omitted from exported HTML attributes and JSON Schema.

Pattern safety: preview validation, the regex tester and strict import reject patterns longer than 200 characters, patterns with more than 10 nested groups, groups repeated many times (`*`, `+`, `{n,}`, or `{n,m}` with m of 10 or more) that contain another quantifier (such as `(a+)+`), and repeated groups with overlapping or empty alternatives (such as `(a|ab)+` or `(a|)+`). A rejected pattern gets a message that says how to rewrite it. Ordinary patterns such as `^[A-Za-z]+$`, `^\d{3}-\d{4}$`, `^(cat|dog)$` and `^v\d+(\.\d+){1,2}$` stay accepted.

Standalone HTML exports embed the enabled, validated conditional rules and re-evaluate them in the browser when source values change. Hidden or disabled fields are excluded from validation, so stale required constraints do not block submission.

## Themes

The supported themes are `default`, `dark`, `minimal` and `corporate`.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| Ctrl+Z | Undo |
| Ctrl+Y or Ctrl+Shift+Z | Redo |
| Ctrl+S | Save |
| Ctrl+P | Open Preview |
| Ctrl+D | Duplicate selected element |
| Delete or Backspace | Delete selected element |
| F12 | Toggle high contrast |
| Escape | Close modal |

## Storage

The storage key is `formforge_enterprise_v1`; the schema version is `1.0`. Undo and redo history is capped at 50 snapshots. Autosave is scheduled after 2,000 milliseconds.
