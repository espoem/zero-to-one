package jenkinstrack

class ShopPipelineTest extends munit.FunSuite:

  test("the main branch deploys inside a lock with a milestone on both sides") {
    val lab = PipelineLab("main")
    assertEquals(lab.run(), None)
    val gate = lab.names.filter(Set("milestone", "lock", "withCredentials"))
    assertEquals(gate, Seq("milestone", "lock", "milestone", "withCredentials"))
  }

  test("a feature branch checks and packages but does not deploy") {
    val lab = PipelineLab("feature/price")
    assertEquals(lab.run(), None)
    assert(lab.shells.contains("./build.sh package"))
    assert(!lab.names.contains("lock"))
  }

  test("a failed test still publishes its report and stops the deployment") {
    val lab = PipelineLab("main", failing = "./build.sh test")
    lab.run()
    assert(lab.names.contains("junit"))
    assert(!lab.names.contains("lock"))
  }

  test("the library refuses an unknown environment before it takes the lock") {
    val lab = PipelineLab("main")
    val error = lab.runText("""
      @Library('shop-library') _
      deployShop environment: 'prod', file: 'x'
    """)
    assert(error.exists(_.toString.contains("unknown environment: prod")), error.toString)
    assert(!lab.names.contains("lock"))
  }

  test("a stage with a condition that is false does not run its steps") {
    val lab = PipelineLab("feature/price")
    val error = lab.runText("""
      pipeline {
        agent any
        stages {
          stage('A') {
            when { not { branch 'main' } }
            steps { sh 'a' }
          }
          stage('B') {
            when { branch 'main' }
            steps { sh 'b' }
          }
        }
      }
    """)
    assertEquals(error, None)
    assertEquals(lab.shells, Seq("a"))
  }

  test("the cleanup section runs after a failed step") {
    val lab = PipelineLab("main", failing = "boom")
    lab.runText("""
      pipeline {
        agent any
        stages { stage('A') { steps { sh 'boom'; sh 'never' } } }
        post { success { echo 'good' } failure { echo 'bad' } cleanup { echo 'clean' } }
      }
    """)
    val messages = lab.steps.collect { case ("echo", text) => text }
    assert(!lab.shells.contains("never"))
    assert(messages.contains("bad") && messages.contains("clean") && !messages.contains("good"))
  }

  test("two sections on one line are read as a chain of calls") {
    val lab = PipelineLab("main")
    val error = lab.runText("""
      pipeline {
        agent any
        stages {
          stage('A') { when { branch 'main' } steps { sh 'a' } }
        }
      }
    """)
    assert(error.exists(_.isInstanceOf[groovy.lang.MissingMethodException]))
  }
