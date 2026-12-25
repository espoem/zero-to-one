import org.example.Release

/** Deploys a file. Only one build at a time, and never an older build after a newer one. */
def call(Map args) {
  def release = new Release(args.environment, env.BUILD_NUMBER as int)
  milestone label: "before ${release.target}"
  lock(resource: "deploy-${release.target}", inversePrecedence: true) {
    milestone label: "deploy ${release.target}"
    withCredentials([string(credentialsId: 'shop-token', variable: 'SHOP_TOKEN')]) {
      withEnv(["RELEASE=${release.label()}", "FILE=${args.file}"]) {
        sh 'mkdir -p "$HOME/deployed" && printf "%s %s\\n" "$RELEASE" "$(cat "$FILE")" >> "$HOME/deployed/log"'
      }
    }
  }
  echo "deployed ${release.label()}"
}
