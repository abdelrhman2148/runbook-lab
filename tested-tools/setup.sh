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
# kubeconform 0.8.0 for k8s-kubeconform (checksum pinned, same as the CI workflow in the post)
KC=0.8.0
curl -sSfLo /tmp/kc.tgz "https://github.com/yannh/kubeconform/releases/download/v${KC}/kubeconform-linux-amd64.tar.gz"
echo "9bc2bffbf71f261128533edaf912153948b7ff238f9a531ae6d34466ec287883  /tmp/kc.tgz" | sha256sum -c - && tar xzf /tmp/kc.tgz -C bin kubeconform && chmod +x bin/kubeconform
./bin/kubeconform -v
# zizmor 1.33.1 for gha-reusable-secrets (PyPI wheel, free)
./venv/bin/pip -q install zizmor==1.33.1 && ln -sf "$PWD/venv/bin/zizmor" bin/zizmor && ./bin/zizmor --version
# helm 4.3.3 for helm-values-schema (checksum from get.helm.sh and the GitHub release notes, same value)
HELM=4.3.3
curl -sSfLo /tmp/helm.tgz "https://get.helm.sh/helm-v${HELM}-linux-amd64.tar.gz"
echo "6cdf79e68da335e67f615c89c9ff090ff4733dbfef5ee8fd5f93ffbdd7460656  /tmp/helm.tgz" | sha256sum -c - && tar xzf /tmp/helm.tgz -C /tmp linux-amd64/helm && install -m 0755 /tmp/linux-amd64/helm bin/helm
./bin/helm version --short
