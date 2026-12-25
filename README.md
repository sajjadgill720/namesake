# namesake

A face made only of the names you love: bright rows of letters on black, in black and white.
The names fly in, build the face and keep moving. She blinks, winks, and her eyes follow your pointer.
Type the name of your favourite person and the whole face is rebuilt from it.
Add a picture of your own and the names draw that too. It is made with plain JavaScript and WebGL2.

To see that face as a realistic portrait instead of names, open
http://localhost:5173/?look=veil (black and white) or `?look=sunset` (colour).

## Run it

You need [Node.js](https://nodejs.org) 18.3 or newer and a recent Chrome, Edge or Firefox. There is nothing to install.

```
git clone https://github.com/sajjadgill720/namesake.git
cd namesake
npm start
```

Then open http://localhost:5173

| Do this | And this happens |
| --- | --- |
| Type names, separated by commas | The picture is rebuilt from all of them |
| Leave the box empty and press the button | Back to the names in `src/words.js` |
| Press **Winking portrait**, or `P` | The letters fly apart and come back as the other picture (once you have added yours) |
| Move the pointer | The letters move aside, and the portrait's eyes follow |
| Click, or press `S` | The letters scatter and come back |
| `Space` / `W` | Blink / slow wink (only the face made in code, never the photo) |

**Fix your own names for good:** edit the list at the top of `src/words.js`.

## Add your own picture

No pictures come with this code. Make a folder called `assets` and save yours in it as `my-picture.png`, then set where its eyes are in `src/picture.js`.
Until then the page shows the winking portrait, which is made entirely in code.

## Where things are

| File | What it does |
| --- | --- |
| `src/looks.js` | Each portrait as one set of numbers: veil (default) and sunset (`?look=sunset`) |
| `src/face.glsl.js` | The shape of the face, light, skin, eyes, hair, veil and lens |
| `src/face.js` | Grows the hairs and runs the six drawing passes |
| `src/glyphs.js` | Turns the picture into flying, settling letters |
| `src/words.js` | The names and words. Edit this list to change them |
| `src/picture.js`, `assets/my-picture.png` | The picture the names draw |
| `src/moves.js` | Blinks, winks, glances |
| `src/main.js`, `index.html` | The live page |

## License

[MIT](LICENSE): use it, change it and share it, as long as the license text stays with it.
