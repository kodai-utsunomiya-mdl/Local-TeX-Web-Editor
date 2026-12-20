# Local TeX Web Editor

English | [日本語](README.ja.md) · [Website and guide](https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/)

[![Get the free Windows app from Microsoft Store](docs/download-store.svg)](https://apps.microsoft.com/detail/9P6QF32N19HG)
&nbsp;&nbsp;
[![Download for macOS](docs/download-macos.svg)](https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/releases/download/v0.1.31/local-tex-web-editor-0.1.31-macos-universal.zip)
&nbsp;&nbsp;
[![Download for Linux x64](docs/download-linux.svg)](https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/releases/download/v0.1.31/local-tex-web-editor-0.1.31-linux-x64.tar.gz)

[Download the Windows ZIP (x64)](https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/releases/download/v0.1.31/local-tex-web-editor-0.1.31-windows-x64.zip)

**v0.1.31** · [All downloads and release notes](https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/releases/latest) · [Get started](#first-document) · [Download and launch](#download-and-launch) · [Requirements](#requirements) · [App size](#app-files-and-storage)

Local TeX Web Editor is a free editor for documents and code on your computer. It opens in your usual browser and uses your local TeX installation, so you can compile long papers without a time limit and proofread the PDF beside the source.

![Local TeX Web Editor showing a TeX document and its PDF in dark mode](docs/screenshots/editor-tex-dark.png)

## Main features

Compilation runs on your computer. The app sets no time limit, so papers with many figures or bibliography passes can finish using your own TeX installation.

- If TeX is not installed, set up TinyTeX from the app and start with an English or Japanese document template. If you already use TeX Live or MacTeX, select that installation and use the manuscript’s `latexmkrc`.
- Use command and citation completion while writing, then move between corresponding passages in the source and PDF while proofreading. Hover over a citation or equation number to inspect the reference in place. Compilation messages provide a suggested fix and a link to the affected source line when available.
- Edit two files side by side and search across chapters, including unsaved text. Preview replacements before choosing which matches to change. Use revision history to restore individual passages.
- Edit Markdown with headings, tables and equations in view. Paste cells from a spreadsheet, switch to the markup or save the formatted document as a PDF.
- Work with ordinary files in local folders. Register source files and images as a template, import an Overleaf ZIP, or package a main manuscript with its inputs and test the extracted copy.

## First document

On first launch, the app checks your existing TeX environment for latexmk and SyncTeX. Install a missing tool directly by name, or install several selected tools together. Use **Change…** beside the path to switch installations or expand **Tool list and package management** to manage packages. If TeX is not detected, choose **Install a new environment** for TinyTeX, or **Use TeX already on this computer** to select its folder. You can choose **Install later** and return from **TeX setup and management** on Home.

1. Choose **Create empty project** on Home, select a destination and name the new folder. Use **+** in Files to create your first document. If you already have a folder, choose **Open project folder**.

<details>
<summary>Create an empty project</summary>

![Create an empty project](docs/screenshots/new-project-en.png)

</details>
2. For LaTeX, [install TeX](#install-tex-from-the-app) or [select an existing installation](#use-an-existing-tex-installation). For a new paper, choose **Create from a template → English article** or **Japanese document**, then choose a destination folder and project name.
3. Open `main.tex` and choose **Compile** to see the PDF beside the source.

## Requirements

| Item | Supported configuration |
| --- | --- |
| Windows | Windows 10 or 11, x64. The Store edition requires Windows 10 build 19041 or later. |
| Mac | macOS 12 Monterey or later on Apple Silicon or Intel |
| Linux | x86_64 desktop system; tested on Ubuntu. |
| Browsers tested | Current releases of Google Chrome and Microsoft Edge |
| Installing TeX | Internet access and about 2 GB of free space during setup |

With the necessary software and packages installed, editing and typesetting run locally. See [App files and storage](#app-files-and-storage) for download sizes and data locations.

## Download and launch

### Windows

Install the **Store edition** from [Microsoft Store](https://apps.microsoft.com/detail/9P6QF32N19HG) and launch it from Start. This edition receives updates through the Store.

For the **ZIP edition**, download the Windows archive above, extract it and open `local-tex-web-editor.exe`. The ZIP executable has no code signature. If SmartScreen blocks it, check the download source and app name, then choose **More info → Run anyway**. [Windows app and browser protection](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/publish-first-app)

### macOS

Extract the macOS ZIP, move `Local TeX Web Editor.app` to Applications and open it. The same ZIP supports Apple Silicon and Intel. The app is not signed with an Apple Developer ID or notarized. If macOS blocks the first launch, verify the download source and choose **System Settings → Privacy & Security → Open Anyway**. [Apple’s instructions](https://support.apple.com/en-us/102445)

### Start the Linux version

Extract the Linux x64 tar.gz and run `./local-tex-web-editor`. The editor opens in the desktop's default browser. Optionally run `sh install-user.sh` to add the launcher and browser protocol handler to your own account.

Use the distribution's TeX Live and `latexmk` to compile. On Ubuntu, `sudo apt install latexmk texlive-latex-recommended` installs a basic toolchain. Install additional language or engine packages as needed. Zenity or KDialog provides the native folder and Save As dialogs. To update the Linux version, exit the app and extract the new release.

## Install TeX from the app

Use the steps below to install TinyTeX. To change the interface language, choose **Settings → Editor & display → Language / 言語設定** and save the setting. For an existing TeX Live or MacTeX installation, go to [Use an existing TeX installation](#use-an-existing-tex-installation).

### 1. Open the TeX installer

On Home, choose **Install TeX…**. If another installation is already selected, use **Change… → Install a new TeX environment…**. From the editor, open **Settings → TeX & compilation → Install TinyTeX…**.

![Home with Install TeX and Manage TeX](docs/screenshots/tex-setup-home.png)

### 2. Review the programs and packages

Review the download source, target folder and packages. The installation includes the fonts and packages used by the built-in LaTeX templates.

The initial environment includes pdfLaTeX, upLaTeX, XeLaTeX and LuaLaTeX; `latexmk`, SyncTeX and `dvipdfmx`; Japanese classes and Harano Aji fonts; and BibTeX, upBibTeX, Biber and `upmendex`. Common mathematics, figures and theorem packages include `amsmath`, `mathtools`, `mathrsfs`, `dsfont`, TikZ, `tcolorbox` with its `most` libraries, `algorithm`, `algpseudocode`, `hyperref`, `pxjahyper` and `cleveref`.

![The setup dialog showing the current environment and the packages to install](docs/screenshots/tex-setup-plan.png)

### 3. Check the download sources, space and destination

Allow about 250 MB of downloads on Windows or 300 MB on Mac, about 1 GB installed and 2 GB free while setup runs. Check the download source and available space, then leave the suggested location or choose a writable parent folder. The app verifies the SHA-256 of [TinyTeX v2026.11](https://github.com/rstudio/tinytex-releases/releases/tag/v2026.11) before extracting it.

![Download sources, estimated space and the parent folder for the TeX installation](docs/screenshots/tex-setup-location.png)

### 4. Start installation and follow its progress

Choose **Download and install**. Use **Close and continue editing** to work on Markdown or text during setup. Reopen progress and the setup log from Home or Settings. After stopping setup or resolving an error, choose **Review and try again…**.

![TeX setup showing the current stage and installation progress](docs/screenshots/tex-setup-progress.png)

### 5. Wait for the completion message

Setup selects the newly installed TeX. Choose **Create a sample…** for a new manuscript or **Close** to return to the open project.

![Completed TeX setup with the installed environment and the next action](docs/screenshots/tex-setup-complete.png)

### 6. Open a document and compile

For a template, select a destination and a new project name. For an existing manuscript, open the folder containing its figures and bibliography. Select the main `.tex` document and choose **Compile**. If a package is missing, add it using the steps below and compile again.

## TeX installations and packages

### TeX programs used by the app

| Program | Purpose |
| --- | --- |
| `latexmk` | Compiles the document and repeats the required steps for citations and cross-references |
| `pdflatex`, `uplatex`, `xelatex`, `lualatex`, or another configured engine | Runs the TeX engine selected for the document |
| `synctex` | Navigates between corresponding positions in the source and PDF |
| `bibtex`, `upbibtex`, `biber`, or another bibliography processor | Processes references using the method selected by the project |
| Packages and fonts used by the document | Provides document classes, `\usepackage` dependencies, Japanese fonts, and other resources |

An upLaTeX project usually needs `uplatex` and `dvipdfmx`, and may use `upbibtex` for references. Include the project's `latexmkrc` or `.latexmkrc` when you copy the project to your computer.

### Use an existing TeX installation

In **Settings → TeX & compilation → TeX Live bin folder**, enter the directory containing `latexmk` and save the setting. Typical paths are `C:\texlive\2026\bin\windows` on Windows and `/Library/TeX/texbin` on Mac. Leave the field empty for automatic detection.

If Japanese classes or fonts are missing, select Japanese typesetting under **Add TeX packages**, or enter individual package names.

### Manage TeX packages and installations

Open **Manage TeX…** on Home or in Settings and search the selected installation. For example, add `siunitx` if `siunitx.sty` is missing. Put a custom `.sty` or `.cls` supplied with the manuscript in the project folder.

![TeX management showing the selected installation and packages filtered by math](docs/screenshots/editor-tex-management.png)

**Add or remove packages.** Select a package set or enter package names. Review the repository, destination and dependencies before applying changes. Choose to download a registered package again if its files are missing. Existing installations use their configured `tlmgr` repository. A CTAN year mismatch can be retried against that year’s `tlnet-final` without replacing a custom repository setting.

**Shared installations.** The Windows ZIP and Mac editions can request OS authorization. For an installation that needs administrator rights, the Store edition opens official `tlshell` or Windows app settings.

**Remove an entire installation.** Review its path and contents first. The app removes its own installations from their recorded folders. Existing Windows TeX Live uses its official uninstaller. Existing Mac installations and user-owned TinyTeX can be moved to Trash or Recycle Bin. Other programs using the same installation will also need it restored or reinstalled.

### Check your TeX installation

Settings shows the resolved paths to `latexmk` and `synctex`. Select the correct bin folder or add the missing program, then recompile the main manuscript to update the PDF and its source positions.

## Projects and app updates

### Open a project and finish a session

Choose **Create empty project** on Home and enter a parent folder and a new folder name. For existing files, choose **Open project folder**. Use **Open in a new tab** to work on a different project with its own source and compilation results.

Rename a project by clicking its name at the top left of the editor or choosing **Rename** on Home. This renames the folder on disk. Drafts, history and previews follow the project.

Click the TeX logo to return to Home. Reloading the tab keeps Home open. Choose **Return to editing** to resume the last project in this tab. **Quit** lets you review unsaved work. If several tabs are open, you can close just this one or stop the app. If the browser keeps the tab open, press Ctrl + W (⌘ + W on Mac).

### Import a project from ZIP

1. Choose **Import ZIP…** on Home. From the editor, choose **ZIP → Import ZIP…**.
2. Select the project's `.zip` file under **ZIP file**.
3. Under **Destination parent folder**, enter a folder path or click **Choose a folder**. Enter an unused **New project name**; the app suggests one from the ZIP filename.
4. Check **New project folder**, then click **Import and open**. The app extracts the source, bibliography, images, and other files into that new folder and opens the project.

[![The ZIP import dialog with the archive, destination and new project name selected](docs/screenshots/project-zip-import-en.png)](docs/screenshots/project-zip-import-en.png)

Choose another name if a folder with that name already exists. Japanese filenames and folders for images or chapters are supported. You can import a source ZIP downloaded from Overleaf directly into the app.

### Download a project as ZIP

**Export the full project.** Open **…** beside the project on Home, or **ZIP** in the editor. Choose **Download project as ZIP** or **Save project ZIP as…**. Open edits are saved before exporting the current project. For another recent project the ZIP uses the files on disk.

[![The ZIP menu with Download project as ZIP and Save project ZIP as…](docs/screenshots/project-zip-menu-en.png)](docs/screenshots/project-zip-menu-en.png)

The ZIP contains the project files and their relative folders at its root, including bibliography files, images, fonts, custom `.sty` and `.cls` files, and `latexmkrc`. App caches, Git's internal folder, and logs and intermediate files associated with TeX documents are omitted. PDF figures, `.aux` files used to reference external documents, `.bbl` bibliography files, and custom `.ist` files are included.

**Export one manuscript and its inputs.** In the editor, choose **ZIP → Export a manuscript as ZIP** and select the main `.tex` file. You can also right-click a TeX file and choose **Export this manuscript and its files as ZIP…**. Referenced preambles, figures and bibliography files outside the project are included under `_external/`, with their paths rewritten in the exported copies. Compile once to record inputs discovered at run time. Review the list and choose any additional files or personal TeX packages to include. Ordinary TeX comments can be stripped from the copy. Select **Compile a freshly extracted copy of the ZIP** to test the extracted manuscript.

To use the ZIP in Overleaf, choose **New project → Existing project (.zip)** and select the file. Set the main document and compiler to match the original project. See Overleaf's [Uploading a project](https://docs.overleaf.com/managing-projects-and-files/uploading-a-project) guide.

### Restore the editor after restarting the computer

To resume a restored tab, start the same edition of the app that opened it. **Settings → Application → Start at login** controls whether the app waits in the background when you sign in.

From a bookmarked waiting page, choose **Start the app and reconnect** and accept the browser’s Open prompt. Launch the updated Windows ZIP executable once to register it.

Keep the tab open while it reconnects. The editor automatically retries interrupted file checks and resumes saving drafts and editing positions as soon as the connection returns. If the app itself has stopped, choose **Reconnect** to start it. The settings folder’s `runtime-events.jsonl` records when the app starts, receives a quit request or shuts down. If the app repeatedly exits, its settings folder may contain a Go runtime report in `runtime-crash.log`, or in `previous-runtime-crash.log` after restart.

### Update the app

Check the installed version and update status under **Settings → Application → App updates**. Choose **Check now** to check manually or change automatic updates in the same panel. Apply an update after saving and finishing active compilations, or postpone it for one hour from the notification.

The version in the bottom bar belongs to this tab. If the app updates while the tab is open, a blue notice shows both versions. Choose **Reload tab** to switch. If you dismiss the notice, you can still reload from **Settings → Application → App updates**.

The **Microsoft Store edition** uses updates available from the Store, following Windows update settings and connection conditions. Store review and publication must complete before an update becomes available. The **Windows ZIP edition** verifies signed update information and replaces the running executable after the app exits. If the new app fails to start, it restores the previous executable. The **macOS edition** uses the bundled Sparkle updater to verify and update the application.

For a ZIP installation of v0.1.16 or earlier, install a version with automatic updates once. On Windows, extract the new ZIP, launch its `.exe`, save your work, and exit the older version. On Mac, exit the app, replace the copy in **Applications** with the new `Local TeX Web Editor.app`, and open it. The app checks for subsequent updates. Settings shows the app version and the path of the running executable.

### Launch from the Start menu or desktop (Windows)

Both Windows editions offer a desktop shortcut and Start pinning on first launch. Both options are checked by default and applied when you close the first-launch screen. Windows also registers the Store app in the Start menu app list during installation. Use **Settings → Application → App shortcuts** to make changes later. This section also lets you remove a desktop shortcut or unpin the app from Start. Store shortcuts open the registered app. The ZIP edition installs its copy at `%LOCALAPPDATA%\Programs\LocalTeXEditor\local-tex-web-editor.exe`. Launching the executable from a newer ZIP updates that copy and its shortcuts.

## Edit documents

Select a manuscript, text file or source file in the file list to open it in a tab. Drag tabs to reorder them. **Open two source editors** lets you consult one file while editing another. Drag the panel dividers to resize the source, preview or log. With the divider focused, use the arrow keys to resize it or Enter to restore its standard size.

| Action | How to use it |
| --- | --- |
| Find files or headings | Use the search field on the left. **Outline** shows headings in the current file. For a split TeX document, choose **Whole document** to include headings from the other source files. Click a heading to show its source line near the top of the editor, with space above it |
| Insert citations | Inside `\citep{` or `\cite{`, completion offers keys from the project's `.bib` files, with author, year, and title information |
| Insert cross-references | Inside `\ref{`, `\eqref{`, `\cref{`, and similar commands, completion offers labels from the source |
| Open completion | Type a TeX command or press `Ctrl + Space`. Use `Tab` / `Shift + Tab` to move between the inserted arguments |
| Fold source | Click an arrow beside the line numbers to fold or unfold a section, environment, Markdown heading, or code block |
| Search and replace in a file | Press `Ctrl + F` in the editor or choose **Find and replace → Current file**. You can paste a selection containing multiple lines |
| Search the whole project | Choose **Find and replace → Entire project** or press `Ctrl + Shift + F`. Review the results and select the occurrences to replace |
| Return after following a reference | Use the **←** / **→** buttons above the source or PDF, or press `Alt + Left` / `Alt + Right` |
| View two source documents | Click **Open two source editors**, then choose a document above each editor |
| Compare earlier text | Open **Editing tools → Document history** |
| Inspect a citation or reference | Open **Editing tools → References and citations** to find definitions and uses |
| Insert an image or table | Right-click in the manuscript, or use **Editing tools → Insert an image** or **Insert a table** |
| Change the editor font size | In source or Markdown visual editing, use `Ctrl + wheel`, pinch on a touchpad, or pinch with two fingers on a touchscreen. Both editor panes and Settings use the new size, which is saved for future sessions |
| Save | Press `Ctrl + S` for the current file or `Ctrl + Shift + S` for all open files |
| Compile | Press `Ctrl + Enter` or click **Compile**. The app saves the files and compiles the TeX document selected by the active editor tab |
| Review errors and warnings | Open **Log**, choose a category, and click an item with a file name and line number to open the source |

On Mac, use `Cmd` in place of `Ctrl` for saving, searching, compiling, and the SyncTeX click action. Change the editor text size with `Ctrl + wheel`, `Cmd + wheel`, or a trackpad pinch.

In visual Markdown mode, the document scrolls to the selected match while you continue typing in the search field. Click a result to go straight to it.

<details>
<summary>See the selected match in visual Markdown mode</summary>

![The sixth search result is highlighted in the list and the document](docs/screenshots/visual-search-en.png)

</details>

The search and replacement fields accept newlines and TeX backslashes as entered. Press `Enter` for the next match, `Shift + Enter` for the previous match, and `Ctrl + Enter` to insert a newline in a field. A checkbox enables regular expressions. Close the search panel with its **×** button or press `Esc` while a search field has focus.

### Manage project files and edit code

Program and configuration files can be edited with the same saving, search, drafts, and history tools. Syntax highlighting covers Python, JavaScript/TypeScript, C/C++, Java, Kotlin, C#, Go, Rust, R, Ruby, shell, PowerShell, HTML, CSS, XML, SQL, JSON, YAML, TOML, and Lua. Other supported text formats open as plain text. `.ipynb` opens as JSON text. The editor does not run these programs.

**Add files.** Use **＋** to create a file or **Add files from your computer…** to import files from disk. Select multiple files up to 128 MiB each. For a name collision, choose to replace, rename or skip the incoming file. A new file can start empty or use a text file selected from a template.

**Move or rename.** Drop an entry on a folder to move it inside, or between entries to change the display order. Press F2 to rename, or Shift + F10 to open the context menu. Review the old and new paths in recognized TeX and Markdown references, then choose which manuscripts to update. Check names constructed by macros separately.

**Save a copy.** Download and Save as… use the current text of an open document, including unsaved edits. Create a copy… duplicates the file or folder contents saved on disk within the project.

**Manage recent projects.** Remove from recent removes the list entry. To delete the folder from your computer, use Delete…, review its contents and enter the project name. Choose Check again after restoring a folder or reconnecting a drive.

### Complete TeX and navigate the outline

Typing `\b` offers `\begin`. Completing it puts the cursor inside `\begin{}`; typing `i` there offers `itemize`, which inserts the item body and `\end{itemize}`. Commands for sections, formatting, citations, references, figures, tables, and mathematics are included. For example, `\frac` creates numerator and denominator fields. Press `Tab` or `Shift + Tab` to move between fields. Environments defined with `\newtheorem` or `\newenvironment` in the current document also appear in the list.

In **Outline**, choose **Whole document** to see headings from files referenced by `\input` and `\include` in reading order. Select a heading to open the file and line. **Current file** shows the active source only.

Use the title and authors to select a citation. You can change automatic suggestions and completion in Settings. Expand or collapse subheadings with the outline arrows, and select a heading to open its source.

### Search and replace across the project

Paste a passage or equation environment directly into Find, including line breaks and backslashes. **Current file** searches the active document. **Entire project** includes supported text files and unsaved editor text. Choose a match to open its source.

Enter the replacement before searching to preview changes and select the occurrences to replace. Applying replacements saves the affected files. If a document changes during review, search again.

Options include match case, whole word and regular expressions. Project search uses RE2 and accepts `$1` or `${name}` in replacements. It reports up to 1,000 matches and omits generated compilation files.

### Work in two source editors

Choose **Open two source editors** and select a file in each pane. Drag the divider to adjust their widths. File-level search and saving act on the editor in focus.

### Check citations and cross-references

Place the cursor on a citation key or label and open **Editing tools → References and citations**. You can also search the list by key, title, or author. **Definitions** and **Uses** show excerpts and links to their source locations.

To change a key, enter its new name under **Rename the key**, choose **Preview changes**, and review the affected lines before choosing **Apply these changes**. The operation covers standard citation and reference commands; comments, code examples, and custom command definitions stay as written. The app checks the files again before saving the changes.

### Compare and restore earlier text

Open **Editing tools → Document history** to compare a revision with the current text. Select the differences to restore, or select multiple revisions to delete. History stores compressed copies of earlier text on your computer. Open **History settings** to change retention or stop recording.

| History setting | Default or limit |
| --- | --- |
| Period | 30 days; adjustable from 1 to 365 days |
| Total compressed storage | 50 MiB; adjustable from 5 to 200 MiB |
| Versions of one file | At most 50 |
| Versions across all projects | At most 2000 |
| Document size | At most 2 MiB per version |

Older versions are removed when an age, capacity, or count limit is reached, including versions with names. Turning history off stops new records; existing versions remain subject to those limits. History is stored in the app's local data folder listed under [App files and storage](#app-files-and-storage).

### Insert images and tables

Paste an image from the clipboard, drop a file onto the source editor, or open **Editing tools → Insert an image**. The dialog accepts one PNG, JPEG, or PDF at a time, up to **8 MiB**. Choose its destination in the project and review the source to insert. Existing filenames receive a numeric suffix for the new copy. TeX insertion supports a caption, label, and width and uses `graphicx`; Markdown insertion uses a relative image link, or a normal link for a PDF.

Open **Editing tools → Insert a table** to start with an editable 3 × 3 grid. Change the row and column counts or choose **Paste a table** to use spreadsheet cells. Edit the preview cells, choose whether the first row, first column, or both contain headers, and review the TeX or Markdown source before inserting it. Tables support up to 500 rows, 50 columns, and 10,000 cells in total. The preview displays the first 30 rows and 12 columns; the inserted source includes the whole table.

### Create a project from a template

Use the magnifier on a template or press Space to enlarge it. Use the left and right arrow keys to compare examples and Esc to return to the gallery.

Choose **Create from a template** on the opening screen, or **Editing tools → Manage templates** in a project. Built-in choices include a Japanese LuaLaTeX document, an English article, Beamer slides, and Markdown notes. Select a template, its destination folder, and a new project folder name, then choose **Create and open**.

On Home, choose **Create from a template → Add from a project** to select a recent project or browse to a folder and register its saved files. While editing, choose **Add from current project**, enter a name, and select the source files and images to include. **Save and add as a template** saves the open documents and registers those files. Generated PDFs, auxiliary compilation files, and edit history are omitted. Each custom template can contain up to 200 files and 32 MiB, with up to 20 custom templates. You can rename a custom template, edit its description, or delete its registration under **Edit the selected template**.

The catalog includes 24 starters with previews, covering conference papers, theses, reports, slides, posters, exercises, letters, CVs and notes. NeurIPS 2026, ICML 2027, ICLR 2027, CVPR 2027, ACL / EMNLP, JMLR and TMLR appear in the catalog from the first launch. The editor downloads the selected author kit once and reuses it offline. The Physical Review Letters starter uses REVTeX 4.2. Filter by manuscript language with English-language or Japanese-language.

<details>
<summary>Compare template previews</summary>

![Compare template previews](docs/screenshots/venue-templates-en.png)

</details>

If a conference, journal or university provides a LaTeX template, choose **Create from a template → Import a downloaded template**. Select the ZIP, tar.gz or extracted folder. Check the main manuscript and give the template a name. The gallery now includes the template with its style files, bibliography and figures. Custom templates can use a PDF or an image as their preview. Search names and paths to select files without losing earlier selections.

<details>
<summary>Register a downloaded LaTeX template</summary>

![Register a downloaded LaTeX template](docs/screenshots/template-import-en.png)

</details>

### Choose the appearance

Open **Settings → Editor & display → Open appearance** to choose Dark, Light or System. New installations use the Black color scheme. Set the background, text and accent colors with the color picker or a hexadecimal value. Light and dark modes keep separate colors. Choose an editor font here. Adjust the text size in Settings or use Ctrl + wheel or pinch in the editor.

Choose **Save appearance** to keep the previewed settings. Cancel restores the previous appearance. Reset appearance previews the defaults. The theme button switches between light and dark using your selected colors.

### Help and feedback

Choose **?** or press F1 for the guide and shortcuts. For a bug report, use **About the app → Copy environment information** and include the steps to reproduce it and relevant log lines in [Issues](https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/issues).

### Autosave and returning to your work

With autosave enabled, the editor saves to the project file when typing pauses. Automatic saves wait until an active compilation finishes. Turn autosave off in Settings to save manually.

The app records unsaved drafts separately. On reopening, choose **Review drafts** to compare a draft with the file on disk. External changes can also be compared with unsaved edits. If another program deletes the file, you can recreate it from the text still open in the editor.

The next session restores the project for each browser tab, open files, cursor and scroll positions, and PDF page and zoom. The last successful PDF can be reopened without compiling again.

### Reset settings and remembered information

Under **Settings → Information saved by the app → Reset settings and remembered information…**, review the location and size of the categories you select.

| Choice | Selected initially | Effect |
| --- | --- | --- |
| Settings and remembered actions | Yes | Returns appearance, editing preferences, recent projects, open tabs, editing positions and the selected TeX installation to their defaults; enables start at login |
| Unsaved drafts | No | Deletes the app's copies of text that has not been saved to project files |
| Edit history | No | Deletes the recorded earlier versions of documents |
| Your templates | No | Deletes templates you added |
| PDF and SyncTeX cache | No | Deletes the app's copies used to preview compiled documents |

Save unsaved documents or keep them as drafts before resetting. If deleting drafts too, first save any text you want to keep into the project. A settings reset returns to Home. If another tab asks to reload, save or download its unsaved documents first. To remove TeX itself, use **Manage TeX…**.

### Create a linked Markdown page

With a Markdown document open, choose **New page** in the formatting toolbar above the source, or **Editing tools → New Markdown page**. Enter a title and a path in an existing project folder. The dialog previews the relative link that will be inserted at the current selection and can open the new page afterward. The new file starts with its title as a heading. Existing files are not overwritten. Undo in the original document removes the inserted link; the created page remains in the project.

### Convert Markdown and PDF

Choose **Editing tools → Save Markdown as PDF** to preview the current Markdown, including unsaved text, mathematics, tables, and project images. Choose **Print / Save as PDF**, then select the browser's PDF destination. Page size and margins are set in that print dialog. This works without TeX Live.

To extract text, display a compiled PDF or open a project PDF, then choose **Editing tools → Convert PDF to text**. Review the preview and choose **Download TXT**. Text is collected in page order; extraction has a progress display and can be cancelled. Scanned pages need OCR, which is outside this conversion. Complex columns, equations, and font mappings can affect the text order and characters in the result.

### Edit Markdown

Open an `.md` or `.markdown` file and choose **Visual editing** or **Source**. Visual editing supports headings, table cells, tasks and equations. Both modes save to the same Markdown file and share undo history. Extra blank lines before headings or at the end of a file appear as editable lines. Use Backspace or Delete to remove them. New list items use consecutive lines.

In a blank paragraph, type / and press Enter for a 3 × 3 table. Choose **Table options…** or the toolbar’s **Insert a table** to set the dimensions and headers. **Table actions** lets you change headers, move rows or columns, color cells and copy a selection or the whole table.

![Change table headers, move rows or columns and highlight cells](docs/screenshots/table-actions-en.png)

Select an image to drag its bottom-right handle or copy its Markdown. Ctrl + F (⌘ + F on Mac) searches the displayed text in visual mode, including phrases that span formatting.

Use Alt + Shift + ↑ or ↓ to move a paragraph or list item. Drag a column boundary to change that column or drag the ↔ grip to scale the entire table. Widths are saved as an HTML comment above the pipe table. Click below a final table or press Ctrl + Enter (⌘ + Enter on Mac) inside a cell to continue writing.

![Editing a Markdown note with headings, equations, tasks and table cells](docs/screenshots/editor-markdown-dark.png)

**Equations, tables and links.** Use the toolbar or the context menu. For equations, choose inline or display math and preview the TeX before inserting it. Inline math supports `$…$`, `\(…\)` and GitHub’s dollar-and-backtick syntax. Display math supports `$$…$$` and fenced `math` blocks. See [Insert images and tables](#insert-images-and-tables) to paste a range from a spreadsheet.

**Source and preview.** Ctrl-click a line (Cmd-click on Mac) to find it in the preview. Double-click the preview text to return to source. Enable **Sync scrolling** to link the panes in both directions. Image paths are relative to the `.md` file. External images open as links.

**Read another document while writing.** Choose **PDF** in the preview selector to consult the compiled paper while editing Markdown. **Markdown** keeps the last note visible when you switch files. Choose **Auto** to follow the active file.

## Read the PDF and navigate to source

**Compiled PDFs** lists the last successful build for each manuscript. Select an entry to preview it and see the PDF filename and source document. Under **PDF actions**, download it, save it under another name or copy it into the project. To remove a compiled result, right-click it and review the cache and auxiliary files included in the removal.

**Read a reference in place.** Hover or use Tab to focus a citation link for its title, authors and other bibliographic details. If the project bibliography provides no entry, the viewer uses the bibliography in the PDF. Internal links to equations, theorems, assumptions, figures, tables and sections show the target area or heading. Press Escape to dismiss the preview.

| Action | How to use it |
| --- | --- |
| Zoom | **＋** / **−** and the zoom selector use the PDF position at the center of the preview. `Ctrl + wheel` and pinch zoom around the pointer or gesture position |
| Fit the view | Choose **Fit width** or **Fit page** from the zoom menu |
| Go to a page | Enter a page number or use the left and right arrows |
| Search PDF text | Click **Find in PDF** or press `Ctrl + F` while the PDF has focus. Use `Enter` / `Shift + Enter` for the next / previous result |
| Go from PDF to source | Double-click text in the PDF. The corresponding `.tex` file opens, with space above the destination line near the top of the editor; the line is briefly highlighted |
| Go from source to PDF | `Ctrl + click` a source line, or place the cursor and click the arrow button above the editor to show that position in the PDF. The corresponding PDF position is briefly highlighted |
| Download the PDF | Click **Download** |
| Choose a PDF destination and name | Open **… (PDF actions) → Save as…** |
| Read with a dark background | Toggle **Dark PDF view** in the PDF toolbar. The choice also applies to project PDFs and is saved for the next session |

Source–PDF navigation uses TeX Live's `synctex`. The app generates SyncTeX data during compilation and stores it with the matching PDF. TeX macros and the layout of equations can map a clicked character to a nearby source line. Editing the source after compilation displays a notice that the PDF can be updated.

Choose **View PDF in full screen** in the PDF toolbar, or under **…** in a narrow pane, to read a compiled or project PDF. Page navigation and zoom controls work in full screen. Use **Exit full screen** or Escape to return to the editor.

### Review compilation errors and warnings

For a missing TeX class or style, the log shows the package and installation directory when available. Click **Install** to add it. For other files, **Install package for…** looks up the provider. Compile the same document again after installation.

**Log → Errors and warnings** gives a location, an explanation and a suggested fix. For an unresolved citation, check the key against the bibliography entry and confirm the document loads that `.bib` file. Filters cover citations, cross-references, overfull or underfull boxes and other warnings.

Click a file and line number to edit the affected line. Selecting it from the expanded panel restores the normal log height. An item without a source position opens the corresponding raw log line. **Original log** shows the compiler output. If a missing filename matches a file in the project, the guidance can copy its relative path.

### Add SyncTeX

The standard TeX setup already includes SyncTeX. If **Settings → TeX & compilation → Source–PDF navigation (SyncTeX)** reports it as missing:

1. On Home, choose **Install SyncTeX** for the selected TeX installation.
2. Wait for installation to finish. On Windows the app includes the required `synctex.windows` executable package. If a package is listed but its executable is missing, use the reinstall option in package management.
3. Compile the document once in the app, then use **Go to PDF** or double-click the corresponding text in the PDF.

For a shared installation in the Store edition, the button can open the official TeX management tool. Add the packages there, return to the app, and check the environment again. If no TeX installation is selected, **Install TeX…** provides an environment that includes SyncTeX.

## Configure compilation

**Choosing the manuscript.** The editor builds the active `.tex` document if it contains `\documentclass` or `\begin{document}`. A chapter can set its parent with `% !TeX root = ../main.tex`, relative to the chapter. Otherwise the default main document applies. The toolbar shows the next build target. **PDF actions** identifies the source of the PDF currently displayed.

**Engine and working directory.** By default, the editor searches upward from the document to the project root and compiles in the folder of the nearest `latexmkrc` or `.latexmkrc`. Without one, it checks the document’s engine directive and upLaTeX preamble, falling back to pdfLaTeX from the root. Under **Settings → Compiler**, you can use the project-root configuration or select pdfLaTeX, upLaTeX, XeLaTeX or LuaLaTeX. `latexmk` runs any additional passes needed for references.

**Build output.** Intermediate files are stored for each document under `.local-tex-editor/build` inside the project. On macOS, when a subfolder supplies the latexmkrc, the app writes to `local-tex-editor-build-doc-…` in that subfolder so BibTeX can resolve relative paths to bibliographies. Later compilations reuse that document's intermediate files. If you manage the project with Git, you can add the following to its `.gitignore`:

```gitignore
.local-tex-editor/
local-tex-editor-build-doc-*/
```

After a failed or stopped build, use the last successful PDF while revising the source.

## App files and storage

The v0.1.31 downloads are 11.06 MB for Windows x64, 20.91 MB for macOS Universal and 8.86 MB for Linux x64. The extracted Windows and Linux executables are 20.13 MB and 19.50 MB, respectively. The Mac app bundle is 42.76 MB. Install TeX separately. The [release page](https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/releases/latest) lists the exact sizes and checksums for each version.

Settings, drafts, edit history, custom templates, previous view positions, and copies of the PDF and SyncTeX data use these folders:

- **Microsoft Store edition:** the app package's `LocalState\LocalTeXEditor` folder. See [the full path and migration details](docs/microsoft-store.md#installation-and-data).
- **Windows ZIP edition:** `%APPDATA%\LocalTeXEditor`.
- **macOS:** `~/Library/Application Support/LocalTeXEditor`.

TeX installed from the app uses a separate installation folder under the following default locations. You can choose another location in your user folder before setup.

| Edition | Parent folder for TeX installations |
| --- | --- |
| Windows ZIP | `%LOCALAPPDATA%\LocalTeXEditor\tex` |
| Microsoft Store | The app package's `LocalState\LocalTeXEditor\tex` folder |
| macOS | `~/Library/Application Support/LocalTeXEditor/tex` |

On first launch, the Store edition can copy available ZIP-edition settings and drafts into the package’s LocalState. Source documents remain in the selected project folder. TeX intermediate files live in each manuscript’s build directory. Edit history and preview copies reside with the app’s settings.

The server listens only on a loopback address such as `127.0.0.1`. The connection address and randomly generated token are recorded in the app's configuration folder and reused after restarting. File and compilation APIs require that token.

## Development

Build with Node.js 22.13 or later and Go 1.25 or later. Browser tests use Chromium and TeX Live or TinyTeX. Building the Mac app also requires Xcode Command Line Tools.

**Windows**

```sh
npm ci
npm run test:unit
npm run build
npm run build:windows-resources
go test ./...
go build -o bin/local-tex-web-editor.exe ./cmd/local-tex-editor
```

For a Windows GUI distribution executable, run:

```sh
go build -trimpath -ldflags="-s -w -H=windowsgui -X main.version=0.1.31" -o dist/local-tex-web-editor.exe ./cmd/local-tex-editor
```

**macOS**

```sh
npm ci
npm run test:unit
npm run build
go test ./...
npx playwright install chromium
node scripts/build-macos.mjs
```

This creates `dist/local-tex-web-editor-0.1.31-macos-universal.zip` with an app supporting Apple Silicon and Intel, the English and Japanese READMEs, and license files.

**Command-line options**

```text
--project PATH       Project folder to open
--tex-bin PATH       Folder containing TeX Live executables
--no-browser         Do not open the browser automatically
--background         Start without opening a browser tab; reuse the running instance
--startup            Start in the background only if start at login is enabled
--listen ADDRESS     Loopback address and port (default: 127.0.0.1:0)
--config-dir PATH    Folder for settings and cache
--ready-file PATH    File to receive the server URL and token
--version            Print the app version
```

`--ready-file` writes connection details for tests, including a token that controls the app. Exclude it from shared logs and attachments.

See [running the tests](https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/blob/v0.1.31/tests/README.md) and the [local API](https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/blob/v0.1.31/API.md). When the Windows, Apple Silicon and Intel Mac jobs on `main` pass, the release workflow publishes a new `package.json` version with both ZIPs and signed update metadata. Update the version and `release-notes/v<version>.md` for a release.

## Libraries

- [Sparkle](https://sparkle-project.org/): macOS app updates (MIT)
- [CodeMirror](https://codemirror.net/): editor (MIT)
- [PDF.js](https://mozilla.github.io/pdf.js/): PDF display (Apache-2.0)
- [markdown-it](https://github.com/markdown-it/markdown-it): Markdown rendering (MIT)
- [KaTeX](https://katex.org/): mathematics in Markdown (MIT)
- [DOMPurify](https://github.com/cure53/DOMPurify): preview HTML processing (Apache-2.0 or MPL-2.0)
- [Go](https://go.dev/): HTTP server and TeX execution

JavaScript dependency versions are recorded in `package-lock.json`. The bundled libraries' license texts are available at the app's `/THIRD_PARTY_LICENSES.txt`. Local TeX Web Editor itself is licensed under [MIT](LICENSE).
