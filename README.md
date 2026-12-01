# evilliger.dev

Personal site for Everett Villiger. Plain HTML, CSS and JavaScript, served by GitHub Pages.

- `index.html`: content
- `styles.css`: layout and type
- `js/terrain.js`: the hero, ridgelines of the mountains around Telluride, with a scroll-driven flight from the town to Wilson Peak
- `data/telluride.json`: the elevation grid behind it (USGS data via the AWS Terrain Tiles)
- `js/scroll.js`: the timeline rail and the project pictures opening as they scroll in
- `js/contact.js`: builds the email link on click so the address isn't in the source
- `img/`: project images and headshot
- `files/`: the résumé PDF
- `css/case.css`: shared layout for the project write-ups
- `work/jae/`: JAE write-up, with a browser port of its free scoring pass (`score.js`) run on made-up listings
- `work/barley/`: barley write-up, with binned counts of kernel weight against steep time

Preview locally with `python3 -m http.server` and open http://localhost:8000.
