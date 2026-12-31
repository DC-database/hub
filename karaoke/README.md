# Home Karaoke

Type a song number, press Enter, and sing along with a YouTube karaoke video. Includes a mic score, sound effects, 3D cartoon backgrounds and a phone remote.

- `index.html`, `app.js`, `style.css`: the main screen
- `remote.html`, `remote.js`: the phone remote
- `catalog/`: the song lists. Run `node build-catalog.js` after changing them.
- `scenes3d/`: the 3D backgrounds. Run `npm install && npm run build` there after changing them.
- `desktop-app/`: the Windows app (Electron), including the part that finds a playable video for each song

The built Windows `.exe` files are not stored here because of their size.
