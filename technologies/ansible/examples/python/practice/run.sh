#!/bin/bash
# Runs inside the container: applies each solution twice and checks the end state.
set -euo pipefail
dnf -y -q install python3-pip python3-libdnf5 tar diffutils >/dev/null
pip install -q --root-user-action=ignore ansible-core==2.22.1
cp -r /practice /work && cd /work
ansible-galaxy collection install -r requirements.yml >/dev/null
export ANSIBLE_INVENTORY=inventory.yml ANSIBLE_NOCOLOR=1
for solution in solutions/*.yml; do
  name=$(basename "$solution" .yml)
  ansible-playbook "$solution" > first.log 2>&1 || { echo "$name: failed"; tail -30 first.log; continue; }
  ansible-playbook "$solution" > second.log 2>&1
  if ! grep -q 'changed=0 ' second.log; then echo "$name: not idempotent"; tail -20 second.log; continue; fi
  if ansible-playbook "verify/$name.yml" > verify.log 2>&1; then echo "$name: ok"; else echo "$name: wrong end state"; tail -20 verify.log; fi
done
# Two hashes without a salt and two with a fixed one.
hashes() { for _ in 1 2; do ansible localhost -m ansible.builtin.debug -a "msg={{ 'example' | password_hash('sha512'$1) }}" 2> /dev/null; done | grep -o '\$6\$[^"]*' | sort -u | wc -l; }
echo "password hashes: $(hashes "") random, $(hashes ", 'examplesalt'") with a salt"
