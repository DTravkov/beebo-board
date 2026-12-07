# AI Usage Disclosure

Beebo Board was developed with the help of AI tools. This file explains which tools were used, for what, and how the team kept control of the result.

## Principles

- AI is a supporting tool, not an author. Architecture, design decisions, DPG compliance checks and final choices are made by the maintainers.
- All AI-generated code and text is reviewed, tested and adapted by a human before it is merged.

## Tools used

| Tool | Used by | Purpose |
| --- | --- | --- |
| Codex (OpenAI) | [Demid Travkov / Rodion Titov] | Code writing & review, development assistance, test scaffolding |
| Claude Code (Anthropic) | [Demid Travkov / Rodion Titov] | Code writing & review, development assistance, test scaffolding, drafting and language editing of documentation |

## Tasks where AI was used

- Code review and suggestions during development.
- Scaffolding of backend tests (pytest) and frontend code.
- Drafting and language editing of documentation (README, CONTRIBUTING, report).
- Brainstorming and structuring of the DPG compliance table.

## Tasks done by the maintainers

- Product idea, scope and SDG/DPG alignment.
- Architecture decisions (three-layer backend, WebSocket synchronisation, Docker Compose deployment).
- Moderation design.
- Verification of DPG indicators against the repository.
- Final review and merge of every pull request.

## Rules for AI agents in this repository

AI agents working in this repository must follow the rules in [AGENTS.md](AGENTS.md): respect the repository structure and layering, keep changes focused, add tests for behaviour changes, and run the validation commands before proposing a change.

## Rules for contributors

Contributors may use AI tools, but they must:

- understand and be able to explain every change they submit;
- review and test AI-generated output before opening a pull request;
- mention substantial AI assistance in the pull request description;
- never submit AI-generated content that includes secrets, personal data or code with an incompatible licence.

Contributions must follow [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## Limitations

AI-generated code can contain errors or hallucinated APIs. Tests and CI (`.github/workflows/ci.yml`) are the safety net, and maintainers remain responsible for the final result.