#!/usr/bin/env bash
# Installs the exact tool versions used for the posts into ./bin (no root needed). Linux x86_64.
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p bin
TF=1.17.2
curl -sSLo /tmp/tf.zip "https://releases.hashicorp.com/terraform/${TF}/terraform_${TF}_linux_amd64.zip"
python3 -c "import zipfile;zipfile.ZipFile('/tmp/tf.zip').extractall('bin')"; chmod +x bin/terraform
curl -sSL -o bin/bicep "https://github.com/Azure/bicep/releases/latest/download/bicep-linux-x64"; chmod +x bin/bicep   # pin a version here when re-testing
AL=1.7.12
curl -sSL "https://github.com/rhysd/actionlint/releases/download/v${AL}/actionlint_${AL}_linux_amd64.tar.gz" | tar xz -C bin actionlint
python3 -m venv venv && ./venv/bin/pip -q install shellcheck-py dnspython pyspf && ln -sf "$PWD/venv/bin/shellcheck" bin/shellcheck
./bin/terraform version | head -1; ./bin/bicep --version; ./bin/actionlint -version | head -1; ./bin/shellcheck --version | sed -n 2p
# Terraform 1.8.5, only for the "older Terraform" check in tf-cross-var-validation (needs to predate 1.9)
mkdir -p bin185; curl -sSLo /tmp/tf185.zip "https://releases.hashicorp.com/terraform/1.8.5/terraform_1.8.5_linux_amd64.zip"
python3 -c "import zipfile;zipfile.ZipFile('/tmp/tf185.zip').extractall('bin185')"; chmod +x bin185/terraform
