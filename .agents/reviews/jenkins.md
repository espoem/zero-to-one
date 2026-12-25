# Review: technologies/jenkins

## Findings of the author's own checks

| Finding | Resolution |
| :-- | :-- |
| The author expected that the Base64 form of a secret is readable in the log. The live test showed that Jenkins masks it too | The test and Module 06 §3 now say that Base64 is masked and that another form (reversed) is readable |
| Module 01 said that a global `timeout` includes the waiting time for an agent. The handbook says that this is true only for an agent in a stage | Modules 01 and 02 and a question state both cases |
| `when { … } steps { … }` on one line is read as a chain of calls and fails | A test, an expert case and a rule in the cheatsheet |
| A test ignored the exception of the pipeline and showed only an empty list | The test now checks that no exception was thrown |
| The page of the CloudBees exam redirects to the home page, and the study guide is not found | The README says that the state could not be confirmed. The question bank has the interview format |
| `proof-check` did not know tests in Scala, so a module could not cite them | The checker reads titles of munit tests. A test that is ignored, commented or can skip itself is refused, and `tools/proof-check/check.test.mjs` covers these cases |

## Limits of the checks

- The simulated pipeline does not save objects and has no sandbox. The live tests cover both.
- The model `deploy-gate.ts` follows the documented behaviour of `lock` and `milestone`. It is not the code of the plugins. The live test shows the cancelled older build with real milestones, without a lock.
- The parts about Kubernetes agents, Docker agents, and single sign-on follow the documentation and were not run.

## Sources of the texts

The author wrote all texts and questions. No cheap model drafted anything, because the weekly limit of OpenCode Go was used up on 2026-12-25.

## Preliminary reading by Haiku (2026-12-25)

The operator asked to work on the open points with Haiku until the second gate is available. Two Haiku readers went through all modules and the questions. The author checked each finding with a source or a run. This is **not** the second gate, because Haiku is from the same model family as the author.

| Confirmed finding | Correction |
| :-- | :-- |
| Module 02 named a missing method as the signal of two sections on one line | This is the message of the simulator. A real controller says `Expected a symbol` and `Unknown stage section` |
| Module 04 and the cheatsheet named the wrong message for a step without an agent | The message of a real controller |
| Module 08 listed `sort` among the methods that work | A real build returned `-1` and stayed green. The text and Case 1 say so |
| Module 09 asked for the same lock in the job for going back, but the example had none | The example takes the lock |
| Q-JENKINS-009 asked about the `post` of a stage, and its test uses the one of the pipeline | The question asks about the pipeline |
| Module 12 called a credential without its key unreadable | See the trial below |

Rejected: `milestone 1` with a fixed number, shell quotes in the masking, the state of Blue Ocean, and the right of administrators to answer a question. The sources of the plugins and the update center confirm the texts. The short form of `branchSources` in Module 05 was not checked.

**Trial of the restore:** the image of the lab ran with a job and a credential that were created through the API. A full copy without `workspace`, `caches` and `war` kept the job, the history and the right value. Without `master.key`, or without the whole `secrets/`, the build was green, but the step got 102 characters of encrypted text instead of the value. Without `jobs/`, the job was gone.

## Second gate: Sonnet (2026-12-25)

The operator decided to use Sonnet as the second gate of this track, because the Ember council was not available. Sonnet is from the same model family as the author, so this reading is less independent than Ember or Neon. The author checked each finding in the sources or with a run.

| Confirmed finding | Correction |
| :-- | :-- |
| The question in Module 09 came before the condition of the branch | `beforeOptions true` and a rule about the order |
| Module 06 said that a password `a` turns each `a` into stars | Values below three characters are not masked |
| The trust table in Module 05 did not say that it is only for forks | It does |
| Module 05 said that `params.X` may be empty in the first build | It has the default |
| Module 04 called BuildKit a tool without a daemon | It has one, but not the one of the host |
| Module 12 advised to start a copy with `Prepare for Shutdown` | This is possible only after the start |

Rejected: the date of Java 21. The support policy names 2.479.1, as the text does. The short form of `branchSources` is valid.

The first verdict was FAIL. All confirmed findings are corrected. Sonnet did not read the corrected texts again.

Correction of 2026-12-25: this reading also said that a milestone cancels only some older builds at once, and the author accepted it. The method `getBuildsToCancel` of the plugin shows that the first text was right: all older builds that have not passed the milestone are cancelled. The first text is back.

## Second gate: Antigravity Neon (2026-12-25)

Neon (medium effort) had quota again and read the track without tools, in parts. The author checked the disputed findings in the sources of the plugins and corrected about 55 places. The most important ones:

| Confirmed finding | Correction |
| :-- | :-- |
| Deployments waited for the lock while they held an executor | The lock stands in the `options` of the stage and comes before the agent |
| The configuration in Module 10 had users but no rights, so everybody could do everything | It has an `authorizationStrategy` |
| Module 11 separated production agents with labels only | A Jenkinsfile can name each label; the text asks for a restriction of the agent |
| Module 05 read as if Jenkins held back secrets from foreign pull requests | It says that this is your task |
| A bash script loses `-e`, and `skipDefaultCheckout()` counts for the whole pipeline | Module 02 says both |
| Module 07 protected only the main branch of a trusted library | All branches and tags |
| Module 12 upgraded while pipelines run | Wait until they have finished |

Rejected after a check: Base64 is masked (`Base64SecretPatternFactory`), the message about the missing node context exists, and Java 21 stays at 2.479.1, as the support policy says. The matrix, the options with a lock and `doQuietDown` were not run on a controller. Neon then read the corrections as a diff: FAIL, because a lock in the `options` of a stage was taken before `when`. `beforeOptions true` corrects it, and a third reading of the modules and the cheatsheet gave PASS.

## Open

- The Ember council has not read this track, for the same reason. Sonnet read it instead.
