# Set up Generative Fill

Open **Settings → Generative Fill** and choose where image generation runs. The mode is saved and applies the next time you use Generative Fill.

## Local processing

Choose **Local** to run FLUX.2 Klein 4B on your device. The model is optional and is not included with Lumina. In the Local section, use the download link to open **Settings → Models**, select **Generative Fill**, then download `flux_2_klein_4b`. Return to the **Generative Fill** settings and verify the model shows **Ready**.

The download is about 5 GB. The model requires at least 4 GB of GPU VRAM and 8 GB of system RAM; generation may be slow near those minimums. See [Execution providers](../models/execution-providers.md) for device support.

## Cloud processing

Choose **Cloud** to use Cloudflare Workers AI instead of the local model. In the Cloudflare account section, enter your account ID and an API token with the required Workers AI access. Create or manage the token in your Cloudflare dashboard.

With Cloud selected, the selected page image area and prompt are sent to Cloudflare for processing. Review Cloudflare's terms and data handling before using this mode. Your credentials are stored in Lumina's local secrets vault and are not included in `.lmi` project files.

Once setup is complete, use the selection context bar to start generation; see [Generate a fill](workflow.md).
