# Jenkins cheatsheet

Syntax and commands by situation. The modules explain the reasons.

## 1. A pipeline with the useful parts

```groovy
pipeline {
  agent none
  options {
    timeout(time: 30, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20'))
    skipStagesAfterUnstable()
  }
  stages {
    stage('Test') {
      agent { label 'linux' }
      steps { sh './build.sh test' }
      post { always { junit testResults: 'reports/*.xml', allowEmptyResults: true } }
    }
    stage('Deploy') {
      when {
        beforeOptions true // before the lock and the agent
        branch 'main'
      }
      options { lock(resource: 'deploy-production', inversePrecedence: true) }
      agent { label 'linux' }
      steps {
        milestone 1
        sh './deploy.sh'
      }
    }
  }
}
```

## 2. Steps

| Goal | Step |
| :-- | :-- |
| Output of a command | `sh(script: 'git describe', returnStdout: true).trim()` |
| Code without a failure | `sh(script: './check.sh', returnStatus: true)` |
| Files to another agent | `stash name: 'x', includes: 'dist/**'` → `unstash 'x'` |
| Results that stay | `archiveArtifacts artifacts: 'dist/**', fingerprint: true` |
| Continue after a failure | `catchError(buildResult: 'UNSTABLE', stageResult: 'FAILURE') { … }` |
| Secret | `withCredentials([string(credentialsId: 'id', variable: 'TOKEN')]) { … }` |
| Wait for a person | `input` in a stage without an agent, with `timeout` |

## 3. Rules that prevent accidents

| Rule | Reason |
| :-- | :-- |
| Single quotes around commands with variables | Groovy puts no value into the command; inside, write `"$VAR"` |
| `milestone` as the first step inside of `lock` | No older version after a newer one |
| `junit` in `post { always }` | The report also exists after a failure |
| One section per line | Groovy reads two on one line as a chain |
| Only text, numbers, lists and maps in variables | The program is saved at each step |
| 0 executors on the built-in node | A build cannot read the secrets of the controller |

## 4. Results

| Result      | Meaning                                  |
| :---------- | :--------------------------------------- |
| `SUCCESS`   | All good                                 |
| `UNSTABLE`  | Built, but tests failed                  |
| `FAILURE`   | A step failed                            |
| `NOT_BUILT` | Cancelled by a milestone, or not started |
| `ABORTED`   | Stopped by a person or a time limit      |

## 5. API

| Goal                | Request                                                                |
| :------------------ | :--------------------------------------------------------------------- |
| Start               | `POST /job/shop/job/main/build`                                        |
| Start with values   | `POST /job/x/buildWithParameters`                                      |
| Result              | `GET /job/x/42/api/json?tree=result,inProgress`                        |
| Log                 | `GET /job/x/42/consoleText`                                            |
| Check a Jenkinsfile | `POST /pipeline-model-converter/validate` with the field `jenkinsfile` |

A branch with a slash is encoded twice in the address: `feature%252Fprice`.

## 6. Errors and their reasons

| Message | Look at |
| :-- | :-- |
| `NotSerializableException` | A variable with a `Matcher` or a stream over a step |
| `Scripts not permitted to use …` | The sandbox; do not approve without reading |
| `Attempted to execute a step that requires a node context` | A step without an agent |
| `Still waiting to schedule task` | Label, free executors, agent offline |
| `No valid crumb was included in the request` | Use an API token |
| `expected to call … but wound up catching …` | A step inside of a `@NonCPS` method |

## 7. Operation

| Goal | Command |
| :-- | :-- |
| Install plugins into an image | `jenkins-plugin-cli --plugin-file plugins.txt` |
| Find newer plugins | `jenkins-plugin-cli --plugin-file plugins.txt --available-updates --no-download` |
| Largest jobs | `find "$JENKINS_HOME/jobs" -type d -name builds -prune -exec du -sh {} + \| sort -h` |
| Stop in an orderly way | Manage Jenkins → Prepare for Shutdown, wait for the builds, then stop the service |
