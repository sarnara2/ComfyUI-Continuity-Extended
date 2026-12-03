---
name: continuity-story
description: Prepare and hand off MiniMax H3 prompt edits to an open Continuity project through its MCP tools. Use when a story or shot needs changes to global prompts, per-card globals, or segment input fields in Continuity.
---

# Edit Continuity prompts

1. Use the Continuity MCP `list_projects` tool and select the intended project by ID. When names are ambiguous, confirm the project. Query `read_project` for its current fields and stable card IDs. Use `read_guidance` for the current node's [authoring rules](references/rules.md).
2. Discuss the story in the current chat. Use current `@` bindings and respect locked or accepted work. Keep missing facts and user-approved details explicit. Use the project's current global and per-card settings when deciding which field should own a change.
3. When the user wants a handoff, call `submit_draft` with the `context` returned by `read_project` and only the affected fields. Keep the context unchanged so Continuity can compare the draft with the current project. Quote the proposal scope and tell the user it is ready to review in Continuity. Existing transcript history stays in its original chat.
4. The user reviews and applies the proposal in Continuity. Use `project_status` to check the draft's recorded state. After a lost response, check status before submitting again. Inspect the current project if a draft conflicts with a later edit.

If the MCP server or project is unavailable, explain the missing connection and keep the proposed text in chat. Applying or generating requires the normal Continuity interface.
