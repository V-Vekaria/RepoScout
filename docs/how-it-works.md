# How RepoScout works

A browser reads public information from the [GitHub REST API](https://docs.github.com/en/rest/issues). The app has no account service, token field, hosted database, paid API or tracking script. Matching is rule-based. There is no language model in the request path.

## Data flow

```mermaid
flowchart TD
    A["Repository, issue or list"] --> B["Validate input"]
    B --> C["Read GitHub issues"]
    D["Optional language"] --> E["Search public issues"]
    C --> F["Remove PRs and duplicates"]
    E --> F
    F --> G["Apply status and text filters"]
    H["Local profile"] --> I["Score task evidence"]
    G --> I
    I --> J["Rank or filter"]
    B --> K["Check selected issue"]
    J --> K
    K --> L["Read discussion and PRs"]
    K --> M["Check guide and repository status"]
    L --> N["Decide next action"]
    M --> N
    N --> O["Report or checklist"]
```

| File | Responsibility |
| --- | --- |
| [core.js](../core.js) | Parse URLs, normalise issues, extract evidence, match preferences, build Markdown. |
| [readiness.js](../readiness.js) | Interpret assignment, policy, PRs, claims and explicit restrictions independently of rank. |
| [dependencies.js](../dependencies.js) | Compare loaded issues, then verify likely prerequisites on a live check. |
| [github.js](../github.js) | Read public data, handle timeouts and rate limits, check for missing pages and cache guides and repository status. |
| [sources.js](../sources.js) | Resolve issue mentions to checked repository paths and link to guide sections at a specific commit. |
| [app.js](../app.js) | Manage the screen, filters, local storage, demos, clipboard, downloads and cancellation. |
| [template.html](../template.html), [styles.css](../styles.css) | Accessible page structure and responsive styling. |
| [landscape.js](../landscape.js), [art.js](../art.js) | Draw the welcome artwork and icons locally with Canvas. |
| [build.py](../build.py) | Inline the sources and styles into a single portable HTML file. |

## Find files and setup

On live checklists and PR overlap reports, **Find files and setup** reads the latest public [default branch commit](https://docs.github.com/en/rest/commits/commits#list-commits), the [Git tree](https://docs.github.com/en/rest/git/trees#get-a-tree) at that revision, and up to two documentation [blobs](https://docs.github.com/en/rest/git/blobs#get-a-blob). It does not run code or install the project.

The panel links exact file paths and unique filenames explicitly mentioned in the issue. It skips ambiguous names, symbolic links, URLs, unusual paths and unsupported file types. When GitHub truncates the tree, only exact paths with a directory can be verified. An issue mention may describe an example or old code. Inspect the file before editing.

RepoScout looks for Markdown, plain text and reStructuredText variants of the README and contribution guide at the root, in docs or in .github. It scans up to 256 KiB per file for common English setup and test headings. Sources refer to a commit and line where possible. Reviewing sources adds the links to the Markdown export. An overlap report stays a report so that inspecting files never implies permission to begin. The date is the latest default branch commit date, not a measure of maintainer responsiveness.

This optional action uses up to four public API requests. Complete results with at most 20,000 tree entries can be reused for five minutes, for up to three repositories in this tab. Issue text and profile preferences are never sent by the source lookup.

## Search and matching

**Suggest skills from GitHub** is optional. Only **Find languages** or Enter in the username field sends the handle to [GitHub's public repository list](https://docs.github.com/en/rest/repos/repos#list-repositories-for-a-user). One request reads up to 30 recently pushed repositories owned by the named profile. RepoScout skips forks, mirrors, archived or disabled projects and records without a usable primary language. It groups the results by language, showing up to six suggestions with a count and one example each. These are project counts. They cannot establish individual authorship or proficiency.

The lookup does not change the profile until you choose a language. Equivalent skill names such as JS and JavaScript count once. You can remove an added language in Skills or reset your profile. The handle and results are discarded when the lookup is closed. A manual profile works without this request.

Repository mode requests the most recently updated open items, up to 100 per page, and removes pull requests. **Items examined** includes PRs. Numbers in the UI describe loaded pages. An issue URL also checks the specific number, independently of page position.

Discovery uses [GitHub issue search](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests) for open, unassigned issues in non-archived projects. It excludes linked PRs using GitHub’s search qualifier and looks for at least one of the label variants in [github.js](../github.js), such as good first issue, help wanted and contribution welcome. It has no star threshold. A cross-reference can still surface during the detailed check. Discovery and comparison group results by repository and initially show up to three issues per group. **Load more** requests additional pages when available.

By default, search hides assigned issues and ones marked blocked or in progress. It also hides recognised dependency and pull request dashboards. Both the title and the opening text must match a known inventory format. Package names and PR titles in these lists do not count as skills. Saved and shared issues keep these records visible for review.

**Unassigned only** keeps open issues without an assignee. Text search covers title, description, labels, number and repository name. Eligibility filters run before scoring. With Best fit, visible candidates with a known stop condition move below the other candidates. Recently updated ignores points for ordering.

A tie count compares issues that passed the current filters. In discovery and comparison views it counts issues within each project, including collapsed results. Within each group, equal scores with the same stop status use the latest update first, then higher issue number. Comment counts help you compare the discussions without changing fit.

**My GitHub username** is separate from the optional language lookup. Matching ignores case and accepts a leading @. The input stays in this page until reset or reload. It never enters requests, shared URLs or browser storage. A match tailors the next step, without proving identity or granting permission. If you also authored the only linked open PR in that repository, the report points you to the existing submission. Check the scope if the link is only a mention. The timeline cannot establish review or CI status. A failed check, another person's request, a PR, a restriction or a prerequisite can still put your work on hold.

**Check SWoC 2027 labels** compares the issue labels with SWoC27 and one of Easy, Medium or Hard. Issues tagged SWoC27 show this automatically. The switch also flags missing labels on other issues. The app cannot determine scoring from an issue. The [official PR validator](https://www.swoc.in/tools) checks additional conditions such as the repository, PR labels and dates.

| Signal | Points |
| --- | ---: |
| Starter-friendly label | +4 |
| Help or contribution label | +2 |
| Documentation label | +1 |
| No assignee / assigned | +2 / −5 |
| Updated within 30 days / over 90 days ago | +1 / −2 |
| Description under 80 characters | −1 |
| Blocked, in progress or awaiting triage | −6 |
| Experience matches | +5 |
| Different experience / beginner viewing advanced | −3 / −6 |
| Each matched skill, up to three | +3 |
| Matching interest | +4 |

Explicit experience labels such as Medium take precedence over general starter labels. Unspecified difficulty contributes zero. Skill and interest detection prioritises task titles, labels and requirements, then considers descriptions. An exact **design** label counts as design evidence. A phrase like “design a database” alone does not. Matching skips common forms, quoted text, fenced examples, link destinations and excluded sections. The [evidence rules](../core.js) are English heuristics. Unusual label names, sarcasm, negation and unrelated mentions can still mislead them.

## Checks and their limits

A fresh check fetches the current issue, then reads the [timeline](https://docs.github.com/en/rest/issues/timeline), contribution guide or community profile and [repository metadata](https://docs.github.com/en/rest/repos/repos#get-a-repository) in parallel. These four requests are separate from loading the issue list. A recognised guide, a GitHub dependency summary and potential prerequisites can add up to five more requests. Browsing a list never requests metadata for every result. Reports can be reused for 30 seconds. Guide and status lookups can be reused for five minutes per project. **Recheck now** bypasses these caches.

When GitHub reports a blocker count, the checker reads the first page of [blocking issues](https://docs.github.com/en/rest/issues/issue-dependencies). It also checks up to three likely prerequisites in the same project. It recognises phrases such as “depends on #12” and compares qualified fields with proposed additions in the loaded sample. A shortened name such as `context.entries` for `ReadContext.entries` also requires a shared file reference. Assigned tasks count even if your filters hide them. Opening the report fetches each candidate again and checks that the issue is still open. An incomplete lookup puts the plan on hold. A closed issue alone cannot establish that code shipped.

This comparison can miss work outside the loaded pages, indirect dependencies and unfamiliar phrasing. It can also link unrelated code using the same names. Check the source and ask a maintainer when unsure.

[Archived repositories are read-only](https://docs.github.com/en/repositories/archiving-a-github-repository/archiving-repositories). The app offers a report when a repository is archived, disabled or has GitHub Issues switched off. It warns on other cards from the same project and skips those cards when suggesting another issue. A later verified change clears that warning. The repository link shows the last push date in UTC when available. A push can come from another branch or automation. The date never affects fit or permission to start.

At most 100 timeline events are examined. Missing comments, a truncated response, a changed guide or unverified repository settings prevent a positive eligibility result. An explicit stop can still appear alongside a warning about missing data. If GitHub cannot supply the issue itself, the check ends with a retry option.

The code compares reviewed guide file revisions before using project-specific assignment instructions. The rules refer to these snapshots.

- [AI Context Companion](https://github.com/vib3withsimran/AI-Context-Companion/blob/65108e903a534883e5363afadb76f1b81691f041/CONTRIBUTING.md#L19-L24) requires a ready label and has eligibility conditions.
- [OpenTelemetry Explorer](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/blob/6f751aa438cf42f2991e8542ad8494dacfd9c39d/CONTRIBUTING.md#L39-L45) uses a contribution welcome label.
- [Zulip](https://github.com/zulip/zulip/blob/58e0e8b51864649630a5bbc5d26137645b1ad67f/CONTRIBUTING.md#L400-L407) uses help wanted and a claim bot.
- [CircuitVerse](https://github.com/CircuitVerse/CircuitVerse/blob/c7444b93971ccf2ceb2d2df20ede88afbf02b72e/CONTRIBUTING.md#L18-L46) rules out pending triage and simulator work. For an unclaimed platform task, comment before starting.
- [Layer5](https://github.com/layer5io/layer5/blob/d81fc5793635bac17a8dda9d33c1dc6f216e106b/CONTRIBUTING.md#L46-L66) requires assignment before work begins.
- [TypeScript](https://github.com/microsoft/TypeScript/blob/89f33179f4362995cc4a9d523e49493f52127b31/CONTRIBUTING.md#L11-L25) requires a milestone for a human PR and asks contributors to skip assignment requests. Autonomous agents have separate rules.
- [RepoScout](https://github.com/V-Vekaria/RepoScout/blob/514e93163ea2c1564129a061d47bdf8f63fc5225/CONTRIBUTING.md#L3) asks for a proposal and maintainer confirmation.

A **possible claim** is a reason to check the discussion. It is not an assignment. RepoScout looks for self-assignment commands on their own line, explicit requests and statements about work or a prepared patch. It ignores common code examples and quotes. A withdrawal, unassignment event or named expiration clears only the relevant person's earlier request. Check the source comment before deciding whether to move on. The parser can miss expressions in other languages or mistake discussion for intent.

An update such as “I can’t work on this until Friday” keeps the earlier claim visible. So does a conditional request such as “Please unassign me if I miss the deadline”. A direct “Please unassign me” can clear that person’s earlier claim. When another contributor has already posted one of RepoScout’s suggested comments, the check flags their interest and omits a duplicate draft. Missing comment text or author information prevents a positive recommendation.

Direct requests in the issue or from maintainers to leave a task unassigned take precedence. A `triage-needed` label also puts work on hold. An `automated-triage` label alone does not.

For other projects, the [community profile](https://docs.github.com/en/rest/metrics/community) can identify a standard contribution guide. RepoScout reads one same-repository file at the root, in docs or in .github. When a direct instruction says to comment `/claim` or `/assign`, the report links to that line and can flag a nearby numeric assignment limit. Review the full rule for restrictions. An ambiguous, missing or unreadable instruction falls back to manual review. Pinned project rules always take precedence. The app never posts the command.

When a PR mentions the issue and someone has requested it, review the request and any linked maintainer reply first. A PR explicitly referencing this issue with closing keywords can take priority. Either way, inspect both sources. The timeline may omit relevant work.

## Organising a shortlist

Use **Compare repos** to share whole projects. To suggest particular tasks, bookmark them and open **Saved → Share issues**. Select up to eight items. The picker includes all bookmarks, including ones outside your current filters. No items are selected by default. You can copy a link or a Markdown list of original GitHub URLs with a link back to RepoScout.

Recipients see the exact repository names and issue numbers before any request. **Load shared issues** reads only those items. Closed, blocked and assigned issues stay visible by default. A failed lookup can be retried separately. Each recipient can check a task for claims and related pull requests, apply their own profile and save individual issues. Sharing a list never reserves work.

When you open a downloaded HTML file, **Copy GitHub links** copies direct links to the selected repositories or issues. Markdown also omits the local file path. On a web server, list links keep the app’s host and path and remove URL credentials, query parameters and previous fragments.

## Change alerts

Open Saved and choose **Watch** on up to three individual issues. The selection lives in memory for this view. Each automatic check reads one [public issue](https://docs.github.com/en/rest/issues/issues#get-an-issue) per selection. The timer runs every 15 minutes and skips checks while the tab is hidden, a dialog is open or a list is loading. **Check now** lets you request a check immediately.

Changes to issue state, assignment, locking, labels, comment count or issue text appear in the alert panel. A changed timestamp with no visible difference gets a general update notice. Changes between checks may be missed.

Opening a report while an alert is running waits for that result before showing a cached checklist. An update or failed lookup retires the checklist. During this visit, the issue stays out of **Check another** suggestions until a fresh check. A visible blocker such as a new assignment takes priority. Otherwise **Recheck needed** reminds you of any previous claim or PR warning. Open the issue to recheck discussion, project rules and repository status.

**Stop watching** removes one selection. **Stop all**, leaving Saved, refreshing the list or an API failure ends the session. No system notifications, background service or messaging permissions are involved.

## Data boundaries

Profile preferences and saved issue keys, titles and basic status stay in browser storage. Shared list links include public repository names and, for issue lists, issue numbers in the URL fragment. Shortlists omit titles, rankings, filters, profile details and alert selections. An individual issue report can reveal matched skills and selected preferences. Read it before forwarding.

Public lookups send repository paths, requested issue numbers, search qualifiers and any optional language directly to GitHub. The app omits credentials. [GitHub applies request limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) to anonymous clients, including shared connections. The app shows a retry option when calls fail. Private repositories are unsupported. Profiles are local to a browser origin, so use separate browser profiles on a shared device.

The client boundary in [github.js](../github.js) allows a future service to replace public reads. Hosted accounts, team persistence, billing, background monitoring and automatic assignment are outside this release.
