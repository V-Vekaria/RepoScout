# RepoScout

Find a GitHub issue that fits your skills and check whether someone is already working on it.

**[Open RepoScout](https://v-vekaria.github.io/RepoScout/) · [30-second tour](https://v-vekaria.github.io/RepoScout/#tour) · [Try four issues](https://v-vekaria.github.io/RepoScout/#replay) · [Test results](docs/verification.md)**

Paste a public repo or issue URL. No account, installation or API key required. Your preferences stay in your browser.

> **A real example**  
> [OpenTelemetry Explorer #636](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/636) appeared unassigned with a help wanted label. The description asked readers to leave the discussion unassigned. RepoScout flagged **Do not claim** and linked back to the issue. [See why](https://v-vekaria.github.io/RepoScout/#tour).

## Pick a starting point

| If you have… | Try this |
| --- | --- |
| A project | Paste `owner/repository`, a GitHub URL or an issue-list link. |
| One issue | Paste `owner/repository#123` or the issue URL. RepoScout checks the number even if the issue is closed or hidden by filters. |
| A language or skill | Choose **Find a project**. The optional language goes to GitHub. Your skill and interest preferences run locally. |
| A programme or team | Use **Compare repos** for up to eight public repositories. Copy a link that contains only their names. Recipients review the list before loading it and apply their own preferences. [Open an example list](https://v-vekaria.github.io/RepoScout/#repos=v-vekaria%2Freposcout%2Cvib3withsimran%2Fai-context-companion). |
| A few minutes to practise | [Try the offline demo](https://v-vekaria.github.io/RepoScout/#demo), build a checklist and copy or download it as Markdown. |

## Why the same four issues can appear

In **My profile**, enter skills yourself or open **Suggest skills from GitHub**. **Find languages** sends the username to GitHub and shows language suggestions with example projects. Choose only languages you want to use. The app never saves the username or guesses your experience.

**Rank all** keeps issues that pass your search and status filters. Changing your profile adjusts the score. **Matching only** narrows the set to your chosen experience, interest and at least one listed skill. Leave any preference empty to skip it. Recently updated changes the ordering while preserving filters.

In the [four-issue replay](https://v-vekaria.github.io/RepoScout/#replay), select **Advanced** and **Frontend**. Rank all shows four issues. Matching only shows zero because two issues are intermediate and two have no stated difficulty. **Include unknown difficulty** reveals #25 alone. Open **View snapshot** to see the related pull request. This dated training example is separate from current GitHub data.

## What a recommendation means

- **Fit** is a points total. Open **Why this score?** for the breakdown. Tied cards show activity and comment counts. In Best fit, warnings that put work on hold come last, then ties are ordered by the latest update and issue number.
- **Possible dependency** means you should check a prerequisite before starting. RepoScout compares the issues you loaded, including assigned ones, and checks the source issue when you open the report. A matching field name is a clue, and some dependencies will be missed.
- **My GitHub username** is optional. Enter it to recognise your assignments in this tab. Turn off **Unassigned only** to see them. Your username stays local and clears on reload. The separate language lookup sends a username to GitHub only on request.
- **Check SWoC 2027 labels** highlights missing or conflicting issue labels. Check the actual pull request with the [programme tools](https://www.swoc.in/tools) before expecting points.
- **Availability** is separate. An unassigned issue can be blocked, under discussion or partly addressed by an existing pull request. Choose **Check issue** to read the evidence. RepoScout also checks for archived or disabled projects and disabled issue trackers. The last push date gives context about activity. It cannot tell you when a maintainer will reply.
- **Next step** may be to wait, compare a pull request, verify the guide or ask for assignment. The app prepares a report or checklist. It never posts a comment, requests an assignment or runs commands from an issue.
- **Find files and setup** checks filenames mentioned in an issue and links to matching files, setup and test sections at a specific revision. It is optional on live checklists and PR overlap reports. The same links appear in your Markdown export.
- **Saved** keeps up to 60 bookmarks on this device. Reopening the list reads issue state in groups of six. Recheck the discussion before acting. Resetting your profile and removing bookmarks are separate actions.
- **Share issues** in Saved lets organisers select up to eight bookmarks across projects. Copy a shortlist link or Markdown with the original GitHub links. Each recipient can review the issue IDs before loading current status and applying their own filters.
- **Change alerts** are optional in Saved. Select **Watch** on up to three issues. This tab checks them every 15 minutes while Saved is visible. Open the issue from the alert to check recent discussion and claims. Refreshing the list or leaving Saved stops monitoring.

[How scoring, project rules and privacy work](docs/how-it-works.md) · [What we verified](docs/verification.md)

## Run locally

Open the self-contained [index.html](index.html) in a modern browser. Once the file is downloaded, the demo, replay and tour work offline. Public GitHub lookups need a connection. If you prefer a local server, run `python3 -m http.server 8000 --bind 127.0.0.1` in this directory.

To edit the source, use Node.js 22 or newer and Python 3. No package installation is needed.

```sh
python3 build.py
node --test test.cjs checks.test.cjs ui-test.cjs
git diff --exit-code -- index.html
```

The last command checks that the generated file matches the version staged in Git. Include the rebuilt file with changes to the browser source.

## Help improve RepoScout

[Report a wrong recommendation](https://github.com/V-Vekaria/RepoScout/issues/new/choose) with a public issue link, expected action and evidence. You can also [browse first contributions](https://github.com/V-Vekaria/RepoScout/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22).

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md).

## Licence

RepoScout's original software and documentation are available under the [MIT License](LICENSE). Public issue references, repository names, linked content and data retrieved from GitHub remain subject to their respective rights and terms. The licence does not grant rights to third-party material.

RepoScout started as a SWoC onboarding project built with Codex. The [original prototype](https://github.com/V-Vekaria/RepoScout/tree/2c1240c45c57c6182128e845f51a2c85a9087d99) is preserved in Git history.
