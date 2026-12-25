FROM docker.io/jenkins/jenkins:2.580.3-lts-jdk25
# A local repository is only for this lab. A real project uses a Git server.
ENV JAVA_OPTS="-Djenkins.install.runSetupWizard=false -Dhudson.plugins.git.GitSCM.ALLOW_LOCAL_CHECKOUT=true -Xmx768m"
ENV CASC_JENKINS_CONFIG=/usr/share/jenkins/ref/jenkins.yaml
COPY controller/plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt
COPY controller/jenkins.yaml /usr/share/jenkins/ref/jenkins.yaml
COPY controller/agent-secret.groovy /usr/share/jenkins/ref/init.groovy.d/agent-secret.groovy
COPY --chown=jenkins shop /srv/source/shop
COPY --chown=jenkins library /srv/source/library
COPY --chown=jenkins controller/repositories.sh /srv/source/repositories.sh
USER root
RUN mkdir -p /srv/git /agent && chown jenkins /srv/git /agent
USER jenkins
RUN bash /srv/source/repositories.sh
