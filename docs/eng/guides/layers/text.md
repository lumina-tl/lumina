# Text layers

Lumina has two text layer types: **Dialogue** and **Free text**. Use Dialogue for text recognized from speech bubbles and Free text for lettering placed independently on the page, such as a sign or sound effect.

## Dialogue text

A dialogue layer is linked to a detected text region and keeps the recognized source and translated wording separate. For example, after translating a page, edit the translation without losing the OCR source: select the dialogue layer in the [Layers panel](../sidebar/layers-panel.md), expand its editor, then choose **Source** or **Translation**. You can retranslate a line with surrounding dialogue context; review the result in the page before export. To retranslate from the canvas, right-click an unlocked dialogue layer linked to a detection with nonempty source text and choose **Retranslate**.

Dialogue text is rendered after cleanup/inpainting. If there are no inpaint masks on the page, the dialogue layer is not rendered in the output; create or run cleanup for the dialogue region first.

## Free text

Free text is independent of OCR and detection. Create it with the [Text tool](../tools/text.md), then edit and style it like other text layers. This is useful for adding translated signs, captions, or SFX that were not detected as dialogue.

Changing the font size preserves the layer's wrapping policy. Returning to the previous size restores its line breaks when the text, box, and other formatting are unchanged. Resizing the box can change wrapping. Existing projects retain their current wrapping behavior.

Text layers support typography and character-level formatting. See the [Type inspector](../sidebar/type/index.md) for fonts, sizing, alignment, and effects, and [Translation](../translation/index.md) for configuring providers, translating pages, and re-translating dialogue.
