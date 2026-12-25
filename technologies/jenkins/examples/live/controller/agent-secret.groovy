// Hands the secret of the agent over through a volume that only the two containers share.
import jenkins.model.Jenkins

new File('/agent/secret').text = Jenkins.get().getComputer('linux').jnlpMac
