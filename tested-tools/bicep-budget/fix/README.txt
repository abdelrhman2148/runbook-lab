fix/: the constrained-parameter version. Enum values and the threshold range move into parameters
with @allowed / @minValue / @maxValue, so a .bicepparam file with bad values fails `bicep build-params`
with Error BCP033 / BCP327 and exit code 1. bad.bicepparam = the values the compiler let through
when written inline; good.bicepparam = defaults.
