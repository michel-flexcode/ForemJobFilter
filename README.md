# Forem Job Filter

A powerful Chrome and Firefox extension to filter job offers on Forem (Belgian job portal) in real-time.

## Features

- **Blacklist**: Hide job offers containing specific keywords
- **Whitelist**: Force display of offers (takes priority over blacklist)
- **Toggle Filter**: Enable/disable filtering with one click
- **Live Counter**: See how many offers are being filtered
- **Easy Management**: Add/remove keywords via interactive tags
- **Automatic Diacritics Handling**: "Télétravail" matches "Teletravail"
- **Fast Search**: Case-insensitive substring matching
- **Auto-save**: Configuration persists across sessions
- **Cross-browser**: Works on Chrome, Firefox, and Chromium-based browsers

## What This Extension Does NOT Do

- ❌ No regex support
- ❌ No case-sensitive matching
- ❌ No import/export features (future roadmap)

## Installation

### Chrome / Chromium

1. Open `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `ForemJobFilter` folder

### Firefox

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on**
3. Select the `manifest.json` file in the `ForemJobFilter` folder

## Usage

1. Navigate to a Forem job search page: https://www.leforem.be/recherche-offres/
2. The filter panel will appear in the top-right corner
3. Enter keywords in the **Blacklist** to hide offers (e.g., "Remote", "Manager")
4. Enter keywords in the **Whitelist** to force-show offers (e.g., "Python", "Full-time")
5. Toggle the main filter ON/OFF with the button
6. Click the **×** on any tag to remove it instantly

### Priority Rules

- If a keyword appears in **Whitelist**, the offer stays visible
- If a keyword appears in **Blacklist** (and not in Whitelist), the offer is hidden
- If neither list matches, the offer stays visible

## Architecture

| File | Purpose |
|------|---------|
| `content.js` | Injects UI, detects job cards, filters in real-time |
| `background.js` | Manages storage, handles message passing |
| `manifest.json` | Extension configuration (MV3) |

## How It Works

1. **Detection**: Scans DOM for job offer cards using multiple CSS selectors
2. **Normalization**: Removes accents and extra whitespace for smart matching
3. **Filtering**: Displays/hides cards based on active filters
4. **Real-time**: Watches for new job offers injected via JavaScript
5. **Persistence**: Saves blacklist, whitelist, and settings to browser storage

## Data Storage

All configuration is stored **locally** in your browser's storage. No data is sent to external servers.

- `blacklist`: Array of keywords to hide
- `whitelist`: Array of keywords to prioritize
- `filterOptions`: Filter state (enabled/disabled)

## Browser Compatibility

| Browser | Support |
|---------|---------|
| Chrome 90+ | ✅ Full |
| Firefox 109+ | ✅ Full |
| Edge | ✅ Full |
| Opera | ✅ Full |
| Safari | ❌ Not supported |

## Technical Highlights

- **Zero Dependencies**: Pure vanilla JavaScript
- **Cross-browser**: Adapts Chrome and Firefox APIs automatically
- **Memory-efficient**: MutationObserver with debouncing (120ms)
- **Security**: HTML escaping to prevent XSS
- **Type-safe**: Full JSDoc documentation
- **Resilient**: Multiple CSS selectors fallback strategy

## Known Limitations

- Only works on Forem's official search portal
- DOM selectors may need adjustment if Forem significantly changes their HTML structure
- No regex patterns (by design, for simplicity)

## Roadmap

- [ ] Add regex support (optional, toggle-able)
- [ ] Import/Export configuration as JSON
- [ ] Support additional job portals
- [ ] Dark mode for the panel
- [ ] Keyboard shortcuts

## Contributing

Found a bug? Job portal changed its markup? Please report issues or submit improvements.

## Version History

### v1.1.0 (2026-04-08)
- ✨ Added automatic accent/diacritic normalization
- ✨ Improved error handling and logging
- 🔧 Fixed MutationObserver memory leak
- 📚 Full English documentation
- 🎨 Enhanced panel UI and messages

### v1.0 (Initial Release)
- Basic blacklist/whitelist filtering
- Real-time job card detection
- Auto-save configuration

## License

MIT - Free to use and modify

MIT
