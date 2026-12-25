# Review: technologies/backstage

## Findings of the author's own checks

| Finding | Resolution |
| :-- | :-- |
| The refused request of the scorecard plugin had no answer. The router of Express 4 does not notice a rejected promise | The plugin uses `express-promise-router`. A test checks the status 403, and Module 08 has the study case |
| Two tests of the portal passed after 3 ms and proved nothing: one waited for the absence of an entity that had never appeared, the other found the old entity | The first one now sees the entity before its removal. The second one waits for a new `uid` |
| The answer to a deletion comes before the change is visible. For about half a second, the API still shows the entity | The test waits, and Module 01 has an expert case |
| A location that comes from a repository did not read a file of the server. The author first took this for an error in the test | It is a protection of the catalog. An own test, Module 04 §3 and an expert case cover it |
| Three negative tests of the catalog looked at the result before the next round of processing | Each one has its own marker entity and waits for one more round |
| `createMockActionContext` and the mocks with `.mock()` need Jest | The tests use a small context of their own. Module 08 names the limit |
| TechDocs changes paths to lower case by itself, unlike the first text of an expert case | The case now names the old option that switches this off |
| Questions about React asked for things that Module 09 did not teach | Module 09 §3 explains state, effects and the components |

## Limits of the checks

- The frontend plugin runs in a real app with jsdom and not in a browser. The look was not checked.
- OpenID Connect, the image, Kubernetes and tools for assistants follow the documentation and were not run.
- The model of the removal follows the behaviour of the catalog. It is not its code, which uses recursive queries.

## Sources of the texts

The author wrote all texts and questions. No cheap model drafted anything, because the weekly limit of OpenCode Go was used up on 2026-12-25.

## Preliminary reading by Haiku (2026-12-25)

The operator asked to work on the open points with Haiku until the second gate is available. Two Haiku readers went through all modules and the questions. The author checked each finding with a source or a run. This is **not** the second gate, because Haiku is from the same model family as the author.

| Confirmed finding | Correction |
| :-- | :-- |
| Module 02 and Q-CBA-008 said that the linter refuses a backend import in the frontend | The rule `no-mixed-plugin-imports` only warns. `--max-warnings 0` makes it an error |
| Module 05 named `scaffolder.taskRecovery` without `enabled` | The full key, and what happens to the interrupted step |
| Module 10 used the deprecated resolver `usernameMatchingUserEntityName` | `userIdMatchingUserEntityAnnotation`, and the change of the OpenID tokens in 1.58 |
| The policy in Module 10 left out the branch for `scorecard.refresh` | The text shows the whole policy |
| Module 12 asked for one release for all packages | The text follows the official skew policy |
| An expert case of Module 07 cited a test that does not show a late provider | Marked as non-executable |

Rejected: the doubts about embedded PostgreSQL, webhook secrets, the list of MkDocs plugins and Zensical. The release notes of 1.55 to 1.58 confirm them.

**Trial with search, TechDocs and two replicas:** a Haiku agent ran a real 1.58 backend, then two of them on one PostgreSQL. Results are filtered for each user, and a document without `authorization` is visible to all. TechDocs serves built pages and answers 404 for an entity that the user cannot see. Both replicas show the same catalog. A replica does not find documentation on the disk of the other one, and one of them once answered with `MissingIndexError`. Module 11 now describes both cases.

## Second gate: Sonnet (2026-12-25)

The operator decided to use Sonnet as the second gate of this track, because the Ember council was not available. Sonnet is from the same model family as the author, so this reading is less independent than Ember or Neon. The author checked each finding in the sources or with a run.

| Confirmed finding | Correction |
| :-- | :-- |
| No text named `permission.enabled`, without which a policy is ignored | Module 10 and the cheatsheet name it |
| Module 10 said that a service without a user may only read | The policy is never asked for a service. Only `accessRestrictions` limit it |
| The policy let every user remove a location with all its entities | Only the platform team creates and removes locations, with an own test |
| Module 04 said that the entities of a renamed provider stay | The catalog removes them at the next start by default |
| The correction of the resolver spoke of the number of the account | It is the node id, a text |
| Module 06 asked only for `authorization` in a collator | It also needs `visibilityPermission` |
| Module 05 did not say that the workspace is lost after a crash | It names `workspaceProvider` |
| Module 08 said that a rejected promise can end the process | Backstage logs it, and the request hangs |
| Module 10 took `GET` as enough for a proxy with a fixed token | Each user can still read everything that the token can |

The first verdict was FAIL. All confirmed findings are corrected. Sonnet did not read the corrected texts again.

## Second gate: Antigravity Neon (2026-12-25)

Neon (medium effort) had quota again and read the track without tools, in parts. The author checked the disputed findings in the installed packages and with a temporary test, and corrected about 50 places. The most important ones:

| Confirmed finding | Correction |
| :-- | :-- |
| A module without its plugin does not always stop the start | Only when it needs an extension point; shown with a test |
| The catalog service needs no mock to start | Module 07 says what happens instead |
| Module 11 said that all replicas fail their readiness without connections | The readiness does not ask the database |
| A check with a token for machines would find the login circle | It needs a test user in a browser |
| `builder: external` was taken for the storage | `techdocs.publisher.type` is an own setting |
| The external route had no parameters | It names the three of the entity |
| A scheduled task was offered against a blocked thread | It runs in the same thread |
| The order in the tree of extensions was wrong | The entity page hangs on `app/routes`, a card on the overview |

Rejected after a check in the sources: `orphanStrategy` is `delete` by default and `orphanProviderStrategy` exists; an unhandled rejection is logged and does not end the backend; the keys between plugins are in the database by default, so replicas need no common secret; `createApiRef().with`, `title` in `PageBlueprint` and `mockServices.permissions.factory({ result })` exist; the import from the backend in the frontend is a warning. The policy still allows what it does not name; Module 10 now says what this means. Neon then read the corrections as a diff: PASS.

## Open

- The Ember council has not read this track. Sonnet and Neon read it instead.
