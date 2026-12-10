# Working with projects

## Open a project

Choose **File → Open** and select an `.lmi` file. Opening replaces the current page set, so if there are unsaved changes Lumina asks whether to save, discard, or cancel. Choosing **Save** preserves the changes before opening; **Cancel** leaves the current project open.

You can also open an `.lmi` file from the operating system if file associations are set up. Lumina restores the saved pages, page order, detections, layers, masks, and non-secret project settings.

## Save and Save As

Choose **File → Save** to write changes to the current project. The first save opens the Save dialog. Use **File → Save As** to choose another filename and preserve the current project as a separate copy. Lumina saves `.lmi` projects as ZIP archives; the `.lmi` extension is added if needed.

Save before closing or switching projects when prompted. Autosave can update an already-saved project in the background; keep independent backups of work you cannot recreate. API keys are stored separately and are not included in project files.

For the archive layout and included assets, see [The `.lmi` format](format.md). To create a Photoshop document instead, see [PSD project](psd.md).