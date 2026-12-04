// The author's own products. Single source of truth for CTA blocks, the Tools & kits page and the weekly routine.
// RULES (enforced by scripts/prepublish_check.py and the auto-publish gate in PLAN.md):
//  - These are the author's OWN products, not affiliate links. Always labelled as such.
//  - No ratings, testimonials, sales numbers, countdowns or "limited" claims. Prices are copied from the live listing.
//  - `tested` / `notTested` must stay true. If a kit is re-tested or changed, update them from its TEST-LOG.
export interface Product {
  id: string;
  name: string;
  url: string;
  seller: 'polar' | 'apify' | 'gumroad';
  price: string; // human text, as shown on the listing
  free?: boolean;
  summary: string; // one honest sentence
  contents: string[]; // what is inside (short bullets)
  tested: string;
  notTested: string;
  topics: string[]; // used by the routine to match a post to products
}

export const PRODUCTS: Product[] = [
  {
    id: 'secure-defaults-free',
    name: 'Free DevOps Secure Defaults',
    url: 'https://buy.polar.sh/polar_cl_v9cd84IMkMjmRdBcn9r6KbVZfihNI0vhrcMof0phqFG',
    seller: 'polar',
    price: 'Free (name a fair price)',
    free: true,
    summary: 'Four tested building blocks: a Node.js CI workflow with a workflow linter, hardened S3 and Azure Storage Terraform modules, and a hardened Bicep storage account.',
    contents: ['GitHub Actions: Node CI (SHA-pinned, least privilege), workflow lint (actionlint, yamllint, zizmor), Dependabot', 'Terraform: secure S3 bucket (3 offline tests) and Azure storage account (5 offline tests)', 'Bicep: hardened storage module with a strict bicepconfig.json'],
    tested: 'actionlint, yamllint and zizmor on the workflows; terraform fmt, validate and terraform test with mocked providers; bicep build with strict lint rules. Output is in the pack\'s TEST-LOG.txt.',
    notTested: 'Deployment to a real cloud account. Run a plan or what-if in a sandbox first.',
    topics: ['github-actions', 'terraform', 'bicep', 'security', 'ci', 'azure', 'aws'],
  },
  {
    id: 'gha-cicd-pack',
    name: 'GitHub Actions Production CI/CD Pack',
    url: 'https://buy.polar.sh/polar_cl_HYfvjgGcRYKw0Mz9vTli2rKgHoXTzSWGUn6KF23O4fR',
    seller: 'polar',
    price: '$19',
    summary: 'Reusable, linted GitHub Actions workflows for Node, Python, Docker, Terraform, Bicep and security scanning, with AWS and Azure OIDC and no cloud keys.',
    contents: ['8 reusable workflows and example caller workflows', 'Dependabot config and a script to re-pin actions to commit SHAs', 'OIDC setup docs for AWS and Azure and a setup checklist'],
    tested: 'actionlint (with shellcheck), yamllint --strict and zizmor on all workflows; the bash snippets run against fake inputs (9 checks); the linters were also shown to fail on deliberately broken workflows.',
    notTested: 'Running the workflows on GitHub-hosted runners against real cloud accounts. Try each one in a throwaway repo or non-production subscription first.',
    topics: ['github-actions', 'ci', 'cron', 'oidc', 'docker', 'actionlint'],
  },
  {
    id: 'terraform-baseline-pack',
    name: 'Terraform Cloud Baseline: AWS + Azure',
    url: 'https://buy.polar.sh/polar_cl_zTR2f0kRZ37GuoAdOBzLlgBrnXsARmXqoJYP63cSjrX',
    seller: 'polar',
    price: '$29',
    summary: 'Ten secure-by-default Terraform modules for AWS and Azure, two example stacks and two state-bootstrap stacks, with offline tests, TFLint and Checkov clean.',
    contents: ['AWS: S3, network, GitHub OIDC role, budget, account baseline', 'Azure: network, secure storage, Key Vault, Log Analytics, budget', 'Example stacks and remote-state bootstrap for each cloud'],
    tested: 'terraform validate and terraform test (offline, mocked providers), TFLint and Checkov across the kit.',
    notTested: 'A real terraform apply against a cloud account. Run a plan in a sandbox account first.',
    topics: ['terraform', 'aws', 'azure', 'state', 'modules', 'networking', 'subnet'],
  },
  {
    id: 'bicep-landing-zone-starter',
    name: 'Azure Landing Zone Starter (Bicep)',
    url: 'https://buy.polar.sh/polar_cl_8nra2rQWDDyJTdpyYsyehjSrjfedoC3oi8ack0znrIj',
    seller: 'polar',
    price: '$29',
    summary: 'A single-subscription Azure landing zone in plain Bicep: hub and spoke network, central logs, hardened Key Vault and storage, policy guardrails and a cost budget.',
    contents: ['Subscription-scope main.bicep plus seven reusable modules', 'Example dev and prod .bicepparam files', 'bicepconfig.json with key linter rules set to error, and deploy docs'],
    tested: 'bicep build, strict linting, formatting, parameter-file and compiled-property tests, and Checkov.',
    notTested: 'A real deployment or az what-if in an Azure subscription. Use a sandbox subscription first.',
    topics: ['bicep', 'azure', 'networking', 'subnet', 'landing-zone', 'policy'],
  },
  {
    id: 'devops-template-kits-bundle',
    name: 'DevOps Template Kits Bundle',
    url: 'https://buy.polar.sh/polar_cl_SVXXT1mL941r3SKiFE0gzIHFWIN5M9dyVreUM2tmUkr',
    seller: 'polar',
    price: '$59',
    summary: 'The three tested DevOps kits in one download: 8 CI/CD workflows, 10 AWS + Azure Terraform modules with example stacks, and an Azure landing zone in Bicep.',
    contents: ['GitHub Actions Production CI/CD Pack', 'Terraform Cloud Baseline: AWS + Azure', 'Azure Landing Zone Starter (Bicep)'],
    tested: 'Each kit with the checks listed above for that kit.',
    notTested: 'Real cloud deployments and GitHub-hosted runner execution, for all three kits.',
    topics: ['terraform', 'github-actions', 'bicep', 'azure', 'aws'],
  },
  {
    id: 'aks-upgrade-readiness-pack',
    name: 'AKS Upgrade Readiness Pack (3 Agent Skills)',
    url: 'https://fikriwave7.gumroad.com/l/aks-upgrade-readiness-pack',
    seller: 'gumroad',
    price: '$16',
    summary: 'Three offline agent skills for AKS and Kubernetes upgrades: removed APIs, workload identity wiring and node-drain blockers, with one run order.',
    contents: ['Kubernetes Removed API Finder, AKS Workload Identity Manifest Checker and Kubernetes Drain Blocker Finder', 'GUIDE.md for the run order (APIs, then identity, then drain) and a CI example', 'Each skill has its own README, SKILL.md, references and synthetic examples'],
    tested: 'The three bundled example suites, run from the unzipped pack: each dirty fixture exits 1 and each clean fixture exits 0.',
    notTested: 'The scanners were not run against a live cluster. They read files only.',
    topics: ['kubernetes', 'aks', 'upgrade', 'devops', 'sre', 'pdb'],
  },
  {
    id: 'aks-upgrade-readiness-kit',
    name: 'AKS Upgrade Readiness Kit: Scanners, CI Gate and Upgrade-Night Runbook',
    url: 'https://fikriwave7.gumroad.com/l/tfikh',
    seller: 'gumroad',
    price: '$29',
    summary: 'The three scanners plus a one-command runner, a GitHub Actions gate, an upgrade-night runbook and checklist, and 12 months of updates.',
    contents: ['The three scanners and run-all.sh, which runs them in order and returns one exit code', 'A GitHub Actions workflow that fails pull requests that add an upgrade blocker', 'An upgrade-night runbook, a printable checklist, sample repos and 12 months of updates'],
    tested: '32 offline checks covering the scanners, run-all.sh and the workflow scan step against broken and clean sample repos.',
    notTested: 'The upgrade-night runbook commands were not run against a real AKS cluster. Check them against your CLI version first.',
    topics: ['kubernetes', 'aks', 'upgrade', 'devops', 'sre', 'github-actions', 'pdb'],
  },
  {
    id: 'apify-domain-security-audit',

    name: 'Domain Security Audit (Apify Actor)',
    url: 'https://apify.com/brimful_cyperus/domain-security-audit',
    seller: 'apify',
    price: 'Pay per use: $0.005 per domain audited',
    summary: 'Bulk-checks domains for DNS and DNSSEC, SPF, DKIM, DMARC, MTA-STS, the TLS certificate and HTTP security headers, and returns a score, a grade and a fix list for each one.',
    contents: ['SPF with a recursive DNS-lookup count against the limit of 10', 'DMARC, DKIM (common selectors plus your own), MTA-STS, TLS-RPT, BIMI', 'TLS certificate expiry and hostname match, HSTS, CSP and other headers', 'JSON, CSV or Excel export; can be scheduled'],
    tested: 'Unit tests, local runs on mixed inputs (invalid input, non-existent domains, an expired certificate, a hostname mismatch), a 10-domain cloud run and two 192-domain cloud runs.',
    notTested: 'Runs of thousands of domains at once (public DNS-over-HTTPS resolvers may rate-limit). Invalid inputs and domains that do not exist are not charged.',
    topics: ['dns', 'email', 'spf', 'dmarc', 'dkim', 'tls', 'security-headers', 'domain-security'],
  },
];

export const byId = (id: string): Product => {
  const p = PRODUCTS.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown product id "${id}". Valid ids: ${PRODUCTS.map((x) => x.id).join(', ')}`);
  return p;
};
export const productsFor = (ids: string[]): Product[] => ids.map(byId);
export const polarKits = (): Product[] => PRODUCTS.filter((p) => p.seller === 'polar');
export const gumroadKits = (): Product[] => PRODUCTS.filter((p) => p.seller === 'gumroad');
export const checkoutHint = (p: Product): string => {
  if (p.free) return 'a free sample of the paid kits';
  if (p.seller === 'apify') return 'runs on Apify';
  if (p.seller === 'gumroad') return 'one-time purchase on Gumroad';
  return 'one-time purchase on Polar';
};
