import { createContext } from 'react';

/**
 * Maps a browser address to the URL its page envelope is loaded from. The identity under Inertia
 * and a plain fetch adapter; `BrumeRemotePage` provides its `pageUrl` mapping, so a request that
 * asks "this page" (a metric range switch) reaches the same endpoint the page came from.
 */
export const PageUrlContext = createContext<(url: string) => string>((url) => url);
