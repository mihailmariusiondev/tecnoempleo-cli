# Tecnoempleo CLI

This CLI searches jobs and reads candidate pages. Write commands preview unless explicitly supported and requested.

- `tecnoempleo` contains the CLI, `browser.mjs` handles Chrome, and `fixtures/` contains route data and sanitized examples.
- Run `npm test` offline and `python3 scripts/command-inventory.py --check` before committing.
- Regenerate the README command block after changing native help. Preserve the JSON envelope and avoid registration GETs.
- Never commit personal data. Use fictional fixtures and keep local settings in `$XDG_CONFIG_HOME/tecnoempleo-cli/config` or environment variables.
