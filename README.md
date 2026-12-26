# Chromium Custom Homepage

A customizable new tab page for Chrome, Brave and other Chromium browsers. It puts the websites you use most in groups at the top, with web search, open tabs, recently closed tabs and history close by.

![The new tab page in light mode](docs/light.png)

<details>
<summary>Dark mode</summary>

![The new tab page in dark mode](docs/dark.png)

</details>

## Features

- **My websites:** pin your sites as tiles, sort them into groups, and drag to rearrange. If a site is already open, its tile takes you to that tab.
- **Search:** search the web with your browser's default search engine, type an address to open it, or find something in your tabs and history.
- **Recent activity:** see your open tabs, recently closed tabs and recently visited websites.
- **Suggestions:** add sites you visit often with one click.
- **Appearance:** light, dark or system theme, five built-in wallpapers or your own photo, blur and dimming, and accent colors.
- **Toolbar popup:** open a compact version from any page.

## Install

You need Chrome 125 or newer, or another browser based on Chromium 125 or newer. There is nothing to build.

1. Download the code. Either clone it:

   ```bash
   git clone https://github.com/Ahmed-Hasib/chromium-custom-homepage.git
   ```

   or choose **Code → Download ZIP** on GitHub and extract the file.
2. Open `chrome://extensions` (in Brave, `brave://extensions`).
3. Turn on **Developer mode** at the top right.
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. Open a new tab. If the browser asks about the changed new tab page, choose to keep it.

Keep the folder where it is, because the browser runs the extension from there.

### Chrome installed with Flatpak

Flatpak can block Chrome from reading the folder. Give it read-only access, then restart Chrome and load the extension again:

```bash
flatpak override --user --filesystem="/path/to/chromium-custom-homepage:ro" com.google.Chrome
```

### Update

Run `git pull` in the folder, or replace the files with a new download. Then click the reload icon on the extension's card at `chrome://extensions` and open a new tab. Your websites and settings are kept.

## Use

| To do this | Do this |
| --- | --- |
| Add a website | Click **+** beside a group's name |
| Add a group | Click **Add group** and type a name |
| Move a website | Drag its tile to another place or group |
| Change or remove a website | Click **Edit**, then the tile |
| Rename, reorder or delete a group | Click **Edit** and use the controls beside its name |
| Change the theme, wallpaper or layout | Click **Customize** |

Deleting a group moves its websites to **Other**. Deleting a page from **Recently visited** also deletes it from your browser history, and this can't be undone.

### Keyboard shortcuts

| Key | Action |
| --- | --- |
| `/` | Go to the search box |
| `Enter` | Search the web or open the typed address |
| `↑` `↓` | Move through the search results |
| `Alt` + `R` | Open the toolbar popup |

You can change the popup shortcut at `chrome://extensions/shortcuts`.

## Privacy

Your websites, settings and wallpaper photo are stored in your browser and are not synced. The extension has no server, analytics or tracking. When you search the web, your search goes to your default search engine.

| Permission | Why it is needed |
| --- | --- |
| `tabs` | Show, switch to and close open tabs |
| `history` | Show visited pages, suggest websites and delete pages you choose |
| `sessions` | Show and restore recently closed tabs |
| `storage` | Save your websites and settings |
| `favicon` | Show website icons |
| `search` | Search with your default search engine |

## Development

The extension uses plain HTML, CSS and JavaScript modules, with no dependencies. Edit a file, reload the extension at `chrome://extensions`, and open a new tab.

| File | Contents |
| --- | --- |
| `manifest.json` | Extension name, permissions and shortcut |
| `page.html`, `page.css` | The new tab page and popup |
| `js/page.js` | Startup, search and recent activity |
| `js/sites.js` | Website tiles, groups and suggestions |
| `js/customize.js` | The Customize panel |
| `js/look.js` | Themes, colors and wallpapers |
| `js/data.js` | Reads tabs and history from the browser |
| `js/store.js` | Default settings and saving |
| `js/ui.js`, `js/icons.js` | Shared interface parts and icons |

To change the name shown on the browser tab, edit `<title>` in `page.html`.

## Credits

- [Material Symbols](https://fonts.google.com/icons) by Google ([Apache License 2.0](js/LICENSE-material-symbols.txt))
- [Roboto Flex](https://fonts.google.com/specimen/Roboto+Flex) ([license](fonts/LICENSE-roboto-flex.txt))
