// Welcome series copy (emails 01-03). Footer (unsubscribe link and the sender's postal address) is added in index.js.
const POLAR = 'https://buy.polar.sh/polar_cl_v9cd84IMkMjmRdBcn9r6KbVZfihNI0vhrcMof0phqFG';
const GUM16 = 'https://fikriwave7.gumroad.com/l/aks-upgrade-readiness-pack';
const GUM29 = 'https://fikriwave7.gumroad.com/l/tfikh';
const SIG = ['Abdelrhman', 'Runbook Lab', 'https://runbook-lab.pages.dev'];

// A block is a string (paragraph), { ul: [..] } or { code: '..' }. URLs in text are linked automatically in HTML.
export const EMAILS = {
  1: {
    subject: 'Your free DevOps secure-defaults pack',
    blocks: [
      'Hi,',
      'Thanks for signing up. Here is the free pack I said I would send:',
      POLAR,
      'Checkout is on Polar. The pack is free. You can name a price of $0 if it asks.',
      'Inside the zip are four building blocks I use as starting points:',
      { ul: ['a Node.js CI workflow with a workflow linter', 'a hardened S3 Terraform module', 'a hardened Azure Storage Terraform module', 'a hardened Bicep storage account'] },
      'I ran the linters and offline tests listed on the pack page. I did not apply any of it to a live cloud account, so try a plan or what-if in a sandbox first.',
      'If something in the zip is unclear, reply to this email. I will take a look.',
      ...SIG,
    ],
  },
  2: {
    subject: 'One check before you pin a GitHub Action',
    blocks: [
      'Hi,',
      'One practical thing from the free pack, in case you have not opened the zip yet.',
      'A lot of CI files still pin GitHub Actions with a moving tag, like @v4. That is easy to miss. Those tags can be moved later by the action author, so the workflow you tested last week is not always the same workflow that runs in your repository a month from now.',
      'If you have a workflow open, search for uses: lines that end in @v1, @v2, @v3 or @v4. Pin each one to the full commit SHA instead, and leave the tag in a comment so you can still see what you meant.',
      "The pack's workflow folder has a small script that does this rewrite for you. If you already pin SHAs, skip this. You are fine.",
      'I will write again in a few days with one other note. You can unsubscribe at the bottom of this email if you would rather not get it.',
      ...SIG,
    ],
  },
  3: {
    subject: 'If you are planning an AKS upgrade',
    blocks: [
      'Hi,',
      'A short note, then I will get out of your inbox. No pressure.',
      'If you work on Azure Kubernetes Service, I also made two upgrade-readiness downloads. They are file packs, not a service, and you only need them if an AKS upgrade is on your list.',
      'The $16 pack is three offline scanners: removed APIs, workload identity wiring, and node-drain blockers, plus a short run-order guide.',
      GUM16,
      'The $29 kit adds a one-command runner, a GitHub Actions gate, an upgrade-night runbook and checklist, and 12 months of updates.',
      GUM29,
      'I tested both against synthetic fixtures, not against a live cluster, so if you buy one you should still run the scanners on your own manifests before an upgrade night. If that does not match the work you do, ignore the links. The free pack is still yours either way.',
      'You can unsubscribe at the bottom of this email if you would rather not get notes like this.',
      ...SIG,
    ],
  },
};
