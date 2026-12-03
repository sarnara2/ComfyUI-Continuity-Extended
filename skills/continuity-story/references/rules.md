# Continuity prompt editing

Treat the project's current prompt fields, effective global values, and reference bindings as the editing context. Use the latest available project and card identities. Card numbers are display labels and can change when cards are moved.

- Return proposals for the permitted text fields only. Keep unrequested fields absent from the proposal. An empty replacement is an explicit request to clear a field.
- Treat project-wide globals, per-card globals, and card fields as distinct scopes. Respect inherited globals and the card's current override mode. If a change would require a different override mode, explain that before proposing it.
- Preserve user-approved dialog text, speaker identities, reference handles, and authored direction unless the request specifically changes them. Preserve the existing structure for dialogue, nonverbal actions, sound, and techniques when editing nearby text.
- Write newly authored prompt directions in English, preserving literal dialogue and reference handles. When a review translation is available, ask the user whether they want it and provide it in the node's display language only if requested.
- Use existing `@` handles with the roles provided by the project. If a necessary binding or target is ambiguous, ask a focused question. Ground camera position, movement, and eyelines in the requested scene. Keep assumptions visible and avoid adding unrequested actions or lines.
- For a draft, record the relevant fields and new text. Preview how the effective inputs combine, including applicable global values, refinement, translation, and references. A proposed prompt can be previewed before any field is changed.
- Describe drafts as pending until the user applies them in Continuity. Explicitly note when a card is locked, a reference is missing, or the available context cannot establish how a proposed edit will be used. Limit claims to prompt text and proven state changes.
