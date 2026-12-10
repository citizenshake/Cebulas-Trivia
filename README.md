# Cebula's Trivia Night

A trivia night web app for Cebula's Pizza & Bar in DuPont, PA. It runs in any web browser: nothing to install.

- **index.html** is the host screen (only the host sees it).
- **tv.html** is the players' screen for the TV. Open it from the host screen with the "📺 Open TV screen" button.

## Changing the look

Everything about the branding is in **`branding.js`**: the name, tagline, logo, colors and fonts.
Put a new logo in the `img` folder and change the `logo:` line to its file name.

## Changing the default game format

Open **`game-settings.js`** to change the default number of rounds, questions per round and timer length.
The host can also change these on the "Teams & format" tab during the night.

## Adding questions

- Online questions come from the free [Open Trivia Database](https://opentdb.com) (CC BY-SA 4.0).
- The built-in backup pack (works with no internet) is in `js/backup-pack.js`.
- The host can add their own questions on the "My questions" tab.

## Where data is kept

Teams, scores, settings and the host's own questions are saved in the browser on the laptop running the game (nothing is sent anywhere). Use the same browser on the same laptop each night. "My questions → Save to file" makes a backup copy.

## Separate TV device (optional)

If the host runs the game from a phone, the TV can open `tv.html` on its own device (smart TV browser, Fire Stick, Chromebook) and connect with the 6-digit room code shown on the host's "Teams & format" tab. This uses [PeerJS](https://peerjs.com) (MIT license, bundled in `js/vendor`) and its free public server, so both devices need internet. Answers are never sent to the TV unless it is showing them.
