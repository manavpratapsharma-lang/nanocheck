# Carrier class schema

One JSON file per carrier class. All the science lives here. See CONTRIBUTING.md
for the rules on envelopes and tiers.

```jsonc
{
  "id": "sln",                    // filename stem, lowercase
  "label": "Solid lipid nanoparticle (SLN)",
  "family": "lipid",
  "status": "validated | provisional | partial | awaiting-data",
  "notes": "What this class is, and what it is not.",

  "components": [
    { "role": "drug", "label": "Drug", "required": true },
    { "role": "lipid_solid", "label": "Solid lipid", "required": true,
      "options": ["Glyceryl monostearate", "Stearic acid"] }
  ],

  "process": [                    // form inputs
    { "id": "aqueous_ml", "label": "Aqueous phase volume", "unit": "mL", "required": true },
    { "id": "solvent_removed", "label": "Solvent evaporated", "type": "bool" }
  ],

  "derived": [                    // computed and checked
    { "id": "surf_pct_wv",
      "formula": "stabiliser_conc",   // must exist in app/engine.js FORMULAS
      "label": "Surfactant concentration",
      "unit": "% w/v",
      "dp": 2,
      "envelope": {
        "p5": 1.0, "p95": 3.0,        // central range from real formulations
        "lo": 0.5, "hi": 5.0,         // full observed range
        "n": 20,                      // formulations behind it
        "hard_floor": null,           // physical impossibility only
        "hard_ceiling": null          // bypasses tier capping
      },
      "tier": "indicative",           // set by paper count, not confidence
      "n_papers": 2,
      "why": "The physical reason for the bound, in plain language.",
      "sources": ["10.1155/2014/495439"]
    }
  ],

  "process_checks": [              // same shape, checked against the entered value
    { "id": "homog_rpm", "label": "Homogenisation speed", "unit": "rpm", "dp": 0,
      "envelope": { "p5": 8000, "p95": 15000, "lo": 5000, "hi": 24000, "n": 38 },
      "tier": "indicative", "n_papers": 3, "why": "..." }
  ],

  "validation": {
    "method": "leave-one-paper-out | none",
    "specificity_lopo": 0.86,      // null if untested
    "note": "What was and was not tested."
  },

  "data_quality_notes": [
    "Anything wrong, contradictory or unextractable in the sources."
  ],

  "sources": [
    { "doi": "10.1155/2014/495439", "rows": 14, "design": "RSM",
      "drug": "erythromycin", "lipid": "glyceryl monostearate" }
  ]
}
```

## Tiers

| Tier | Papers | Strongest verdict it can produce |
|---|---|---|
| `validated` | 8 or more, LOPO tested | FAIL |
| `provisional` | 3 to 7 | CAUTION |
| `indicative` | 1 or 2 | NOTE |
| `none` | 0 | NOT CHECKED |

A tier is set by how many independent papers back the parameter. Fifty runs from
one laboratory is still one paper.
