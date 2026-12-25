package jenkinstrack

import com.lesfurets.jenkins.unit.MethodCall
import com.lesfurets.jenkins.unit.declarative.DeclarativePipelineTest
import com.lesfurets.jenkins.unit.global.lib.LibraryConfiguration.library
import com.lesfurets.jenkins.unit.global.lib.ProjectSource.projectSource
import groovy.lang.Closure

import java.nio.file.{Files, Path}
import scala.jdk.CollectionConverters.*

/** Runs a Jenkinsfile without a server. Steps are recorded and do nothing. */
class PipelineLab(branch: String, failing: String = "nothing") extends DeclarativePipelineTest:

  private val live =
    Seq("live", "../live", "examples/live").map(Path.of(_)).find(Files.isDirectory(_)).get

  setUp()
  addEnvVar("BRANCH_NAME", branch)
  addEnvVar("BUILD_NUMBER", "7")
  for name <- Seq("stash", "milestone", "archiveArtifacts") do
    getHelper.registerAllowedMethod(name, java.util.List.of(classOf[java.util.Map[?, ?]]))
  getHelper.registerAllowedMethod("unstash", java.util.List.of(classOf[String]))
  getHelper.registerAllowedMethod(
    "lock",
    java.util.List.of(classOf[java.util.Map[?, ?]], classOf[Closure[?]])
  )
  getHelper.addShMock(failing, "", 1)
  getHelper.registerSharedLibrary(
    library()
      .name("shop-library")
      .defaultVersion("main")
      .allowOverride(true)
      .`implicit`(false)
      .targetPath(live.resolve("library").toString)
      .retriever(projectSource(live.resolve("library").toString))
      .build()
  )

  /** Runs the pipeline of the shop. The result is empty when no exception left the pipeline. */
  def run(file: Path = live.resolve("shop/Jenkinsfile")): Option[Throwable] =
    scala.util.Try(runScript(file.toString)).failed.toOption

  def runText(text: String): Option[Throwable] =
    val file = Files.createTempFile("Jenkinsfile", "")
    try
      Files.writeString(file, text)
      run(file)
    finally Files.delete(file)

  def steps: Seq[(String, String)] =
    getHelper.getCallStack.asScala.toSeq.map((call: MethodCall) =>
      call.getMethodName -> call.argsToString
    )

  def shells: Seq[String] = steps.collect { case ("sh", text) => text }
  def names: Seq[String] = steps.map(_._1)
