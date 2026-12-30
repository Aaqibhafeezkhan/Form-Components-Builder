# Form Components Builder

Form Components Builder is a browser-based tool for composing, validating, previewing and exporting reusable form definitions.

The application runs locally in the browser and stores form definitions in localStorage. It has no server-side form-submission endpoint and does not transmit form responses.

## Try it in 60 seconds

1. Open the application.
2. Select **Templates** to open the Template Gallery.
3. Choose **Use Template** to load a starting form.
4. Select **Preview** and switch between Desktop, Tablet and Mobile.
5. Select **Export** to inspect JSON Schema, Form JSON, HTML or React JSX.

## Features

- 22 field types across Basic, Advanced and Layout groups.
- Drag-and-drop field placement and canvas reordering.
- Field properties, validation rules and conditional logic.
- Four themes: Default, Dark, Minimal and Corporate.
- Preview with device frames, local validation and test-data autofill.
- JSON Schema, Form JSON, HTML and React JSX exporters.
- Seven built-in templates and locally saved custom templates.
- Undo and redo with a 50-entry history limit.
- localStorage autosave with a versioned envelope.
- Keyboard shortcuts and screen-reader announcements.

## Accessibility

The interface includes ARIA labels and live regions, keyboard shortcuts, focus movement when opening modals, and a high-contrast toggle. These features are not a claim of WCAG conformance.

## Architecture

The application uses classic scripts that share the `window.FF` namespace. User actions dispatch to the reducer, state changes trigger rendering, and a debounced save persists changes in localStorage.

```mermaid
flowchart TD
  A[User action] --> B[FF.dispatch]
  B --> C[State mutation and history]
  C --> D[EventBus state:changed]
  D --> E[Canvas, properties and toolbar render]
  D --> F[Debounced autosave]
  F --> G[localStorage]
```

See [Architecture](docs/ARCHITECTURE.md) for the module map and data flow.

## Security model

| Control | Implementation | Verification |
| --- | --- | --- |
| HTML output encoding | `src/utils/safe.js`, `FF.Safe.escapeHtml` | Node regression tests |
| Import key, shape and conditional-reference checks | `src/utils/safe.js` and `src/utils/validation.js` | Node regression tests |
| Strict import limits and field constraints | `src/utils/validation.js` | Node regression tests |
| Custom CSS policy | `src/utils/safe.js` and `src/components/toolbar.js` | Reviewed, not covered by tests |
| Redirect URL validation | `src/utils/safe.js`, `isSafeRedirectUrl` | Existing unit test |

## Run locally and test

Use Node.js 18 or newer for the test runner. Serve the repository root with a static file server.

```bash
python -m http.server 8080
npm test
```

Open `http://localhost:8080`. The application loads highlight.js and qrcode.js from cdnjs and Inter from Google Fonts.

The browser smoke test uses Playwright, which is not a runtime dependency. See [CONTRIBUTING.md](CONTRIBUTING.md) for its local setup.

## Limitations

- Form data and saved templates remain in the current browser.
- Preview submission is local only and does not send responses to a server.
- The exported HTML includes browser validation attributes and applies conditional logic (show, hide, require and disable actions with AND/OR rules) through an inline script. Multi-step flows are not included. It carries the selected theme (Default, Dark, Minimal or Corporate) as inline CSS, so the file stays self-contained.
- React JSX export supports text, email, telephone, URL, number, date, textarea, dropdown, multi-select, checkbox, checkbox-group, toggle, radio, rating, slider, time and file controls. Supported native controls preserve configured default values; file and time inputs intentionally omit defaults.
- The redirect URL setting is stored and validated but is not executed.
- QR generation is limited to about 2.9 KB; use the JSON download for larger forms.
- Regex patterns are checked before use. Patterns are limited to 200 characters and 10 nested groups. A group repeated many times (with `*`, `+`, `{n,}`, or `{n,m}` where m is 10 or more) must not hold another quantifier (such as `(a+)+`) or alternatives that start with the same character (such as `(a|ab)+`). Rejected patterns get a message that says how to rewrite them.
- CDN assets require a network connection.
- Automated browser tests are not a tested browser-version compatibility matrix.
- Supported legacy unversioned local form payloads are normalized to the current storage envelope on the next successful save; unknown future schema versions remain untouched.

## Roadmap

- Add browser end-to-end tests with Playwright.
- Add automated accessibility checks with axe-core.
- Implement redirect handling and richer standalone HTML behavior.
- Add optional submission webhook integrations.
- Add interface and template internationalization.

## Contributing and community

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)
- [Support](SUPPORT.md)

## Author

[Aaqibhafeez Khan](https://github.com/Aaqibhafeezkhan)

## License

[MIT](LICENSE)
