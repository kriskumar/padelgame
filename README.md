# Vidrio Padel

Realistic 2v2 padel in the browser. Play against the AI, or share a link and play with or against friends.

Plain HTML and JavaScript with no build step. Online matches are peer to peer: the host's browser runs the match, and guests connect over WebRTC.

- Run it: `npm start`, then open http://127.0.0.1:8080
- Test it: `npm test`

The coaching ideas behind the puzzles, with sources, are in [strategy.md](strategy.md).

After changing anything in `src/` or `style.css`, run `npm run stamp` before committing. It versions the file addresses so caches never mix old and new code.
