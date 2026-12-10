# Localization

Lumina has two localization surfaces: the application interface and the documentation. Add or update each separately; translating the app does not translate the guides.

## Application interface

Interface strings are JSON files in `src/renderer/i18n/`, named with the language code (for example, `en.json`, `id.json`, or `es.json`). English is the fallback when a selected language does not contain a key.

To add an interface language:

1. Copy `en.json` to a new `<language-code>.json` file and translate the values while keeping every key unchanged.
2. Add the language name and code to the language selector in `src/renderer/lib/settings/general.ts`.
3. Check that all JSON files parse and that keys, interpolation placeholders such as `{{count}}`, and embedded markup/format tokens are preserved.
4. Run `npm run typecheck` and `npm test`, then inspect the interface with the new language selected. Long translations may need layout review.

Avoid translating model identifiers, file extensions, keyboard shortcuts, and values intended to be literal. Keep terminology consistent across settings, dialogs, tooltips, and canvas controls.

## Documentation

Documentation is organized by language under `docs/`. English is in `docs/eng/`; add a sibling folder named for the language code (for example, `docs/es/`) and preserve the English information architecture where practical:

- Add a language landing page such as `docs/es/index.md` with links to the translated guides.
- Translate relevant files under `guides/` and `development/`, preserving relative links and code, commands, product names, and technical identifiers.
- Update the README's documentation links or add a language switcher only when that translation is available; do not imply untranslated content exists.
- Check all relative Markdown links and keep links to the English pages where no translated page is available.

For a new language, start with the landing page and the most-used guides, then expand coverage while keeping links accurate. Use the [English documentation index](../index.md) as the source structure.