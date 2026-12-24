---
title: 'NanoCheck: a pre-flight design-space checker for nanoformulation recipes'
tags:
  - pharmaceutics
  - nanoformulation
  - spanlastics
  - solid lipid nanoparticles
  - design space
  - JavaScript
authors:
  - name: Manav Sharma
    orcid: 0009-0004-8631-5130
    affiliation: 1
  - name: Varsha Gadhvi
    orcid: 0009-0000-9809-9851
    affiliation: 2
affiliations:
  - name: Independent researcher, Ahmedabad, Gujarat, India
    index: 1
  - name: Gujarat Technological University, Ahmedabad, Gujarat, India
    index: 2
date: 4 December 2026
bibliography: paper.bib
---

# Summary

NanoCheck compares a proposed nanoformulation recipe against the compositions and
process conditions that have been reported to produce particles, and reports which
derived parameters fall outside that range. It is a pre-flight check run before a
batch, not a predictive model. Inputs are entered as components with amounts and
units, normalised to mass using a built-in materials table of HLB values,
densities, melting points and phase transition temperatures, and reduced to the
derived quantities that govern whether a given structure can form: edge activator
mass fraction, blend HLB, bilayer former concentration, drug to carrier ratio,
residual organic solvent, surfactant to lipid ratio, and process temperature
relative to the relevant transition. Each derived quantity is compared against an
envelope fitted to published formulations for that carrier class.

Every check carries an explicit confidence tier set by the number of independent
papers behind it, and the tier caps the severity of the verdict the check can
return. A parameter supported by one paper can raise a note; only a parameter
supported by eight or more papers and tested by leave-one-paper-out validation can
fail a recipe. Bounds that are physical rather than statistical, such as a process
temperature below the lipid melting point, bypass tier capping. Carrier classes for
which no data has been gathered are reported as unchecked rather than filled with
values borrowed from a neighbouring class.

The software runs offline as a desktop application. All domain knowledge is stored
as JSON; adding a carrier class requires editing data files rather than code.

# Statement of need

Nanoformulation development in resource-limited laboratories proceeds largely by
trial. A failed batch costs materials, instrument time and, for a research student,
months. A substantial fraction of those failures are identifiable from the recipe
before any material is weighed, because the composition lies outside any region in
which the intended structure can exist.

The case that prompted this work involved eight consecutive failed batches of
drug-loaded spanlastics across twelve months, each producing a clear solution with
no detectable vesicles. The written protocol specified the Span surfactant in
milligrams and the edge activator in millilitres. Converted to a common basis, the
edge activator was 96.4% w/w of the amphiphile mixture and the blend HLB was 14.63.
No formulation above 63.1% w/w edge activator has been reported to form vesicles
[@elhabak2021], and the vesicle-forming HLB window for this class is roughly 5.7 to
10.7. The bilayer former concentration was 0.40 mg/mL against a reported range of 8
to 35 mg/mL. The recipe described a micellar solution, and the failure was
determined at the point the protocol was written.

Existing tools do not occupy this position. Statistical design-of-experiments
packages optimise within a region the user has already chosen, and will fit a
response surface to a region in which nothing forms. Molecular dynamics and
coarse-grained simulation can address self-assembly but require expertise and
computing resources unavailable in many laboratories, and operate on timescales
unsuited to screening a recipe. Published quantitative structure-property models
for nanoparticle attributes are typically validated by random cross-validation,
which, as shown below, substantially overstates their transferability. NanoCheck
addresses the narrower and more tractable question of whether a recipe lies within
the region where the literature has reported the intended structure at all.

# A negative result that shaped the design

An earlier version of this work attempted to predict entrapment efficiency from
composition. On 126 spanlastic formulations extracted from 11 papers, a model
assessed by random five-fold cross-validation reached R² = +0.49. The same model
assessed by leaving out one entire paper at a time reached R² = -0.54, performing
worse than predicting the mean. The intraclass correlation of entrapment efficiency
by source paper was 0.52, indicating that roughly half the variance lies between
laboratories rather than within them. In a mixed-effects model with paper as a
random intercept, only sonication time reached significance (-1.43 percentage
points per minute, p = 0.042); edge activator mass fraction, which a pooled
quadratic fit had suggested was optimal near 26%, was not significant once
between-paper variance was accounted for.

Narrowing the chemistry rather than broadening it was the only change that helped.
Restricted to Span 60 with Tween 80 and supplied with drug lipophilicity, the
leave-one-paper-out R² became +0.226. Restricting by preparation method instead
made it worse (-0.496).

We report this because the gap between the two validation protocols, approximately
1.0 in R², is the central methodological point. Published models of nanoparticle
attributes assessed only by random k-fold cross-validation may be reporting
laboratory identity rather than formulation effect. We abandoned prediction and
built a checker instead.

# Validation

For the spanlastic class, each source paper was held out in turn and envelopes
refitted on the remainder. Specificity, the proportion of published formulations
correctly passed, was 94.3% (382 of 405), holding out one paper at a time from 41.
Sensitivity is 0 of 2. The corpus records 210 batches that failed to form across
five carrier classes, but only two of them are spanlastics, and both sit at 50% w/w
edge activator, the upper edge of the band itself, so the composition check passes
both and catches neither. We report this as zero rather than as a ratio over a
larger denominator because that is what it is: on the failures this class has, the
check has caught none. Improving the estimate requires reporting of negative results
that the field currently does not produce. The protocol described above is
correctly failed on five of five checks; the corrected protocol passes seven of
seven.

The solid lipid nanoparticle class is built from 38 formulations across 3 papers
and is marked provisional. No held-out validation has been performed for it.
Extracting it surfaced a reporting problem worth noting: of the three papers, one
reports lipid in milligrams and surfactant in percent w/v without stating the
aqueous volume, so no mass ratio is derivable from its 15 runs, and no paper
reports drug and lipid amounts against the same volume unambiguously, leaving the
drug to lipid ratio unpopulated.

# Acknowledgements

We thank the authors of the 14 source publications, whose reported formulation
tables constitute the reference data.

# AI usage disclosure

Anthropic's Claude was used throughout this work: to extract formulation tables
from source publications, to write and debug the application code, to perform the
statistical analyses reported above, and to draft this manuscript. All extracted
numerical data was checked against the source publications. The negative
cross-validation result was obtained and verified in code. The authors are
responsible for the content.

# References
