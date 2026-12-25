# Jenkins: exam format and coverage

## 1. Certifications

The state of the exam Certified Jenkins Engineer of CloudBees could not be confirmed from a primary source on 2026-12-25. The [README](../README.md#certifications--exams) says what was tried. So this track makes no statement about its objectives, and the substitute is the technical interview.

**Exam delta:** none, because no exam fixes a version. The questions are about the LTS line 2.580.

## 2. Coverage

The weights are a decision of this track. Each module has five questions of 60, which is 8.3 % each.

| Domain | Module | Questions | Status |
| :-- | :-- | :-- | :-- |
| Controller, agents and builds | [01](../modules/01-controller-agents-and-builds.md) | Q-JENKINS-001 to Q-JENKINS-005 | ✅ |
| The declarative pipeline | [02](../modules/02-declarative-pipeline.md) | Q-JENKINS-006 to Q-JENKINS-010 | ✅ |
| Conditions, parallel stages and matrix | [03](../modules/03-conditions-parallel-and-matrix.md) | Q-JENKINS-011 to Q-JENKINS-015 | ✅ |
| Agents, workspaces and files | [04](../modules/04-agents-workspaces-and-files.md) | Q-JENKINS-016 to Q-JENKINS-020 | ✅ |
| Multibranch projects and triggers | [05](../modules/05-multibranch-and-triggers.md) | Q-JENKINS-021 to Q-JENKINS-025 | ✅ |
| Credentials and secrets | [06](../modules/06-credentials-and-secrets.md) | Q-JENKINS-026 to Q-JENKINS-030 | ✅ |
| Shared libraries and tests | [07](../modules/07-shared-libraries-and-tests.md) | Q-JENKINS-031 to Q-JENKINS-035 | ✅ |
| Groovy, saved programs and the sandbox | [08](../modules/08-groovy-cps-and-the-sandbox.md) | Q-JENKINS-036 to Q-JENKINS-040 | ✅ |
| Safe deployments | [09](../modules/09-safe-deployments.md) | Q-JENKINS-041 to Q-JENKINS-045 | ✅ |
| Configuration as code and plugins | [10](../modules/10-configuration-as-code-and-plugins.md) | Q-JENKINS-046 to Q-JENKINS-050 | ✅ |
| Security | [11](../modules/11-security.md) | Q-JENKINS-051 to Q-JENKINS-055 | ✅ |
| Operation and upgrades | [12](../modules/12-operation-and-upgrades.md) | Q-JENKINS-056 to Q-JENKINS-060 | ✅ |

## 3. Mock exam

The [question bank](interview.md#mock-exam) ends with a mock: 36 questions in 60 minutes, three from each module, with a key.

## 4. Practice

Interviewers often show a pipeline with errors. Take the [Jenkinsfile of the shop](../examples/live/shop/Jenkinsfile), remove one protection, such as the condition or the milestone, and say which test fails before you run it.
