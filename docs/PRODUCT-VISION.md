# Global Eye View · Product vision

**Help anyone understand what is happening in the world, why it matters and how events in one place may affect people elsewhere.** Someone unfamiliar with a story should be able to start with the globe, follow a connection and see the evidence for themselves.

Commercial intelligence is the current focus. It gives us a practical way to test how well the product explains connections. The broader purpose is to help people make sense of an interconnected world.

This document records product direction. The examples describe intended experiences. Implementation choices, trade thresholds and the order of future work remain open. Existing roadmap decisions and approved settings still apply.

## Three questions the globe should answer

| Starting point | What a reader wants to know | Example |
| --- | --- | --- |
| Inside a country | What is changing here, and who might be affected? | How important is wheat to people in Egypt? How much is grown locally? |
| Between countries | How are they connected, and what does each side depend on? | How important is Russia to Egyptian buyers and Egypt to Russian wheat exporters? |
| Across the wider world | How could a change travel through several places or sectors? | If wheat exports fell, who might seek other suppliers? What else could limit delivery? |

A reader should be able to move in either direction. Start with a headline and find the countries it may affect. Start with a country and discover relevant events abroad, even when its name never appears in the reporting.

## One experience across many subjects

Keep the World Board as the entry point. **Today** helps a reader choose a development. The **globe** shows where it happened and which places are connected. The **selected sheet** explains the connection in plain language. Start with the most useful explanation, then let the reader inspect other connections, history, measurements, sources and uncertainties.

Over time, this should cover trade, finance and the wider economy, government and politics, diplomacy, military affairs and security, energy and natural resources, agriculture and food security, climate and the environment, infrastructure and transport, technology and industrial capacity, population, migration, social conditions and public health. These subjects overlap. They need neither separate applications nor a predetermined module for each.

Consider a drought in a wheat-growing region. Weather observations can establish drought conditions. Crop reports can show whether yields fell. Export data or an official restriction can show a change in supply. Import records can identify buyers with potential exposure. Domestic food balances can explain why wheat matters to them. A claim about higher bread prices, hardship or political consequences needs further evidence at each step. **Stop the explanation where the evidence runs out.**

## What should be shared

Build on the existing country grid and World Board. Start by reusing the information and identifiers they already share.

| Shared responsibility | What each subject contributes |
| --- | --- |
| Identify places, countries, groups, people, organizations, resources and infrastructure consistently where they intersect. | Trade supplies product classifications and revisions. Energy and transport supply facilities, routes and the assumptions behind them. |
| Describe who is connected to whom, in what role, over which period and on what evidence. Allow asymmetric and group relationships. | Trade distinguishes supplier and customer. Diplomacy distinguishes signatories, members and targets. Each subject defines the meaning of its ties. |
| Keep dated observations, sources, units, estimates and revisions traceable. Distinguish when something happened from when it was reported or revised. | Each subject owns its measurements, methods, coverage limits and assessment of importance. A trade share can change while the relationship keeps its identity. |
| Connect events to relevant places and relationships. Explain each step and show where an inference begins. | Each subject provides evidence for why a particular event could matter, which direction it affects and what would disprove the connection. |

These are design principles. Start with the smallest shared pieces needed by a real example. Leave database choices and reusable interfaces to evidence from implementation. Avoid forcing every relationship into a trade model or a single importance score.

## What a reader should be able to trust

- **Standing relationships** come from dated source records. A headline can draw attention to a relationship. Only a supported update to the underlying records changes it.
- **Direct reporting** identifies what a source says happened and whom it names. Preserve that placement when adding context.
- **Calculated measures and estimates** show their basis, period and limitations. A supplier's share of wheat imports differs from its share of all wheat consumed. Label inferred quantities.
- **Inferred exposure** explains why a development elsewhere could matter. Make the connection inspectable and keep the potential impact separate from any observed outcome.
- **Scenarios** state assumptions, time horizon and what remains unknown. A possible disruption is a conditional exploration. Evidence of an actual shortage requires separate reporting.

Keep severity and evidence confidence independent. Show missing information as unknown. Keep the available network accessible behind **Everything** and **Heavy ties only**. A display filter should never erase evidence or limit which connections the relevance analysis can consider. Explain why any highlighted tie was selected.

## First test of the vision

Use Egypt's food system as the initial case. Keep commercial flows independent of the routes selected for drawing on the globe. Test an end-to-end example early, using clearly labelled hypothetical headlines and a dated trade baseline.

1. **Direct report.** An article names Egypt and Russia in a wheat agreement. The reader can inspect the article and the existing wheat relationship.
2. **Relevant event abroad.** A report says Russia has restricted wheat exports without naming Egypt. The reader can discover it from Egypt, see why it may matter, and inspect the supplier share and domestic food evidence separately. Explain what is unknown about contracts, stocks and replacements.
3. **Unrelated event.** A Russian vehicle regulation gives no reason to flag Egypt's wheat supply merely because the countries trade.
4. **Incomplete evidence.** With domestic supply figures missing, the reader can still see a documented trade connection. The product leaves the size of any domestic shortage unresolved.
5. **Beyond commerce.** As a design check, walk through an official closure of a port used by several countries. Can the same experience explain the location, affected routes and uncertainty about rerouting without treating every connected shipment as delayed? This check does not require building another engine now.

The first milestone is a reader who can explain what happened, why another country may care, which evidence supports that conclusion and what remains uncertain.

## Where to continue

- [Board-first roadmap and decisions through 50](https://github.com/krybaby7/gods-eye-view/blob/f4d3d1165f7093c38390b303923fbafd8dbd0912/docs/superpowers/plans/2026-11-11-board-first-roadmap.md)
- [Country grid direction](superpowers/specs/2026-12-21-country-grid-direction.md), [plan and confirmed decisions](superpowers/plans/2026-12-21-country-grid-plan.md) and [current grid behavior](WAR-MONITOR.md#country-grid)
- [Commercial engine handoff](COMMERCIAL-ENGINE.md) and [independent commercial review](https://github.com/krybaby7/gods-eye-view/blob/6fd90894980cf6c4b3309fa805957bfbdce14225/docs/COMMERCIAL-ENGINE-REVIEW.md)

For future work, check the latest branch and decision history. Record proposed methods separately from agreed product direction. When evaluating a feature, ask which of the three reader questions it answers and how a reader could verify the explanation.
