# Verification · 31 December 2026

The release targets one decision. Can a contributor spot a relevant issue that is still appropriate to pursue? These checks cover known errors and implementation behaviour. Contributor accuracy, time saved and willingness to pay are unmeasured.

## Reproduce the four-issue case

1. Open the [dated replay](https://v-vekaria.github.io/RepoScout/#replay). Reset the profile if you have saved skills.
2. Select Advanced and Frontend. Rank all shows four issues, with #25 first.
3. Select Matching only. Two issues have Medium labels and two have unknown difficulty, so there are zero exact matches.
4. Include unknown difficulty. Only #25 appears. Change the sort order. The result stays the same.
5. Choose View snapshot. The report links [PR #30](https://github.com/vib3withsimran/AI-Context-Companion/pull/30) and recommends checking for overlap. Changing interest to AI / ML produces zero results in this replay.

The replay uses simplified descriptions and preserves the unassigned state of the original shortlist. Its snapshots show evidence from a later check. Live issue counts and status can change.

## Six issue checks

These public examples motivated the implementation. We evaluated issue state, timeline records and reviewed contribution rules. They are regression cases, not an independent accuracy sample.

| Public issue | Outcome on the test snapshot |
| --- | --- |
| [Companion #25](https://github.com/vib3withsimran/AI-Context-Companion/issues/25) | Check for overlap with [PR #30](https://github.com/vib3withsimran/AI-Context-Companion/pull/30). The expired assignment alone cannot clear a PR. |
| [Companion #192](https://github.com/vib3withsimran/AI-Context-Companion/issues/192) | Assigned. HTML in the reproduction steps and excluded UI work supplied no Frontend bonus. |
| [Companion #191](https://github.com/vib3withsimran/AI-Context-Companion/issues/191) | Check eligibility and request assignment if permitted. Medium took precedence over the starter label. |
| [Companion #11](https://github.com/vib3withsimran/AI-Context-Companion/issues/11) | Awaiting approval. The required label was absent. |
| [Explorer #636](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/636) | Do not claim. The description explicitly asks people to leave it unassigned. |
| [Zulip #31150](https://github.com/zulip/zulip/issues/31150) | In progress despite an empty assignee field. |

## Scoring sensitivity

We compared the [earlier scoring code](https://github.com/V-Vekaria/RepoScout/blob/2c1240c45c57c6182128e845f51a2c85a9087d99/core.js) against the [current code](../core.js). For each [public issue](https://github.com/vib3withsimran/AI-Context-Companion/issues), select Backend as the only preference and test whether removing the word API from the repeated key-removal checklist changes the interest bonus. Only the in-memory input changes.

| Sample | Earlier scorer | Current scorer |
| --- | ---: | ---: |
| 31 open issues, including assigned, receiving a Backend bonus | 18 | 5 |
| Of those, bonuses lost when the checklist phrase changed | 10 | 0 |
| Previously identified checklist-sensitive cases, tested separately | 12 of 12 | 0 of 12 |

The historical set comprised issues 145, 147, 161, 168, 169, 170, 173, 175, 182, 183, 191 and 192. Two had closed since the earlier sample. We treated all twelve as open for the scoring comparison only. This test measures sensitivity to a template phrase. It does not establish the correct category for every issue.

## Independent repository checks

We retrieved ten recently updated open issues per repository with GitHub issue search. In the order below, we rotated six profiles across the 60 records without restarting the rotation between repositories. The profiles were Beginner + Documentation, Intermediate + Frontend, Advanced + Backend, Testing, Python or TypeScript, and DevOps.

| Repository | Issue numbers in test order |
| --- | --- |
| [VS Code](https://github.com/microsoft/vscode/issues) | 355177, 355176, 355175, 355173, 355170, 355172, 288027, 355171, 182560, 202458 |
| [pandas](https://github.com/pandas-dev/pandas/issues) | 72530, 73401, 71476, 60050, 73387, 73398, 73397, 71768, 57660, 59495 |
| [Rust](https://github.com/rust-lang/rust/issues) | 168398, 168397, 168396, 168393, 168016, 168392, 82971, 168181, 168378, 132973 |
| [Kubernetes](https://github.com/kubernetes/kubernetes/issues) | 145548, 138765, 142062, 145543, 145541, 145538, 55722, 145540, 145539, 21657 |
| [Next.js](https://github.com/vercel/next.js/issues) | 102959, 92767, 104016, 104012, 102079, 103767, 100179, 103967, 63201, 103952 |
| [Grafana](https://github.com/grafana/grafana/issues) | 141102, 141381, 141174, 141374, 141370, 112165, 90447, 141360, 141357, 132334 |

On 30 December, the default filters excluded 18 assigned issues and 13 more flagged for triage. Of the remaining 29, three met their assigned profile. Each had supporting evidence. The other 26 did not pass Matching only. Unchecked items did not generate claim drafts. This was a mechanical check using issue records. It did not inspect each timeline or independently validate fit labels.

## Repeatable tests

Run `python3 build.py` and `node --test test.cjs checks.test.cjs ui-test.cjs`. The tests use deterministic inputs without contacting GitHub. The [original unit tests](../test.cjs) are joined by [matching and API tests](../checks.test.cjs) and [packaged UI tests](../ui-test.cjs). The latter use DOM doubles. They cannot evaluate layout or actual browser permissions.

The initial [public build](https://github.com/V-Vekaria/RepoScout/actions/runs/52842474833) was tested in Chrome. Entering `V-Vekaria/RepoScout` displayed three open tasks. Beginner + Frontend narrowed the list to [#3](https://github.com/V-Vekaria/RepoScout/issues/3). Check issue linked the current project guide and the Markdown download completed. The [two-project link](https://v-vekaria.github.io/RepoScout/#repos=v-vekaria%2Freposcout%2Cvib3withsimran%2Fai-context-companion) asked for review before loading. Public issue counts can change.

Testing also caught truncated mobile prompts, an incorrect match count after including unknown difficulty, and lost keyboard focus after a live check replaced a card. The corrections shorten mobile prompts, count the visible matches and restore focus by repository and issue number. That release included 51 tests. Repeat the browser checks at desktop, 390 px and 320 px widths before changing the layout or request flow.

## Claim and policy follow-up

The claim and policy update brought the suite to 63 tests. The [previous version](https://github.com/V-Vekaria/RepoScout/blob/514e93163ea2c1564129a061d47bdf8f63fc5225/readiness.js) flagged two of six hand-written self-claim comments. The updated parser flags all six. These are regression tests for phrases used in development, not an estimate of accuracy on unfamiliar issues. The suite also checks withdrawals, instructions in code examples, negation, unrelated work and project rules at different guide revisions.

Four public examples checked in Chrome on 30 December 2026 illustrate the different outcomes. The reports depend on current issue data and may change.

| Issue | Evidence and outcome |
| --- | --- |
| [Layer5 #4809](https://github.com/layer5io/layer5/issues/4809) | A [contributor comment](https://github.com/layer5io/layer5/issues/4809#issuecomment-8179705390) requested assignment. The report linked the possible claim. |
| [TypeScript #66123](https://github.com/microsoft/TypeScript/issues/66123) | No milestone. The report explained the requirement and offered no assignment draft. |
| [CircuitVerse #8654](https://github.com/CircuitVerse/CircuitVerse/issues/8654) | Pending triage. The report put work on hold. |
| [RepoScout #3](https://github.com/V-Vekaria/RepoScout/issues/3) | The checklist directed the contributor to propose an approach and wait for maintainer confirmation. |

## Availability checks · 31 December

The [prior rules](https://github.com/V-Vekaria/RepoScout/blob/580a61a31dc5dfdd1346cda37e98fa7942e5c9b5/core.js) missed the reversed label `triage-needed` in the saved VS Code 355171 record above. Rerunning the same 60 records now excludes 18 assigned issues and 14 more pending triage. Of the remaining 28, the same three meet the profile filters. The sample informed this fix and is now regression data.

The [API tests](../checks.test.cjs) simulate projects that are archived, disabled, missing metadata or have Issues switched off. They verify that a high match never produces a claim in those cases. The [packaged tests](../ui-test.cjs) check cached reports, retries, the Markdown export and suggestions across projects. The [GitHub settings](https://docs.github.com/en/rest/repos/repos#get-a-repository) are read only when checking a specific issue.

In Chrome, a live issue check on RepoScout showed the proposal rule and repository push date. The Markdown included two file links and two setup headings pinned to the checked revision. Two local examples used simulated GitHub responses. At 390 px the archived repository produced a report. At 320 px a temporary delay kept the original claim link. Neither report offered a suggested comment or required horizontal scrolling.

## What remains to validate

A fair comparison with [GitHub issue search](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests) needs independent reviewers who label both relevance and the correct next step, and timed tasks with contributors. A useful improvement would reduce time to a correct decision without increasing mistakes. If it fails that test, narrow the product to the checks that helped. There is no measured competitive advantage or paid pilot yet.
