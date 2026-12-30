# Contributing

Thanks for helping improve Form Components Builder. The project is a browser-only form editor built with vanilla JavaScript and CSS. Keep contributions compatible with its no-build, static-hosting architecture.

## Development setup

Use Node.js 18 or newer and npm.

```bash
git clone https://github.com/Aaqibhafeezkhan/Form-Components-Builder.git
cd Form-Components-Builder
npm test
python -m http.server 8080
```

Open `http://localhost:8080` in your browser. The application stores forms and templates in the current browser's localStorage. It does not provide a server-side submission endpoint.

## Architecture and scope

- Keep browser application code under `src/` and styles under `styles/`.
- Preserve the existing `window.FF` namespace, event bus, reducer and module boundaries.
- Keep storage changes compatible with the versioned localStorage envelope and existing migration behavior.
- Maintain the HTML, Form JSON, JSON Schema and React JSX export contracts.
- Do not introduce a framework, bundler or runtime dependency without an issue and maintainer agreement.
- Treat imported form definitions, custom CSS, generated markup and redirect settings as untrusted input.

## Tests

Run the Node test suite:

```bash
npm test
```

The browser smoke test uses Playwright. It is not a package dependency, so install it locally without changing the project manifests:

```bash
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run test:browser
```

Serve the repository root with a static file server while running the browser smoke test. Do not commit the temporary dependency changes.

## Contribution workflow

1. Search open issues and pull requests before starting work.
2. For an issue, comment with the proposed approach when the scope is not obvious and avoid work already assigned or covered by an active PR.
3. Keep one issue and one focused pull request together. Use `Closes #<issue-number>` when the PR completes the issue.
4. Add regression tests for behavior changes and update documentation when user-visible behavior or exported formats change.
5. Use a Conventional Commit subject and sign off every commit with `git commit -s`.
6. Complete the pull request template and describe the behavior changed and checks actually run.

Do not include credentials, real form submissions, private user data, or unredacted local storage contents in issues or pull requests.

## GitHub Actions and deployment

The existing GitHub Pages workflow is manual-only. It does not run on pushes or pull requests. To publish the current `main` branch, open **Actions → Build and deploy to GitHub Pages → Run workflow**, select `main`, and start the workflow.

The workflow prepares `_site/` from `index.html`, `styles/`, `src/`, and `sample-contact-form.json`, then uploads and deploys that Pages artifact in one job. It does not run tests or install browser automation during publishing. After the manual run succeeds, verify the live GitHub Pages URL and check the editor, preview, and export flows. For local use, serve the repository root with a static file server.

## Community policies

- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)
- [Support](SUPPORT.md)
- [License](LICENSE)
