# Contributing to RepoScout

Start with an [open issue](https://github.com/V-Vekaria/RepoScout/issues). Describe your proposed change and check for existing work before starting. Please wait for maintainer confirmation to avoid duplicate work. A help label alone does not reserve an issue.

For an incorrect recommendation, include the public issue URL, the preferences and filters you used, the observed result and the specific source that contradicts it. Omit private repositories, tokens, unrelated personal details and screenshots that contain private data.

## Development

1. Use Node.js 22 or newer and Python 3. Clone your fork and create a branch for the change.
2. Choose the relevant [source module](docs/how-it-works.md). Edit the source, then rebuild the generated `index.html`.
3. Reproduce the problem with a small test. Use invented input rather than copying issue descriptions or entire threads.
4. Run the checks below. For interface changes, try keyboard navigation and a narrow viewport. Exercise both a matching case and an empty result.
5. Include the generated file and tests in the pull request. Link the issue and say which behaviours you verified.

```sh
python3 build.py
node --test test.cjs checks.test.cjs ui-test.cjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Keep credentials out of client code. Display GitHub text as text and never execute issue content. For project-specific rules, provide a permalink to the guide, tests for changed or missing rules and an example where the correct action is to wait.

See the [code of conduct](CODE_OF_CONDUCT.md). By submitting a contribution, you agree to license your original contribution under the [MIT License](LICENSE). Only submit material you have the right to contribute under that licence. Please discuss any third-party material or redistribution requirements before proposing it.
