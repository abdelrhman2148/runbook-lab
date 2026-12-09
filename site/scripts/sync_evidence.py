#!/usr/bin/env python3
"""Copy tested scripts + recorded outputs from ../tested-tools into public/evidence/<slug>/ and write an index.html.
Run before `npm run build`. Only whitelisted files are copied (never .terraform, state, binaries)."""
import shutil, html, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
TT = ROOT.parent / "tested-tools"
OUT = ROOT / "public" / "evidence"
SETS = {
  "tf-version-constraints": ("tf-version-constraints", ["run.sh", "compare.mjs", "tool-say.mjs", "browser_check.mjs", "oracle/main.go", "oracle/go.mod", "oracle/go.sum", "recorded/*"]),
  "tf-cross-var-validation": ("tf-cross-var-validation", ["run.sh", "a-basic/main.tf", "b-null/main.tf", "b-null-guarded/main.tf", "c-cycle/main.tf", "d-local/main.tf", "e-sensitive/main.tf", "f-two-failing/main.tf", "g-resource-ref/main.tf", "h-precondition/main.tf", "i-check/main.tf", "k-test/main.tf", "k-test/tests/*.tftest.hcl", "recorded/*"]),
  "tf-mock-tests": ("tf-mock-tests", ["run.sh", "module/main.tf", "module/tests/*.tftest.hcl", "demo/*/t.tftest.hcl", "recorded/*"]),
  "bicep-budget": ("bicep-budget", ["run.sh", "ok/main.bicep", "ok/main.bicepparam", "rg/main.bicep", "broken/*.bicep", "fix/*", "recorded/*"]),
  "terraform-state-moves": ("tf-state-moves", ["run.sh", "step1/main.tf", "delete/main.tf", "rename/main.tf", "removed-default.tf", "removed-keep.tf", "recorded/*"]),
  "terraform-moved-blocks": ("tf-moved", ["run.sh", "step1/main.tf", "refactor/main.tf", "refactor/moved.tf", "refactor/modules/app/main.tf", "recorded/*"]),
  "github-actions-actionlint": ("gha-actionlint", ["run.sh", "hook-pre-commit.sh", "bad/.github/workflows/ci.yml", "good/.github/workflows/ci.yml", "custom/.github/workflows/ci.yml", "custom/.github/actionlint.yaml", "recorded/*"]),
  "bicep-optional": ("bicep-optional", ["run.sh", "ok/main.bicep", "broken/main.bicep", "broken/bicepconfig.json", "recorded/*"]),
  "dmarc-rollout": ("dmarc-rollout", ["run.sh", "make_synthetic_reports.py", "parse_reports.py", "check_stages.mjs", "reports/*.xml", "recorded/*"]),
  "security-headers": ("security-headers", ["run.sh", "csp_check.mjs", "negative_control.mjs", "headers_report.mjs", "recorded/*"]),
  "dnssec-probe": ("dnssec-probe", ["run.sh", "probe.py", "test_classify.py", "recorded/*"]),
  "kubeconform-manifests": ("k8s-kubeconform", ["run.sh", "manifests/*.yaml", "ci/*.yml", "media/*", "recorded/*"]),
  "github-actions-reusable-secrets": ("gha-reusable-secrets", ["run.sh", "cases/*/.github/workflows/*.yml", "extras/zizmor.yml", "media/make-media.sh", "recorded/*"]),
  "helm-values-schema": ("helm-values-schema", ["run.sh", "tag-float.yaml", "charts/*/Chart.yaml", "charts/*/values.yaml", "charts/*/values.schema.json", "charts/*/templates/*.yaml", "charts/*/charts/cache/Chart.yaml", "charts/*/charts/cache/values.yaml", "charts/*/charts/cache/values.schema.json", "charts/*/charts/cache/templates/*.yaml", "media/*", "recorded/*"]),
  "spf-limit": ("spf-limit", ["run.sh", "spfcount.py", "pyspf_eval.py", "zone-*.json", "recorded/*"]),
}
shutil.rmtree(OUT, ignore_errors=True)
for slug, (src, pats) in SETS.items():
    base = TT / src
    dest = OUT / slug
    files = []
    for pat in pats:
        for f in sorted(base.glob(pat)):
            if f.is_file():
                rel = f.relative_to(base)
                (dest / rel).parent.mkdir(parents=True, exist_ok=True)
                # .bicep/.tf/.yml served as text: copy with a .txt suffix so browsers show instead of download
                target = dest / (str(rel) + ".txt")
                shutil.copyfile(f, target)
                files.append(str(rel) + ".txt")
    items = "\n".join(f'<li><a href="{html.escape(f)}">{html.escape(f[:-4])}</a></li>' for f in files)
    (dest / "index.html").write_text(f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><title>Evidence: {slug}</title><style>body{{font-family:system-ui;max-width:720px;margin:2rem auto;padding:0 1rem;line-height:1.6}}</style></head><body><h1>Evidence: {slug}</h1><p>Scripts, inputs and the raw recorded output used in the guide. Run <code>run.sh</code> to reproduce.</p><ul>{items}</ul><p><a href="/posts/">Back to guides</a></p></body></html>""")
print("ok", {k: len(list((OUT/k).rglob('*.txt'))) for k in SETS})
