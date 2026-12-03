// Oracle: evaluates version constraints with the same libraries and calls Terraform uses.
// core mode:     hashicorp/go-version NewConstraint + Check (Terraform's required_version),
//                plus Terraform's own rule that prerelease constraints are rejected.
// provider mode: apparentlymart/go-versions ParseRubyStyleMulti + MeetingConstraints().Has
//                (Terraform's required_providers version).
// Input on stdin: one "mode<TAB>constraint<TAB>version" per line. Output: same line + "<TAB>result".
package main

import (
	"bufio"
	"fmt"
	"os"
	"strings"

	gv "github.com/hashicorp/go-version"
	"github.com/apparentlymart/go-versions/versions"
	"github.com/apparentlymart/go-versions/versions/constraints"
)

func core(c, v string) string {
	cs, err := gv.NewConstraint(c)
	if err != nil {
		return "ERR"
	}
	for _, x := range cs {
		if x.Prerelease() {
			return "ERR-PRE"
		}
	}
	ver, err := gv.NewVersion(v)
	if err != nil {
		return "BADVER"
	}
	ver = ver.Core() // Terraform checks only the core X.Y.Z of its own version
	if cs.Check(ver) {
		return "yes"
	}
	return "no"
}

func provider(c, v string) string {
	// Terraform decodes the attribute with hashicorp/go-version first (configs.decodeVersionConstraint),
	// then re-parses Required.String() with go-versions (configs/config.go). Both must succeed.
	gcs, err := gv.NewConstraint(c)
	if err != nil {
		return "ERR"
	}
	spec, err := constraints.ParseRubyStyleMulti(gcs.String())
	if err != nil {
		return "ERR"
	}
	ver, err := versions.ParseVersion(v)
	if err != nil {
		return "BADVER"
	}
	if versions.MeetingConstraints(spec).Has(ver) {
		return "yes"
	}
	return "no"
}

func main() {
	sc := bufio.NewScanner(os.Stdin)
	for sc.Scan() {
		p := strings.Split(sc.Text(), "\t")
		if len(p) != 3 {
			continue
		}
		var r string
		if p[0] == "core" {
			r = core(p[1], p[2])
		} else {
			r = provider(p[1], p[2])
		}
		fmt.Printf("%s\t%s\t%s\t%s\n", p[0], p[1], p[2], r)
	}
}
