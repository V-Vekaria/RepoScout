# RepoScout

A small, browser-based tool for open-source contributors who have to manually inspect a repository's issue list before choosing a first contribution. Built with Codex for the SWoC onboarding challenge.

## Try it

Open [RepoScout](https://v-vekaria.github.io/RepoScout/) or `index.html` in a modern browser. The welcome screen starts empty, without a preselected repository or any API requests. Choose one of three paths:

- **Explore repository:** enter a GitHub owner/repository or link (including issue-list and individual issue URLs).
- **Find a project:** discover recently updated public, non-archived, non-fork repositories tagged with the good-first-issue topic. These suggestions are not a guarantee that beginner tasks are available.
- **Try demo:** explore a clearly labelled fictional dataset, even offline.

Use **Start over** to return to the welcome screen. Optional profile preferences are retained in the browser. No installation, login or token is required. Live browsing makes read-only requests directly to the public GitHub API; network access and API limits apply.

## What it does

- Fetches up to 100 recently updated open items and removes pull requests.
- Filters by keyword, assignment, contributor-friendly labels and triage/blocked labels.
- Ranks issues by explicit, deterministic signals and explains each score.
- Optionally personalises rankings by contributor experience, skills and contribution interest. No login or personal data beyond the preferences is needed; those preferences stay in browser local storage and can be reset.
- Creates a downloadable Markdown contribution checklist with a suggested comment; it never posts anything.

Scoring: starter label +4; help label +2; docs label +1; no assignee +2 (assigned -5); update within 30 days +1; over 90 days -2; short description -1; blocked/triage-type label -6. A higher score is not an estimate of complexity or proof of availability.

### Optional contributor profile

Select an experience level, enter up to 12 comma-separated skills and/or choose an interest, then click Apply profile. A difficulty-label match adds 5; a different explicit difficulty subtracts 3 (advanced issues for beginners subtract 6); unlabeled difficulty is neutral. Skill mentions in the title, labels or body add 3 each, capped at 9. An interest keyword match adds 4. The UI shows the base and profile adjustment separately with evidence. Reset returns to the default ranking. Sort by Best fit to see ranked results; Recently updated intentionally sorts by date instead.

Matching is deterministic keyword/label matching, not an AI assessment of proficiency. An issue might mention a technology without requiring it, or require skills that are not mentioned. Availability must still be verified with maintainers.

## Evidence and limits

The SWoC onboarding brief explicitly suggests a tool that filters issues by label. RepoScout goes beyond the native GitHub issue list by combining beginner signals with assignment and triage flags and producing a practical checklist. This is a prototype; no user research or time-saving measurement has been performed. A useful validation would ask contributors to shortlist an issue using GitHub alone and RepoScout, comparing time and maintainer-confirmed suitability. If it takes longer or recommends unsuitable issues, revise or drop the approach.

## Tests

Run `node --test test.cjs ui-test.cjs` with Node.js. Twenty-four tests passed during development, including three additional onboarding tests (empty initial state, project discovery and rate-limit handling), alongside: parsing, excluding PRs/closed issues, scoring, filtering, the blocked/triage improvement, checklist creation, UI event wiring, mocked API success and mocked rate limiting, distinct profile rankings, score explanations, unknown difficulty, skill boundaries, score caps, local preference persistence and reset. The simulated browser DOM is not a visual/browser test. On 30 December 2026, the live GitHub API and actual desktop Chrome browser workflow were also verified. See the following live test record.

### Welcome flow verification — 30 December 2026

- Opening the local preview showed an empty repository field with no issue dashboard.
- Find a project returned six live repositories; selecting blorpleapp/blorple loaded 20 open issues.
- Try demo displayed six fictional issues; Start over restored the welcome screen.

### URL parsing improvement — 30 December 2026

A user pasted `https://github.com/quoppagames/escape.quoppa.xyz/issues`; the initial validator rejected the suffix. The parser now extracts the first two GitHub path segments and accepts repository subpages. Three regression tests cover issue-list/issue URLs, unsafe and incomplete URLs, and the actual UI submission path.

### Contributor personalisation verification — 30 December 2026

- In desktop Chrome, setting React/TypeScript and Frontend put sample issue #21 first (Fit 13, base 3 + profile 10). Setting Python and Documentation then placed sample issue #12 first (Fit 12).
- On the live `quoppagames/escape.quoppa.xyz` repository with 10 issues, the Beginner profile ranked issue #4 first (Fit 12), while the Advanced profile ranked issue #10 first (Fit 8). Reset restored general ranking.

### Live browser verification — 30 December 2026

- Public OLake Go API request succeeded: a direct request returned 100 items (54 issues and 46 pull requests). A subsequent browser request loaded 53 issues, reflecting a different live snapshot.
- Browser summary displayed 38 unassigned issues and 12 issues with starter/help labels; default filters returned 38, and adding the starter/help filter returned two.
- Searching `state.go` returned issue [#659](https://github.com/datazip-inc/olake-go/issues/659).
- Clicking Build checklist generated an issue-specific plan; clicking Download checklist triggered a successful browser download.
- Desktop layout was visually inspected. Mobile rendering, large-repository pagination and end-user rate-limit behavior were not live-tested. The current interface intentionally loads at most 100 open items before excluding pull requests.

Iteration: the initial sample shortlist still included an issue marked `needs triage`; we added a default-on filter to hide blocked/triage issues while allowing users to inspect them.

## Source files

- `index.html`: self-contained runnable and deployable HTML file.
- `core.js`: pure scoring and filtering logic.
- `template.html`: UI source containing the `/*CORE*/` placeholder.
- `build.py`: regenerates the runnable HTML.
- `test.cjs` and `ui-test.cjs`: dependency-free tests.

To deploy on GitHub Pages, upload the files to a new repository, enable Pages from the main branch/root, and open the published URL. The project may also be submitted using the repository link alone. Capture a real screenshot of the Codex conversation before submitting; it is not included in this archive.

## SWoC submission description

RepoScout helps new open-source contributors reduce the manual effort of finding their first issue. It reads public GitHub issues, surfaces transparent signals such as beginner labels, assignment and recent activity, and generates a contribution checklist. I built a small prototype with Codex, tested it on a realistic fictional issue dataset and improved it by filtering out blocked and triage issues by default, accepting copied issue URLs, and adding optional personalised matching verified with multiple profiles.
