# Consumer frontend design

## Reason-led switching — 2026-11-05

HOME states the current-food comparison value alongside its existing entrances. SWITCH lets the consumer select the information to inspect, then explicitly choose keep/change criteria. Personal reasons and observed positives stay local and separate from product facts. Results, comparison and historical choice records carry that context. Long personal text and general reading explanations are folded; actual source wording and interpretation-changing scope exceptions remain visible. See [the flow contract](reason-led-switch.md).

Overview presents differences before an expandable full record, with mobile candidate/pair controls and detail/removal available up front. Nutrition and ingredients use their primary comparisons without the earlier repeated summary blocks. Ingredient list coverage, wording and scope are distinct. These changes express a consumer-facing hierarchy; browser checks do not establish human preference or understanding.

All five screen families share SiteHeader and pinned Pretendard Variable body text. Headings, product names and values use the same Pretendard family; font size, weight and spacing distinguish their roles. Product identity, readable facts and existing actions lead; evidence remains available on demand. In the current implementation, canvas and record surfaces are white, with neutral gray separators and quiet row backgrounds; text and product-brand facts are neutral, enabled primary actions use deep green, selection/navigation retain their separate slate role, and energy graphics use gray. These roles do not rank products or imply suitability.


The current palette and composition describe the shipped implementation, not permanent limits on visual direction. Neutral product facts do not require a visually neutral service. Future redesign may change typography, image presence, composition and color roles while preserving data and interaction contracts. See [the 2026-10-13 reference reassessment](reference-reassessment-20261013.md) before further visual work. That brief is a next-design criterion, not a claim that a new design has shipped or been validated by people.

## Stylesheet ownership

main.tsx imports the structural screen stylesheets, catalog-design-refresh.css, the narrowly scoped nutrition-reading-clarity.css, and product-discovery.css. The existing structural sheets retain responsive and interaction rules. catalog-design-refresh.css owns shared visual treatment and its --atlas-* roles; nutrition-reading-clarity.css only owns the nutrition evidence disclosure and sticky product-identity behavior introduced by the reading-clarity change. product-discovery.css owns only the revised HOME hierarchy, reading disclosures and official-source directory. It does not restyle results, detail, comparison or SWITCH. Shared structural controls continue to use --cf-*.

Edit current owner rules rather than creating a separate theme per screen. Check computed styles where existing selectors overlap; a source declaration alone does not establish the rendered result.

## Reading and interaction

HOME retains the exact title `어떤 사료를 찾으세요?`. The filled current-food comparison button precedes the product search field. The workspace navigation names this route `교체 비교`. Its primary task is to identify the food, choose what to change and keep, then inspect candidates. Existing resume and new-start controls keep their separate state behavior. Brand/product search and condition exploration remain independent secondary entrances. Arbitrary catalog package examples no longer lead the page. HOME teaches min/max qualifiers through a visible, clearly labelled illustrative nutrition table; three further reading topics use native details/summary explanations; the optional information panel retains glossary/principles and its focus-return behavior.
The safety area is an explicitly labelled external-source directory, not a live recall feed or a product-specific risk verdict. US FDA animal/veterinary recalls and Korean MAFRA general announcements are labelled with their different scopes. No fictitious event or "no recalls" claim is published. Demo-only fictitious records remain development fixtures.

Product identity precedes actions and facts. Detail comparison actions use the existing handlers and five-product cap. Returning from detail preserves basket changes. SWITCH keeps its own current product, selected package and candidate basket. Candidate photos align with the full product name; the basket uses a compact white surface and primary action rather than a large dark overlay. Desktop basket content shares one row; mobile retains selected-name context below the count/action and reserves matching bottom clearance.

Nutrition values, units, minimum/maximum qualifiers, missing values, Product/SKU/Formula and market scopes, and supplemental evidence semantics remain data contracts even when their routine explanations are not always visible. The default nutrition reading order is product brand + full product name, value/unit/qualifier, then any action or interpretation-changing exception. Routine market, package/formula-scope and supplemental-source processing context belongs in one folded record such as `원래 표기 보기`; it must not be repeated beside every value. Original provided energy units remain available there. A known SWITCH use-package versus nutrition-package mismatch, an unresolved formula correspondence that changes interpretation, or a different nutrition basis remains visible near the affected value or separate basis block. Supplemental product-scope fields do not inherit a representative variant package note. Original ingredients and reviewed reading-help mappings remain unchanged.

General mobile overview/nutrition reduces enclosing boxes and vertical rules, using horizontal separators and label/value hierarchy. General mobile nutrition places photographs, one brand/full-name column header, and actions in the same semantic table. Only the name header sticks while photographs/actions scroll away; the default view does not repeat the full identity before the first value. Mobile nutrition keeps two values together. While the nutrition rows scroll, the displayed columns keep brand and full product name readable; mobile 3–5 product comparison still uses the selected pair and SWITCH uses current+candidate. Ingredients retain the reviewed horizontal alignment and keyboard behavior.

## Validation

Use a production build with public read data. Install write/analytics guards before the first navigation and await data, fonts and visible images before capturing evidence. Verify changed composition at narrow, intermediate and desktop widths, long names and controls; check the state contracts affected by the actual change. Numeric row counts and contrast measurements support review but do not prove visual brand quality.

Record source SHA and distinguish candidate evidence from deployed Pages evidence. Draft PR review does not authorize merge, deployment or a human study.

## Design provenance

The latest Stitch native screens were inspected and were not approved as complete screens: they invented archive copy, facts/features and inconsistent comparison chrome. HOME composition and the native deep-green action treatment informed the earlier implementation. The 2026-10-12 refinement adopts a white canvas and one Pretendard type family, and consolidates mobile nutrition identity. These are Codex design interpretations of the existing reference principles; no new Stitch screen or human evaluation was used for this refinement. Native source and actual React candidate evidence are kept separately; no human/design approval is implied.

## Comparison reading choices

Comparison keeps overview as the default and preserves applied criteria and tab/history. Nutrition starts with the exact provided/normalized values; a local format button enables the existing zero-based, common-axis energy graphic. This does not rank products, infer health or change values, order or URLs. A closed min/max explanation appears only when known min/max amounts exist in the displayed products; qualifiers with missing amounts do not trigger it. Mobile uses its displayed pair/current+candidate; desktop uses all shown columns. Routine source processing is folded while original units and evidence scope remain accessible; interpretation-changing exceptions remain visible. These are reversible design judgments informed by decision research, not measured improvements in human preference, understanding or choice. The independent concept with a large photo stage, energy-first secondary navigation and a 22 kcal difference headline is not adopted.

## Product-led hierarchy

The shared visual sheet gives package images deliberate space and separates brand/role labels from full product names and factual values. HOME examples use open columns rather than enclosing every record. Mobile general overview/nutrition aligns the two native pair selects with the product columns; complete identities remain below. At ordinary phone widths, role/brand text uses the space beside photographs while full product names keep the whole column. At very narrow widths, brands return below photographs. Selector labels replace repeated product-slot labels when the picker is present; two-product and SWITCH roles remain. In nutrition, sticky column identity preserves brand + full name while values scroll; routine source-scope headings do not occupy a permanent comparison band. Condition relationships use readable values with quieter status labels, and the relation heading occurs once in each responsive layout. Applied conditions remain visible as plain context rather than repeated badges. SWITCH overview/nutrition omits redundant introductory copy while retaining current/candidate roles, use package and real field-level exceptions; ingredient comparison keeps its exclusion note. No state, evaluation, evidence meaning or original text changes follow from this hierarchy. Review image presence and fact readability together; a first-viewport row count is a supporting observation, not a design score.
## Detail and comparison refinement — 2026-10-12

Detail overview uses the existing nutrition response for an energy/protein/fat glance, then selling sizes and ingredient summary. It preserves the original detail energy unit, min/max qualifiers, missing/error/loading states and interpretation-changing exceptions; it introduces no request or inferred fact. The full nutrition tab and original evidence remain one action away. Desktop section headings sit beside their content, mobile headings precede it. A sparse product stays sparse rather than being filled with invented descriptions or ratings.

General mobile nutrition uses 17px values and 44px actions. Long full names remain visible and retain semantic column-header associations with values and actions. Pair switching, removal focus, detail return, ingredient scrolling and SWITCH roles remain existing behavior. Shared white surfaces and sans typography also carry through HOME, results and SWITCH; their task layouts are not redesigned by this change. These visual judgments are checked in rendered flows, not treated as measured user preference.

## EXPLORE condition hierarchy — 2026-10-13

The editor exposes food form, target age and ingredient exclusions immediately. Form, age and ingredient exclusions support multiple selection and are labelled beside each group; all are optional. The zero-selected counter is omitted. Product label targets, features and recipes share one disclosure with concrete examples and a selected summary when collapsed. Ingredient choices do not belong to its count or open state, and selecting them does not open it. Expanded refinements describe their existing ordering effect, not a strict match or suitability guarantee.

Heading, spacing and a few group separators replace the repeated basic/additional dividers. Existing evaluator, draft/apply/reset, history, unknown retention, ingredient review distinction and search requests remain unchanged. This is a reversible hierarchy refinement checked in rendered flows, not human usability validation.

The condition editor uses 15px choice labels and at least 46px choice targets. Multiple-choice groups show an empty checkbox cue and a check when pressed; existing button/aria-pressed semantics stay intact. Selected choices use the shared slate selection role, while the submit action keeps deep green. Selection hints and factual policy notes remain secondary without reducing their contrast or hiding their meaning. Mobile basic-choice padding keeps the further-refinement entry visible at 390px; the expanded form retains action-dock clearance. These rules are scoped to the editor and do not change result/sidebar controls.

## SWITCH mobile nutrition identity — 2026-10-13

SWITCH mobile nutrition shares the general nutrition table composition: photograph, one semantic role/brand/full-name column header, then package/actions and values. Only the column headers stick, including current/candidate roles. The current use package remains visible before the values and the current food has no removal control. Candidate picker, detail return and removal continue to use existing session handlers. Values use 17px text with full units/qualifiers; field-level exceptions and folded original records retain their meaning. Desktop and ingredient layouts are unchanged.

## Search result clarity — 2026-10-13

SWITCH candidate search exposes one explicit `검색 지우기` action for both matching and empty results. A text input with searchbox semantics and a search enter-key hint avoids an additional browser-native cancel action; clearing still preserves current product/package/conditions/basket and returns focus to the search input. The zero-result message points to editing or clearing the query without adding a second clear button.

Wide (1100px+) uninspected LOOKUP results place the existing product-view cue beside the full identity instead of on an extra row. Full names, form/age, selling packages, package images and the separate comparison control remain. Mobile, intermediate widths, EXPLORE and inspector layouts retain their current composition.

## EXPLORE multiple basic choices — 2026-10-13

General EXPLORE form and labelled age are arrays: alternatives within each axis use OR; form and age axes combine with AND. Unknown product facts remain unknown and stay in results under the existing policy. An observed match contributes once per axis, not once for every selected alternative. Summaries say `또는`, comparison relations compare against the whole selected set, and each selected choice counts toward the draft count. Reclicking deselects only that choice. Checkbox cues and `여러 개 선택 가능` apply to both groups.

CSV feed/age URLs accept old single-value links, deduplicate and filter invalid values. Applied criteria, LOOKUP transfer, history, detail/compare return and reload retain both arrays. Reordering the same selection is not an actual condition change; real applied changes preserve the existing basket reset boundary. SWITCH uses its existing scalar criteria type and session serialization. Energy refinement remains available only with exactly one selected form plus weight-management feature, so wet/dry forms are not silently treated as one comparable energy context.


## HOME direction correction — 2026-10-13
The earlier general-comparison hero and product-gallery candidate were held after product-direction review. Comparison supports current-food switching; it is not the HOME promise. A new native Stitch screen informed the primary/secondary entry layout and accordion reading hierarchy. Its invented comparison tray, unverified feeding/legal copy and placeholder links were excluded. This candidate reuses the service typography and action roles. Visual judgment remains separate from browser checks and human validation.
Official links verified on 2026-10-13:
- https://www.fda.gov/animal-veterinary/safety-health/recalls-withdrawals
- https://www.mafra.go.kr/home/5108/subview.do


## HOME reading example — 2026-10-14
The primary entry uses one heading, one short explanation and the existing action; the repeated kicker and three-step labels are removed. A semantic example table shows how “30% 이상” and “4% 이하” mean minimum and maximum, with qualifiers underlined instead of judging the values by colour. It is explicitly a teaching example, not a real product panel. No new data request, real-product claim, quality score or measured mean is introduced. Unit conversion, recipe/ingredient and unknown disclosures, official-source links, all entry handlers and resume/restart semantics remain.
