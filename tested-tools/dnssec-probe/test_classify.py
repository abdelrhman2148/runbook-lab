import unittest
from probe import classify
ok = lambda ad=False: {"Status": 0, "AD": ad}
sf = {"Status": 2}
class T(unittest.TestCase):
    def test_broken_dnssec(self): self.assertEqual(classify(sf, ok(), [1])[0], "DNSSEC-BROKEN")
    def test_plain_servfail(self): self.assertEqual(classify(sf, sf, [])[0], "DNS-BROKEN")
    def test_valid(self): self.assertEqual(classify(ok(True), ok(), [1])[0], "DNSSEC-VALID")
    def test_unsigned(self): self.assertEqual(classify(ok(), ok(), [])[0], "UNSIGNED")
    def test_check(self): self.assertEqual(classify(ok(), ok(), [1])[0], "CHECK")
    def test_nx(self): self.assertEqual(classify({"Status": 3}, {"Status": 3}, [])[0], "NXDOMAIN")
if __name__ == "__main__": unittest.main()
