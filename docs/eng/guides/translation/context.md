# Translation context and workflow

## Translate a page

Run **Translate** after text has been detected. Lumina sends non-empty recognized text from the active page and writes each result into its dialogue layer. Review the translations in the Layers panel; edit the **Translation** field when wording needs correction. Translating is a separate step from OCR and does not replace the recognized source text.

For each line, Lumina includes prior dialogue from earlier on the current page. If there is a previous page, it also includes up to the last five available dialogue lines from that page. Existing translations are preferred as context, with source text used when a translation is unavailable. Detection type is also sent so the provider can distinguish dialogue from other text.

## Retranslate one line

From a dialogue layer, request a fresh translation for that line. Lumina marks it as the target and sends the other available dialogue layers on the page as context, including their source and current translation where available. When the target already has a translation, Lumina includes it and asks the provider to review it, suggesting an alternative when equally accurate. The provider may keep the same wording. The new result replaces that layer's translation; the source remains available for comparison.

## Instructions and review

The configured system instruction is shared by all providers. Its `{{target_language}}` and `{{previous_line}}` variables can guide translation, but surrounding dialogue is also supplied by Lumina. See [Translation providers and setup](providers.md) to set the target language, provider, and instruction.

Context can improve terminology and continuity, but it cannot guarantee a correct result. Check meaning, tone, names, and line fit before continuing or exporting. See [Text layers](../layers/text.md) for editing and [Layers panel](../sidebar/layers-panel.md) for dialogue-layer controls.