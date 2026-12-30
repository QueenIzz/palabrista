// Spotify's public Client ID, for signing in with PKCE. It is meant to be public: PKCE has no client
// secret, and a secret must never be put here (the repo is public). Kept out of src/sync/config.js
// because the extension carries an exact copy of that file.
//
// Both of these redirect URIs have to be registered in the Spotify developer dashboard, exactly:
//   https://queenizz.github.io/palabrista/spotify.html
//   http://127.0.0.1:5190/spotify.html
// Spotify refuses "localhost", so to try this locally open the app at http://127.0.0.1:5190.

/** Empty until Isabel shares hers: everything about connecting Spotify stays off. */
export const SPOTIFY_CLIENT_ID = '';

export const spotifyConfigured = (clientId = SPOTIFY_CLIENT_ID) => !!String(clientId || '').trim();

/** Where Spotify sends her back: spotify.html next to the app's index.html, with no query or hash. */
export const spotifyRedirectUri = (loc = location) => new URL('spotify.html', loc.origin + loc.pathname).href;

/** Read-only, all of them. */
export const SPOTIFY_SCOPES = ['user-library-read', 'playlist-read-private', 'playlist-read-collaborative', 'user-read-currently-playing', 'user-read-playback-position'];
